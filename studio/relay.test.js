import test from 'node:test'
import assert from 'node:assert/strict'
import { createModule } from '../dsp/src/index.js'
import { DelayLine, OnePole, lerp } from '../dsp/src/core.js'
import { relayPresetPatch } from '../dsp/src/effects/relay-parameters.js'
import { demo, validate } from './project.js'
import { catalogInfo, editProject, revision } from './mcp-commands.js'

function render(unit,frames,signal=()=>0,right=()=>0,before=()=>{}) {
  const out=[new Float32Array(frames),new Float32Array(frames)]
  const left=new Float32Array(unit.maxFrames),other=new Float32Array(unit.maxFrames)
  for(let at=0;at<frames;){
    const n=Math.min(unit.maxFrames,frames-at)
    for(let i=0;i<n;i++){left[i]=signal(at+i);other[i]=right(at+i)}
    before(at)
    unit.process([[left.subarray(0,n),other.subarray(0,n)]],out.map(channel=>channel.subarray(at,at+n)))
    at+=n
  }
  assert.equal(unit.faults,0)
  return out
}

const impulse=i=>Number(i===0)
const maximum=a=>a.reduce((peak,x)=>Math.max(peak,Math.abs(x)),0)

test('Relay resolves dotted stereo delays, host and tap tempo at supported sample rates',()=>{
  for(const [sampleRate,maxFrames] of [[44100,73],[48000,128],[96000,255]]) {
    const params={...relayPresetPatch('Tape / Crossed Signal'),lfoTimeDepth:0,mix:1,width:1}
    const delay=createModule('relay-dl4',{sampleRate,maxFrames,params})
    delay.setHostBpm(80)
    const out=render(delay,sampleRate,impulse,impulse)
    for(const [i,t] of [.5625,.75].entries()){
      const a=out[i],position=Math.round(sampleRate*t)
      assert.equal(maximum(a.subarray(0,position-1)),0)
      assert.ok(maximum(a.subarray(position-1,position+2))>=.75)
    }
    const local=createModule('relay-dl4',{sampleRate,maxFrames,params:{bpm:80,bpmSource:1,mix:1,divisionL:.5,rhythmL:2}})
    local.setHostBpm(125)
    assert.equal(render(local,sampleRate/2,impulse)[0].findIndex(x=>x!==0),sampleRate/4)
  }
})

test('Relay feedback decays, ping-pong alternates, positive width leaves the mono mean intact',()=>{
  const params={syncL:0,timeL:.01,feedback:.6,mix:1,routing:1,legacyFilter:1,filterEnabled:0}
  const out=render(createModule('relay-dl4',{params}),3000,impulse)
  for(let i=1;i<=5;i++){
    assert.ok(Math.abs(out[(i+1)%2][i*480]-.6**(i-1))<1e-5)
    assert.equal(out[i%2][i*480],0)
  }
  for(const width of [0,1,2]) {
    const fx=createModule('relay-dl4',{params:{...params,width}})
    const [l,r]=render(fx,600,impulse)
    assert.equal(l[480]+r[480],1)
    assert.equal(l[480]-r[480],width)
  }
})

test('Relay dry/wet, ducking and transition modes stay bounded through tempo changes and freeze',()=>{
  const sr=48000,wave=i=>.45*Math.sin(i*.18)
  const dry=createModule('relay-dl4',{params:{mix:0}})
  const [clean]=render(dry,2400,wave)
  assert.deepEqual(clean,Float32Array.from(clean,(_,i)=>wave(i)))
  const params={timeL:.01,syncL:0,mix:1,feedback:.95,filterQ:1.5,hq:1,lfoTimeDepth:50,lfoFilterDepth:4}
  for(const transition of [0,1,2]) {
    const fx=createModule('relay-dl4',{params:{...params,transition}})
    const [l,r]=render(fx,sr*3,i=>i<5000?wave(i):0,()=>0,at=>{
      if(at===1280)fx.preset({syncL:1,divisionL:.125})
      if(at===3200)fx.setHostBpm(125)
      if(at===5120)fx.setParam('freeze',1)
      if(at===sr*2)fx.preset({freeze:0,timeL:8,syncL:0})
    })
    for(const channel of [l,r]){
      assert.ok(channel.every(Number.isFinite))
      assert.ok(maximum(channel)<1)
    }
    assert.ok(maximum(l.subarray(8000,20000))>.001)
    fx.reset()
    assert.equal(maximum(render(fx,256)[0]),0)
  }
  const listen=duck=>render(createModule('relay-dl4',{params:{
    syncL:0,timeL:.02,mix:1,duck,feedback:0,duckReleaseMs:200
  }}),24000,i=>i<12000?.8:0)[0]
  assert.ok(Math.abs(listen(1)[8000])<Math.abs(listen(0)[8000])*.3)
})

test('Relay can keep audible tails through bypass and stop injecting new repeats',()=>{
  const params={syncL:0,timeL:.05,feedback:0,mix:1}
  const when=128,second=12000
  for(const tails of [0,1]) {
    const fx=createModule('relay-dl4',{params:{...params,tails}})
    const [left]=render(fx,second+2600,i=>Number(i===0||i===second),()=>0,at=>{
      if(at===when)fx.setParam('bypass',1)
    })
    assert.ok(left[2400]>(tails?.99:0)&&left[2400]<(tails?1.01:.001))
    assert.ok(left[second]>.99)
    assert.ok(Math.abs(left[second+2400])<.001)
  }
})

test('V1 Relay projects migrate without audible changes or dropped automation lanes',()=>{
  const project=demo()
  const legacy={sync:0,bpm:120,division:.75,time:.01675,feedback:.71,tone:5400,mix:.46,pingPong:.36,bypass:0}
  const fx={id:'relay-original',type:'relay-dl4',params:{...legacy}}
  project.tracks[0].fx.push(fx)
  project.lanes=[['time',.001,4,.02],['tone',100,20000,3200],['pingPong',0,1,.62]].map(([key,min,max,value],index)=>({
    id:'automation-'+index,target:fx.id+'/'+key,scope:0,enabled:true,min,max,points:[{at:0,value,curve:'linear',tension:.65}]
  }))
  validate(project)
  assert.deepEqual(project.lanes.map(l=>l.target),['relay-original/timeL','relay-original/lpHz','relay-original/cross'])
  assert.deepEqual(project.lanes.map(l=>l.points[0].value),[.02,3200,.62])
  assert.equal(fx.params.legacyFilter,1)
  assert.equal(fx.params.timeR,legacy.time)
  const sr=48000,n=8000
  const [actualL,actualR]=render(createModule('relay-dl4',{params:fx.params}),n,i=>i===0?1:0,i=>i===125?.7:0)
  const a=new DelayLine(8*sr),b=new DelayLine(8*sr),fa=new OnePole(),fb=new OnePole()
  for(let i=0;i<n;i++){
    const l=Number(i===0),r=i===125?Math.fround(.7):0
    const al=a.read(legacy.time*sr),br=b.read(legacy.time*sr)
    const fl=fa.low(al,legacy.tone,sr),fr=fb.low(br,legacy.tone,sr)
    a.write(l+legacy.feedback*lerp(fl,fr,legacy.pingPong))
    b.write(r+legacy.feedback*lerp(fr,fl,legacy.pingPong))
    assert.equal(actualL[i],Math.fround(lerp(l,al,legacy.mix)))
    assert.equal(actualR[i],Math.fround(lerp(r,br,legacy.mix)))
  }
  assert.deepEqual(validate(structuredClone(project)),project)
})

test('MCP can discover and load Relay presets with the existing parameter transaction',async()=>{
  const info=catalogInfo({module:'relay-dl4'})[0]
  assert.equal(info.presets.length,6)
  const project=demo()
  const parameters=Object.entries(info.preset_parameters['Micro Width']).map(([parameter,value])=>({parameter,value}))
  const next=await editProject(project,{revision:await revision(project),operations:[
    {op:'add_effect',track:project.tracks[0].id,type:'relay-dl4',alias:'delay'},
    {op:'set_parameters',unit:'delay',parameters}
  ]})
  const fx=next.project.tracks[0].fx.at(-1)
  assert.equal(fx.params.timeR,.023)
  assert.equal(fx.params.syncL,0)
  assert.equal(fx.params.link,0)
})
