import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createModule, catalog } from '../dsp/src/index.js'
import { algorithmPatch, algorithms, compileNexusGraph } from '../dsp/src/instruments/nexus-graph.js'
import { nexusLegacy } from '../dsp/src/instruments/nexus-parameters.js'
import { demo, track, validate } from './project.js'
import { editProject, projectInfo } from './mcp-commands.js'
import { spectrumAnalyzer } from './spectral-field.js'

const preset=catalog.find(m=>m.id==='nexus-f4').preset
const stereo=n=>[new Float32Array(n),new Float32Array(n)]
const on=(id,note=69,offset=0)=>({id,note,offset,type:'noteOn'})
const make=(params={},sampleRate=48000,maxFrames=128)=>createModule('nexus-f4',{sampleRate,maxFrames,params:{...preset,...params}})
const clean={...algorithmPatch(5),op2Output:0,op3Output:0,op4Output:0,
  op1Attack:0,op1Hold:0,op1Sustain:1,op2Attack:0,op2Hold:0,op2Sustain:1,op2Level:1,
  attack:0,sustain:1,velocityIndex:0}

test('Nexus V1 projects migrate to Legacy and retain their original two-stack PCM',()=>{
  const t=track('nexus-f4',4)
  t.params={...Object.fromEntries(Object.entries(nexusLegacy).map(([k,s])=>[k,s.default])),level:-9,algorithm:2,feedback:.33}
  const p=validate({...demo(),tracks:[t]})
  assert.equal(p.tracks[0].params.schemaVersion,1)
  assert.equal(p.tracks[0].params.voiceCount,8)
  const nexus=make(t.params,48000,256),[output]=stereo(256)
  nexus.process([],[output],[on(1,60),on(2,67,128)])
  assert.equal(createHash('sha256').update(Buffer.from(output.buffer)).digest('hex'),
    '059f583445325f21813a87017d211b32339469c0b4465b5e320a01ba822bdd93')
})

test('All 12 algorithms have carriers, compile and render across 64/128/256-frame blocks',()=>{
  for(let i=0;i<algorithms.length;i++) {
    const params={...preset,...algorithmPatch(i)}
    const {order}=compileNexusGraph(params)
    assert.equal(new Set(order).size,4)
    assert.ok([1,2,3,4].some(n=>params['op'+n+'Output']>0))
    const n=[64,128,256][i%3],nx=make(params,i%2?48000:44100,n),out=stereo(n)
    nx.process([],out,[on(1,48),on(2,65,20)])
    let peak=0
    for(let b=0;b<26;b++){nx.process([],out);peak=Math.max(peak,nx.peak)}
    assert.ok(peak>.005)
    assert.ok(out.every(c=>c.every(x=>Number.isFinite(x)&&Math.abs(x)<4)))
    assert.equal(nx.faults,0)
  }
})

test('Cycles require a one-sample return and live voices keep their graph until the next attack',()=>{
  const nx=make(),out=stereo(128)
  nx.process([],out,[on(1)])
  const firstVoice=nx.voices[0], before=firstVoice.graph
  assert.throws(()=>nx.preset({edge12Mode:1,edge12Amount:.15}),/instantaneous cycle/)
  assert.equal(nx.target.edge12Mode,0)
  assert.throws(()=>nx.preset({edge11Mode:1}),/instantaneous cycle/)
  nx.preset({edge12Mode:1,edge12Amount:.15,edge12Delay:1})
  nx.process([],out,[on(2,57)])
  assert.equal(firstVoice.graph,before)
  assert.notEqual(nx.voices[1].graph,before)
  assert.equal(nx.voices[1].graph.incoming[1].find(e=>e.src===0).delayed,true)
})

test('At zero index PM matches the carrier and shallow PM has the expected sidebands',()=>{
  function samples(amount,mode) {
    const a=make({...clean,edge21Mode:mode,edge21Amount:amount,op2Mode:1,op2Hz:190},48000,256)
    const out=stereo(256),series=new Float64Array(4800)
    a.process([],out,[on(1)])
    for(let i=0;i<40;i++)a.process([],out)
    for(let offset=0;offset<series.length;offset+=256){
      a.process([],out)
      series.set(out[0].subarray(0,Math.min(256,series.length-offset)),offset)
    }
    return series
  }
  assert.deepEqual(samples(0,1),samples(0,0))
  const pm=samples(.12,1),mag=f=>{
    let x=0,y=0
    for(let i=0;i<pm.length;i++){const a=2*Math.PI*f*i/48000;x+=pm[i]*Math.cos(a);y+=pm[i]*Math.sin(a)}
    return Math.hypot(x,y)
  }
  assert.ok(Math.abs(mag(630)/mag(440)-.0601)<.002)
  assert.ok(Math.abs(mag(250)/mag(440)-.0601)<.002)
})

test('Fixed operators stay tuned and FM can drive the phase backwards',()=>{
  const a=make({...clean,edge21Mode:2,edge21Amount:2.5,op2Mode:1,op2Hz:1200},48000,1)
  const sample=stereo(1)
  a.process([],sample,[on(1),on(2,57)])
  assert.equal(a.voices[0].freq[1],1200)
  assert.equal(a.voices[1].freq[1],1200)
  let backwards=false
  for(let i=0;i<1000;i++) {
    const before=a.voices[0].phase[0]
    a.process([],sample)
    const delta=(a.voices[0].phase[0]-before+1.5)%1-.5
    if(delta<0)backwards=true
  }
  assert.ok(backwards)
})

test('Delayed feedback remains finite under polyphonic modulation, and old note-off cannot cut a stolen voice',()=>{
  const a=make({...algorithmPatch(8),edge24Amount:8,returnGain:1,drive:18,wet:1}),out=stereo(128)
  a.process([],out,Array.from({length:16},(_,i)=>on(i,42+i*3)))
  assert.equal(a.voices.filter(v=>v.active).length,16)
  a.process([],out,[{type:'noteOff',id:3,offset:0}])
  a.process([],out,[on(17)])
  assert.ok(!a.voices.some(v=>v.active&&v.id===3))
  a.process([],out,[{type:'noteOff',id:3,offset:0}])
  assert.notEqual(a.voices.find(v=>v.id===17).env.stage,4)
  const automation={edge24Amount:Float32Array.from({length:128},(_,i)=>8*Math.sin(i/15))}
  for(let i=0;i<300;i++)a.process([],out,[],automation)
  assert.equal(a.faults,0)
  assert.ok(out[0].every(x=>Number.isFinite(x)&&Math.abs(x)<1.5))
})

test('FFT reports a measured peak with correct centroid and reports silence',()=>{
  const fft=spectrumAnalyzer(), rate=48000,size=1024,expected=rate*64/size
  const samples=Float32Array.from({length:size},(_,i)=>.5*Math.sin(2*Math.PI*64*i/size))
  const result=fft(samples,rate)
  assert.ok(Math.abs(result.centroid-expected)<1)
  assert.ok(result.brightness>.999)
  assert.ok(Math.abs(result.bins[64]+6.02)<.1)
  assert.equal(fft(new Float32Array(size),rate).centroid,0)
})

test('MCP loads Nexus presets and can add delayed routes in one validated edit',async()=>{
  const p=demo(),{revision}=await projectInfo(p)
  const first=await editProject(p,{revision,operations:[
    {op:'add_track',type:'nexus-f4',alias:'nexus'},
    {op:'set_nexus_preset',track:'nexus',preset:'Ion Chamber'},
    {op:'set_nexus_algorithm',track:'nexus',algorithm:1},
    {op:'set_parameters',unit:'nexus',parameters:[{parameter:'edge12Mode',value:1},{parameter:'edge12Delay',value:1}]},
    {op:'set_automation',target:'nexus/edge21Amount',scope:0,points:[{at:0,value:0},{at:8,value:1.2}]}
  ]})
  const t=first.project.tracks.at(-1)
  assert.equal(t.params.schemaVersion,2)
  assert.equal(t.params.edge12Delay,1)
  assert.equal(first.project.lanes[0].target,t.id+'/edge21Amount')
  await assert.rejects(editProject(first.project,{revision:first.revision,operations:[
    {op:'set_parameter',unit:t.id,parameter:'edge12Delay',value:0}
  ]}),/instantaneous cycle/)
})
