import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { catalog, createModule } from '../dsp/src/index.js'
import { legacyPulse, pulsePresets } from '../dsp/src/instruments/pulse-parameters.js'
import { demo, track, validate } from './project.js'
import { catalogInfo, editProject, projectInfo } from './mcp-commands.js'

const preset=catalog.find(m=>m.id==='pulse-b1').preset
const note={offset:0,type:'noteOn',note:43,id:1}
const pair=n=>[new Float32Array(n),new Float32Array(n)]
function render(params,rate=48000,block=128) {
  const pulse=createModule('pulse-b1',{sampleRate:rate,maxFrames:block,params:{...preset,...params}})
  const out=pair(block)
  pulse.process([],out,[note])
  for(let i=0;i<32;i++)pulse.process([],out)
  return {pulse,out}
}

test('A legacy project survives migration and its DSP renders the V1 PCM',()=>{
  const t=track('pulse-b1',4)
  t.params={...Object.fromEntries(Object.entries(legacyPulse).map(([k,s])=>[k,s.default])),
    level:-9,drive:6,envelope:.4,shape:2}
  const p=validate({...demo(),tracks:[t]})
  assert.equal(p.tracks[0].params.schemaVersion,1)
  assert.equal(p.tracks[0].params.shapeA,2)
  const pulse=createModule('pulse-b1',{maxFrames:256,params:t.params})
  const [out]=pair(256)
  pulse.process([],[out],[
    {offset:0,type:'noteOn',id:1,note:41},
    {offset:120,type:'noteOn',id:2,note:48,slide:true},
    {offset:200,type:'noteOff',id:2}
  ])
  const pcm=createHash('sha256').update(Buffer.from(out.buffer)).digest('hex')
  assert.equal(pcm,'34ad7f2e8d9f64d9ee82aeefbc83b6be97f7f79d83cda3b1220d8596fbb6deae')
  assert.throws(()=>validate({...p,tracks:[{...t,params:{...t.params,schemaVersion:9}}]}))
})

test('FM and PM at zero depth equal the dry oscillator, DIFF cancels equal oscillators',()=>{
  const common={shapeA:0,shapeB:0,levelA:.75,levelB:.75,subOn:0}
  const dry=render(common).out
  assert.deepEqual(render({...common,interactionMode:1}).out,dry)
  assert.deepEqual(render({...common,interactionMode:2}).out,dry)
  assert.ok(render({...common,interactionMode:5,bAudible:1}).out[0].every(x=>x===0))
  assert.ok(render({...common,interactionMode:0,bAudible:1}).out[0].some(x=>Math.abs(x)>.01))
})

test('Reese has a stereo side and the protected sub stays centered',()=>{
  const {pulse,out:wide}=render(pulsePresets['Submerged Signal'])
  let maxDifference=0
  for(let block=0;block<48;block++) {
    pulse.process([],wide)
    for(let i=0;i<wide[0].length;i++)maxDifference=Math.max(maxDifference,Math.abs(wide[0][i]-wide[1][i]))
  }
  assert.ok(maxDifference>.005)
  const narrow=render({...pulsePresets['Submerged Signal'],reeseWidth:0}).out
  assert.deepEqual(narrow[0],narrow[1])
  const sub=render({levelA:0,subLock:1,drive:18,route1Source:5,route1Destination:9,route1Amount:-1}).out
  assert.deepEqual(sub,render({levelA:0,subLock:1}).out)
  assert.deepEqual(sub[0],sub[1])
  assert.ok(sub[0].some(x=>Math.abs(x)>.01))
})

test('Extreme routing is stable across sample rates and variable block sizes',()=>{
  for(const sampleRate of [44100,48000])for(const block of [64,128,256]){
    const {pulse,out}=render({...pulsePresets['Vowel Reactor'],modDepth:1,formantQ:12,
      cutoffHz:16000,resonanceQ:12,drive:18,reeseOn:1,reeseDetune:50},sampleRate,block)
    pulse.process([],out,[{offset:1,type:'noteOff',id:1}],{filterEnvOct:new Float32Array(block).fill(6)})
    assert.equal(pulse.faults,0)
    assert.ok(out.every(c=>c.every(x=>Number.isFinite(x)&&Math.abs(x)<4)))
  }
})

test('Sample and hold is deterministic and only chooses new values on cycle crossings',()=>{
  const {pulse}=render({lfo1Shape:4,lfo1Rate:2,lfo1Smooth:0})
  const block=pair(128)
  const take=()=>{
    pulse.reset(44)
    const held=[]
    for(let i=0;i<95;i++) {
      pulse.process([],block,i===0?[note]:[])
      held.push(pulse.sources[3])
    }
    return held
  }
  const first=take()
  assert.deepEqual(first,take())
  assert.equal(new Set(first).size,1)
  for(let i=0;i<95;i++)pulse.process([],block)
  assert.notEqual(pulse.sources[3],first[0])
})

test('MCP can load a V2 preset, edit matrix values and automate oscillator controls',async()=>{
  const p=demo()
  assert.ok(catalogInfo().find(module=>module.id==='pulse-b1').presets.includes('Vowel Reactor'))
  const {revision}=await projectInfo(p)
  const result=await editProject(p,{revision,operations:[
    {op:'add_track',type:'pulse-b1',alias:'bass'},
    {op:'set_pulse_preset',track:'bass',preset:'Vowel Reactor'},
    {op:'set_parameters',unit:'bass',parameters:[{parameter:'lfo1Sync',value:1},{parameter:'route1Amount',value:.75}]},
    {op:'set_automation',target:'bass/modDepth',scope:0,points:[{at:0,value:.1},{at:8,value:.7}]}
  ]})
  const bass=result.project.tracks.at(-1)
  assert.equal(bass.params.schemaVersion,2)
  assert.equal(bass.params.interactionMode,2)
  assert.equal(bass.params.route1Amount,.75)
  assert.equal(result.project.lanes[0].target,bass.id+'/modDepth')
})
