import test from 'node:test'
import assert from 'node:assert/strict'
import { AUDIO_SETTINGS_KEY, DEFAULT_AUDIO_SETTINGS, readAudioSettings, saveAudioSettings, normalizeAudioSettings, validLatencyMs, latencyMs, settingsView } from './settings.js'
import { Audio, requestedLatency } from './audio.js'
const storage=()=>{const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}}

test('Audio settings persist independently from the musical project; URL overrides are temporary',()=>{
  const local=storage()
  local.setItem('muzikmaker.v1','original project')
  assert.deepEqual(readAudioSettings('',local),DEFAULT_AUDIO_SETTINGS)
  assert.ok(saveAudioSettings(local,{profile:'custom',customMs:55}))
  assert.equal(latencyMs(readAudioSettings('',local)),55)
  assert.deepEqual(readAudioSettings('?audioLatency=10',local),{...DEFAULT_AUDIO_SETTINGS,profile:'performance',customMs:55})
  assert.deepEqual(readAudioSettings('?audioLatency=80',local),{...DEFAULT_AUDIO_SETTINGS,profile:'custom',customMs:80})
  assert.equal(latencyMs(readAudioSettings('?audioLatency=9999',local)),55)
  assert.equal(local.getItem('muzikmaker.v1'),'original project')
  assert.equal(JSON.parse(local.getItem(AUDIO_SETTINGS_KEY)).customMs,55)
  local.setItem(AUDIO_SETTINGS_KEY,'broken')
  assert.deepEqual(readAudioSettings('',local),DEFAULT_AUDIO_SETTINGS)
  assert.equal(saveAudioSettings({setItem(){throw Error()}},DEFAULT_AUDIO_SETTINGS),false)
})

test('Custom latency bounds reject malformed values',()=>{
  for(const ms of [4,201,1.5,NaN,Infinity,'10',null])assert.equal(validLatencyMs(ms),false)
  for(const ms of [5,55,200])assert.equal(validLatencyMs(ms),true)
  assert.deepEqual(normalizeAudioSettings({profile:'bogus',customMs:1000}),DEFAULT_AUDIO_SETTINGS)
  assert.equal(requestedLatency('?audioLatency=55'),.055)
})

test('The settings tab exposes every profile, custom bounds and diagnostics',()=>{
  const html=settingsView(null,{audioSettings:{profile:'custom',customMs:55}})
  assert.match(html,/value="performance"/)
  assert.match(html,/value="balanced"/)
  assert.match(html,/value="stability"/)
  assert.match(html,/value="custom" checked/)
  assert.match(html,/min="5" max="200" step="1" value="55"/)
  assert.match(html,/55 ms requested/)
  for(const name of ['requested','base','output','sampleRate','underruns','underrunMs'])assert.match(html,new RegExp('data-setting-metric="'+name+'"'))
})

test('Changing latency closes the old node, drops stale previews and creates a fresh worklet',async()=>{
  const originalContext=globalThis.AudioContext,originalNode=globalThis.AudioWorkletNode
  const contexts=[],nodes=[]
  try {
    globalThis.AudioContext=class {
      constructor(options){this.hint=options.latencyHint;this.state='suspended';this.destination={};this.audioWorklet={addModule:async()=>{}};contexts.push(this)}
      async resume(){this.state='running'}
      async close(){this.state='closed'}
    }
    globalThis.AudioWorkletNode=class {
      constructor(){this.messages=[];this.port={postMessage:data=>this.messages.push(data),close:()=>{this.closed=true}};nodes.push(this)}
      connect(){}
      disconnect(){this.disconnected=true}
    }
    const audio=new Audio(25)
    await audio.start({id:'first'},()=>{},()=>{})
    audio.send({project:{id:'stale'}})
    await audio.setLatency(55)
    assert.equal(contexts[0].state,'closed')
    assert.equal(nodes[0].disconnected,true)
    assert.equal(nodes[0].closed,true)
    assert.equal(audio.projectTimer,undefined)
    assert.equal(audio.pendingProject,undefined)
    assert.equal(audio.diagnostics(),null)
    await audio.start({id:'current'},()=>{},()=>{})
    assert.equal(contexts[1].hint,.055)
    assert.deepEqual(nodes[1].messages,[{project:{id:'current'}}])
    assert.equal(await audio.setLatency(55),false)
    assert.equal(contexts[1].state,'running')
    await assert.rejects(audio.setLatency(-1),/5–200/)
  } finally {
    globalThis.AudioContext=originalContext
    globalThis.AudioWorkletNode=originalNode
  }
})
