import test from 'node:test'
import assert from 'node:assert/strict'

test('Arrange playback skips rack-only scopes and still publishes transport and levels',async()=>{
  const messages=[]
  let Studio
  globalThis.sampleRate=48000
  globalThis.currentFrame=0
  globalThis.AudioWorkletProcessor=class {
    constructor(){this.port={postMessage:data=>messages.push(data)}}
  }
  globalThis.registerProcessor=(name,processor)=>{assert.equal(name,'muzikmaker');Studio=processor}
  try {
    await import('./processor.js')
    const p=new Studio()
    let scopeReads=0, renders=0
    const atlas={id:'atlas-s2',p:{schemaVersion:2},voices:[],get motionTrace(){scopeReads++;return [1,2]},
      motionAt:0,values:{cutoffA:200,cutoffB:200},peak:0}
    p.engine={project:{},tracks:new Map([['track',{peak:.5,units:new Map([['atlas',atlas]])}]]),
      frame:0,duration:100,position:0,peak:.5,render(){renders++}}
    p.awake=true
    p.playing=true
    const out=[[new Float32Array(128),new Float32Array(128)]]
    assert.equal(p.process([],out),true)
    assert.equal(scopeReads,0)
    assert.equal(messages[0].levels.track,.5)
    assert.deepEqual(messages[0].effects,{})
    p.rackMeters=true
    globalThis.currentFrame=1600
    assert.equal(p.process([],out),true)
    assert.equal(scopeReads,1)
    assert.deepEqual(messages[1].effects.atlas.motion,[1,2])
    assert.equal(renders,2)
  } finally {
    for(const key of ['sampleRate','currentFrame','AudioWorkletProcessor','registerProcessor'])delete globalThis[key]
  }
})
