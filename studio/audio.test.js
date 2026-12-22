import test from 'node:test'
import assert from 'node:assert/strict'
import { Audio, requestedLatency } from './audio.js'

test('Audio latency is bounded and explicitly configurable',()=>{
  assert.equal(requestedLatency(),.025)
  assert.equal(requestedLatency('?audioLatency=10'),.010)
  assert.equal(requestedLatency('?audioLatency=40'),.040)
  assert.equal(requestedLatency('?audioLatency=-1'),.025)
  assert.equal(requestedLatency('?audioLatency=9999'),.025)
})

test('Rapid project updates are coalesced without reordering transport or live events',async()=>{
  const audio=new Audio(), messages=[]
  audio.node={port:{postMessage:data=>messages.push(structuredClone(data))}}
  audio.send({project:{version:1}})
  audio.send({project:{version:2}})
  assert.equal(messages.length,0)
  audio.send({seek:16,play:true})
  assert.deepEqual(messages,[{project:{version:2}},{seek:16,play:true}])
  audio.send({project:{version:3}})
  audio.send({project:{version:4}})
  audio.send({live:{event:{type:'noteOn'}}})
  assert.deepEqual(messages.slice(2),[{project:{version:4}},{live:{event:{type:'noteOn'}}}])
  audio.send({project:{version:5}})
  audio.send({project:{version:6}})
  await new Promise(resolve=>setTimeout(resolve,70))
  assert.deepEqual(messages.at(-1),{project:{version:6}})
  assert.equal(messages.length,5)
  assert.equal(audio.projectTimer,undefined)
})

test('Diagnostics never invent latency or underrun measurements',()=>{
  const audio=new Audio()
  assert.equal(audio.diagnostics(),null)
  audio.latencyHint=.025
  audio.context={sampleRate:48000,baseLatency:.012}
  assert.deepEqual(audio.diagnostics(),{
    requestedMs:25,baseMs:12,outputMs:null,sampleRate:48000,underruns:null,underrunMs:null
  })
  audio.context.outputLatency=.020
  audio.context.playbackStats={underrunEvents:3,underrunDuration:.010}
  assert.equal(audio.diagnostics().underruns,3)
  assert.equal(audio.diagnostics().underrunMs,10)
  assert.equal(audio.diagnostics().outputMs,20)
})

test('Worklet receives project before play and uses the native latency hint',async()=>{
  const messages=[],originalContext=globalThis.AudioContext,originalNode=globalThis.AudioWorkletNode
  try {
    globalThis.AudioContext=class {
      constructor(options){assert.equal(options.latencyHint,.025);this.state='suspended';this.destination={};this.audioWorklet={addModule:async()=>{}}}
      async resume(){this.state='running'}
    }
    globalThis.AudioWorkletNode=class {
      constructor(){this.port={postMessage:data=>messages.push(data)}}
      connect(){}
    }
    const audio=new Audio()
    await audio.start({id:'first'},()=>{},()=>{})
    audio.send({play:true})
    assert.deepEqual(messages,[{project:{id:'first'}},{play:true}])
    await audio.start({id:'second'},()=>{},()=>{})
    assert.equal(messages.length,2)
  } finally {
    globalThis.AudioContext=originalContext
    globalThis.AudioWorkletNode=originalNode
  }
})
