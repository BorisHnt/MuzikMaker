import test from 'node:test'
import assert from 'node:assert/strict'
import {StereoRing,RollingPlayback,rollingFrames} from './rolling-buffer.js'
import {RollingProducer} from './rolling-worker.js'
import {RenderProfiler} from './performance.js'
import {Engine} from './engine.js'
import {demo,track,makeModule} from './project.js'
import {upgrade} from './timeline.js'

test('Stereo ring wraps without dropping or overwriting unread samples',()=>{
  const ring=new StereoRing(4),out=[new Float32Array(2),new Float32Array(2)]
  assert.ok(ring.write([1,2,3],[11,12,13]))
  assert.ok(ring.read(out));assert.deepEqual([...out[0]],[1,2])
  assert.ok(ring.write([4,5,6],[14,15,16]))
  assert.equal(ring.write([7],[17]),false)
  assert.ok(ring.read(out));assert.deepEqual([...out[0]],[3,4]);assert.deepEqual([...out[1]],[13,14])
  assert.ok(ring.read(out));assert.deepEqual([...out[0]],[5,6])
  assert.equal(ring.read(out),false)
})

test('Rolling playback waits for prefill, advances the audible clock only on PCM and drops stale generations',()=>{
  const commands=[],port={postMessage:m=>commands.push(m),start(){},close(){}}
  const b=new RollingPlayback(48000),out=[new Float32Array(128),new Float32Array(128)]
  b.attach(port)
  assert.ok(b.start({},0,50,{}))
  assert.equal(b.target,rollingFrames(50,48000))
  assert.equal(b.render(out),false);assert.equal(b.frame,0)
  const generation=b.generation
  while(b.inFlight){
    const n=b.inFlight
    b.receive({generation,type:'pcm',left:new Float32Array(n).fill(.25),right:new Float32Array(n).fill(.5)})
  }
  assert.ok(b.render(out));assert.equal(b.frame,128);assert.equal(out[1][0],.5)
  while(b.ring.count)b.render(out)
  assert.equal(b.render(out),false);assert.equal(b.underruns,1)
  const frozen=b.frame
  b.render(out);assert.equal(b.frame,frozen);assert.equal(b.underruns,1);assert.equal(b.underrunFrames,256)
  b.stop();b.start({},1000,50,{})
  b.receive({generation,type:'pcm',left:new Float32Array(1024),right:new Float32Array(1024)})
  assert.equal(b.ring.count,0)
})

test('Worker producer PCM matches direct engine block for block',()=>{
  const p=upgrade(demo());p.song=true
  const emitted=[],producer=new RollingProducer(data=>emitted.push(data))
  producer.handle({type:'start',generation:1,project:p,rate:48000,frame:0,options:{profile:true}})
  producer.handle({type:'need',generation:1,frames:1024})
  const block=emitted[0]
  assert.equal(block.type,'pcm')
  assert.equal(block.profile.available,true)
  const e=new Engine(48000);e.update(p)
  const stereo=[new Float32Array(128),new Float32Array(128)]
  for(let i=0;i<1024;i+=128){
    e.render(stereo,true)
    assert.deepEqual(block.left.slice(i,i+128),stereo[0])
    assert.deepEqual(block.right.slice(i,i+128),stereo[1])
  }
  producer.handle({type:'stop',generation:1})
  producer.handle({type:'need',generation:1,frames:128})
  assert.equal(emitted.length,1)
})

test('Profiler computes real sampled deadline load and reports missing timers',()=>{
  let t=0
  const prof=new RenderProfiler(48000,()=>t);prof.enabled=true
  prof.begin();const start=prof.time();t+=1;prof.mark('a','track','synth',start);t+=.5;prof.end()
  const report=prof.report()
  assert.equal(report.averageMs,1.5)
  assert.equal(report.units[0].ms,1)
  assert.equal(report.overBudget,0)
  const missing=new RenderProfiler(48000,null);missing.enabled=true
  assert.deepEqual(missing.report(),{available:false})
})

test('Idle track sleep wakes on a real event and excludes sidechains',()=>{
  const p=upgrade(demo())
  p.tracks=[track('orbital-k01',1)]
  const t=p.tracks[0]
  t.fx=[]
  for(const pat of t.patterns)for(const step of pat)step.on=false
  const e=new Engine(48000);e.sleepEnabled=true;e.update(p)
  const out=[new Float32Array(128),new Float32Array(128)]
  for(let i=0;i<200;i++)e.render(out,false)
  assert.equal(e.tracks.get(t.id).sleeping,true)
  e.tap(t.id)
  e.render(out,false)
  assert.equal(e.tracks.get(t.id).sleeping,false)
  assert.ok(e.tracks.get(t.id).units.get(t.id).peak>0)
  const other=track('orbital-k01',1),fx=makeModule('pulse-sc1')
  fx.source=t.id;other.fx=[fx];p.tracks.push(other);e.update(p)
  assert.equal(e.tracks.get(t.id).canSleep,false)
  assert.equal(e.tracks.get(other.id).canSleep,false)
})

test('Dedicated worker transfers PCM across a real MessageChannel',async()=>{
  const {Worker,MessageChannel}=await import('node:worker_threads')
  const url=new URL('./rolling-worker.js',import.meta.url).href
  const code=`const {parentPort}=require('node:worker_threads');
    globalThis.self={};import(${JSON.stringify(url)}).then(()=>{
      parentPort.on('message',data=>self.onmessage({data}));parentPort.postMessage('ready')
    })`
  const worker=new Worker(code,{eval:true})
  const {port1,port2}=new MessageChannel()
  const wait=(emitter,event)=>new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('worker timeout')),5000)
    emitter.once(event,data=>{clearTimeout(timer);resolve(data)})
  })
  try{
    await wait(worker,'message')
    worker.postMessage({port:port1},[port1])
    const project=upgrade(demo());project.song=true
    port2.postMessage({type:'start',generation:1,project,rate:48000,frame:0,options:{profile:true}})
    const result=wait(port2,'message')
    port2.postMessage({type:'need',generation:1,frames:1024})
    const pcm=await result
    assert.equal(pcm.type,'pcm')
    assert.equal(pcm.left.length,1024)
    assert.equal(pcm.right.length,1024)
    assert.ok(pcm.left.every(Number.isFinite))
  }finally{port2.close();await worker.terminate()}
})
