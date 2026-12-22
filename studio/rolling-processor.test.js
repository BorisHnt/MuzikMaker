import test from 'node:test'
import assert from 'node:assert/strict'
import {RollingProducer} from './rolling-worker.js'
import {demo} from './project.js'
import {upgrade} from './timeline.js'

test('Real worklet switches worker PCM playback to live DSP on an edit and ignores stale PCM',async()=>{
  let Studio
  const messages=[]
  globalThis.sampleRate=48000;globalThis.currentFrame=0
  globalThis.AudioWorkletProcessor=class{constructor(){this.port={postMessage:data=>messages.push(data)}}}
  globalThis.registerProcessor=(name,processor)=>{Studio=processor}
  try {
    await import('./processor.js')
    const studio=new Studio()
    const producer=new RollingProducer(data=>studio.rolling.receive(data))
    const port={start(){},close(){},postMessage:data=>producer.handle(data)}
    const send=data=>studio.port.onmessage({data})
    const project=upgrade(demo());project.song=true
    send({project})
    send({performanceOptions:{rolling:true,bufferMs:50,profile:true,sleep:false}})
    send({bufferPort:port})
    send({play:true,buffered:true})
    assert.ok(studio.rolling.ring)
    assert.equal(studio.rolling.ring.count,studio.rolling.target)
    const out=[[new Float32Array(128),new Float32Array(128)]]
    send({monitor:{id:'start',action:'start'}})
    studio.process([],out)
    send({monitor:{id:'read',action:'read',seconds:1}})
    const capture=messages.find(m=>m.monitorReply==='read').value
    assert.deepEqual(capture.left,out[0][0]);assert.deepEqual(capture.right,out[0][1])
    send({monitor:{id:'stop',action:'stop'}})
    assert.equal(studio.monitor,null)
    assert.equal(studio.rolling.mode,'rolling')
    assert.equal(studio.engine.frame,128)
    const generation=studio.rolling.generation
    send({project:{...project,master:-6}})
    assert.equal(studio.rolling.mode,'live edit')
    assert.equal(studio.rolling.ring,null)
    assert.equal(studio.engine.frame,128)
    studio.rolling.receive({generation,type:'pcm',left:new Float32Array(128),right:new Float32Array(128)})
    assert.equal(studio.rolling.ring,null)
    globalThis.currentFrame=128;studio.process([],out)
    assert.equal(studio.engine.frame,256)
    send({play:false,reset:true})
    assert.equal(studio.engine.frame,0)
    send({play:true,buffered:false})
    assert.equal(studio.rolling.ring,null)
  }finally{for(const key of ['sampleRate','currentFrame','AudioWorkletProcessor','registerProcessor'])delete globalThis[key]}
})
