import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createModule, catalog } from '../dsp/src/index.js'
import { atlasLegacy, atlasMorph, atlasPresets } from '../dsp/src/instruments/atlas-parameters.js'
import { demo, track, validate } from './project.js'
import { Engine } from './engine.js'
import { makeLane } from './automation.js'
import { editProject, projectInfo } from './mcp-commands.js'

const preset=catalog.find(m=>m.id==='atlas-s2').preset
const stereo=n=>[new Float32Array(n),new Float32Array(n)]
const on=(id,note=60,offset=0)=>({id,note,offset,type:'noteOn'})
const make=(params={},sampleRate=48000,maxFrames=128)=>createModule('atlas-s2',{sampleRate,maxFrames,params:{...preset,...params}})

test('Atlas V1 projects migrate to Legacy and retain their original PCM',()=>{
  const t=track('atlas-s2',4)
  t.params={...Object.fromEntries(Object.entries(atlasLegacy).map(([k,s])=>[k,s.default])),level:-9}
  const p=validate({...demo(),tracks:[t]})
  assert.equal(p.tracks[0].params.schemaVersion,1)
  assert.equal(p.tracks[0].params.voiceCount,8)
  const atlas=make(p.tracks[0].params,48000,256),[output]=stereo(256)
  atlas.process([],[output],[on(1,60),on(2,67,128)])
  assert.equal(createHash('sha256').update(Buffer.from(output.buffer)).digest('hex'),
    '2b41bcaeaaf15e0c5f6802940be4edfcc9434fd0913194c7bb8c8d022d204df0')
})

test('Orbit reaches exact scenes and interpolates frequency in log space',()=>{
  assert.equal(atlasMorph(1,2,3,4,0,0),1)
  assert.equal(atlasMorph(1,2,3,4,1,0),2)
  assert.equal(atlasMorph(1,2,3,4,0,1),3)
  assert.equal(atlasMorph(1,2,3,4,1,1),4)
  assert.equal(atlasMorph(1,2,3,4,.5,.5),2.5)
  assert.ok(Math.abs(atlasMorph(20,2000,20,2000,.5,.5,true)-200)<1e-10)
  const a=make({orbitEnabled:1,orbitX:0,orbitY:1})
  const out=stereo(128)
  a.process([],out)
  assert.equal(a.values.cutoffA,preset.sceneCCutoffA)
  a.process([],out,[],{cutoffA:new Float32Array([650])})
  assert.equal(a.values.cutoffA,650)
})

test('Atlas song automation overrides the Orbit base only where its clip lane applies',()=>{
  const t=track('atlas-s2',2)
  t.clips=[0,1]
  Object.assign(t.params,{orbitEnabled:1,orbitX:0,orbitY:0})
  const p={...demo(),tracks:[t],length:4,song:true,bpm:120}
  const lane=makeLane(p,t.id+'/cutoffA',0)
  for(const point of lane.points)point.value=420
  p.lanes=[lane]
  const e=new Engine(24000)
  e.update(validate(p))
  const a=e.tracks.get(t.id).units.get(t.id)
  const out=stereo(128)
  e.render(out,true)
  assert.equal(a.values.cutoffA,420)
  e.seek(4)
  e.render(out,true)
  assert.equal(a.values.cutoffA,preset.sceneACutoffA)
})

test('Sixteen-note allocation and mono legato preserve note identity',()=>{
  const atlas=make(),out=stereo(128)
  atlas.process([],out,Array.from({length:16},(_,i)=>on(i,48+i)))
  assert.equal(atlas.voices.filter(v=>v.active).length,16)
  atlas.process([],out,[{type:'noteOff',id:3,offset:0}])
  atlas.process([],out,[on(17)])
  assert.ok(atlas.voices.some(v=>v.active&&v.id===17))
  assert.ok(!atlas.voices.some(v=>v.active&&v.id===3))
  atlas.process([],out,[{type:'noteOff',id:3,offset:0}])
  assert.notEqual(atlas.voices.find(v=>v.id===17).env.stage,4)
  const mono=make({voiceMode:2})
  mono.process([],out,[on(1,48)])
  const firstAge=mono.voices[0].t
  mono.process([],out,[on(2,55)])
  assert.ok(mono.voices[0].t>firstAge)
  mono.process([],out,[{type:'noteOff',id:2,offset:0}])
  assert.equal(mono.voices[0].id,1)
  assert.equal(mono.voices[0].target,48)
})

test('Atlas presets render safely and width zero centers dry unison',()=>{
  for(const [i,sampleRate] of [44100,48000].entries()){
    const n=i?128:256
    for(const params of Object.values(atlasPresets)){
      const a=make(params,sampleRate,n),out=stereo(n)
      a.process([],out,[on(1,43),on(2,58,4),on(3,62,8)])
      for(let j=0;j<20;j++)a.process([],out)
      assert.ok(out[0].some(x=>Math.abs(x)>1e-5))
      assert.ok(out.every(c=>c.every(x=>Number.isFinite(x)&&Math.abs(x)<4)))
      assert.equal(a.faults,0)
    }
  }
  const a=make({unison:2,width:0}),out=stereo(128)
  a.process([],out,[on(1,48)])
  assert.deepEqual(out[0],out[1])
})

test('MCP can load Atlas presets, store and recall a scene, and automate XY',async()=>{
  const p=demo()
  const {revision}=await projectInfo(p)
  const result=await editProject(p,{revision,operations:[
    {op:'add_track',type:'atlas-s2',alias:'atlas'},
    {op:'set_atlas_preset',track:'atlas',preset:'Violet Horizon'},
    {op:'set_parameter',unit:'atlas',parameter:'cutoffA',value:900},
    {op:'atlas_scene',track:'atlas',scene:2,action:'store'},
    {op:'atlas_scene',track:'atlas',scene:2,action:'recall'},
    {op:'set_automation',target:'atlas/orbitX',scope:0,points:[{at:0,value:0},{at:8,value:1}]}
  ]})
  const t=result.project.tracks.at(-1)
  assert.equal(t.params.sceneCCutoffA,900)
  assert.equal(t.params.orbitX,0)
  assert.equal(t.params.orbitY,1)
  assert.equal(t.params.orbitMode,0)
  assert.equal(result.project.lanes[0].target,t.id+'/orbitX')
})

test('Atlas looped envelopes leave the loop on note-off and finish their release',()=>{
  const a=make({attack:.003,decay:.006,sustain:.2,release:.01,ampLoop:1,ampCurve:1}),out=stereo(128)
  a.process([],out,[on(1)])
  for(let i=0;i<20;i++)a.process([],out)
  assert.ok([1,2].includes(a.voices[0].env.stage))
  a.process([],out,[{type:'noteOff',id:1,offset:0}])
  for(let i=0;i<6;i++)a.process([],out)
  assert.equal(a.voices[0].env.stage,0)
  assert.equal(a.voices[0].active,false)
})
