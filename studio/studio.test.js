import test from 'node:test'
import assert from 'node:assert/strict'
import { demo, validate, makeModule } from './project.js'
import { Engine } from './engine.js'
import { bounce } from './bounce.js'

test('Legacy claps keep their sound and Voices changes the rendered hit',()=>{
  const p=demo()
  const clap=p.tracks.find(t=>t.type==='elev-cl4')
  p.tracks=[clap]
  clap.patterns[0][0].on=true
  p.length=2
  const original=bounce(p)
  delete clap.params.voices
  assert.deepEqual(bounce(validate(p)),original)
  clap.params.voices=8
  assert.notDeepEqual(bounce(validate(p)),original)
  clap.params.voices=9
  assert.throws(()=>validate(p))
})

test('A saved project preserves the mix, patterns and sidechain references',()=>{
  const p=demo()
  p.tracks[1].fx.push({...makeModule('pulse-sc1'),source:p.tracks[0].id})
  const restored=validate(JSON.parse(JSON.stringify(p)))
  assert.deepEqual(restored,p)
  restored.tracks.shift()
  assert.throws(()=>validate(restored))
  p.tracks[0].params.tune=Infinity
  assert.throws(()=>validate(p))
})

test('At 240 BPM, early steps and delayed ratchets survive block and loop boundaries',()=>{
  const p=demo()
  p.tracks.length=1
  const t=p.tracks[0]
  t.fx=[]
  Object.assign(p,{bpm:240,division:32,swing:60,length:2})
  Object.assign(t.patterns[0][0],{on:true,timing:-30})
  Object.assign(t.patterns[0][1],{on:true,timing:30,ratchet:4})
  const engine=new Engine(48000)
  engine.update(p)
  const hits=[]
  engine.tracks.get(t.id).units.get(t.id).onEvent=e=>hits.push(engine.frame+e.offset)
  const out=[new Float32Array(128),new Float32Array(128)]
  while(engine.frame<4608)engine.render(out,true)
  assert.deepEqual(hits,[0,1560,3840,3990,4140,4290,4560])
})

test('Song slots, mute and master limiting reach the exported stereo PCM',()=>{
  const p=demo()
  Object.assign(p,{song:true,length:4,bpm:120,swing:0,master:6})
  p.tracks.length=1
  const t=p.tracks[0]
  t.clips=[-1,0]
  t.gain=6
  t.params.level=6
  const wav=bounce(p)
  const pcm=new Int16Array(wav,44)
  assert.equal(pcm.length,96000)
  assert.ok(pcm.subarray(0,48000).every(x=>x===0))
  assert.ok(pcm.subarray(48000).some(x=>Math.abs(x)>20000))
  assert.ok(pcm.every(x=>Math.abs(x)<29210))
  t.mute=true
  assert.ok(new Int16Array(bounce(p),44).every(x=>x===0))
})
