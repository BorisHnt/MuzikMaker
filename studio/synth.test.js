import test from 'node:test'
import assert from 'node:assert/strict'
import { createModule } from '../dsp/src/index.js'
import { track, demo, synths, validate } from './project.js'
import { applyPad, genetics, loadGenome, pads, saveGenome } from './genome.js'
import { newNote, putNote } from './piano.js'
import { Engine } from './engine.js'
import { bounce } from './bounce.js'

const block=()=>[new Float32Array(128),new Float32Array(128)]
function song(type) {
  const t=track(type,2)
  const p={...demo(),tracks:[t],length:4,bpm:120,swing:0}
  t.patterns[0].push(newNote(0,48,2))
  return {p,t}
}

test('All synths round-trip, play in the selected slot and respect mute in the WAV',()=>{
  for(const type of Object.keys(synths)) {
    const {p,t}=song(type)
    p.song=true
    t.clips=[-1,0]
    const loaded=validate(JSON.parse(JSON.stringify(p)))
    assert.deepEqual(loaded,p)
    const pcm=new Int16Array(bounce(loaded,24000),44)
    assert.ok(pcm.subarray(0,24000).every(x=>x===0),type)
    assert.ok(pcm.subarray(24000).some(x=>Math.abs(x)>100),type)
    t.mute=true
    assert.ok(new Int16Array(bounce(p,24000),44).every(x=>x===0))
  }
})

test('Swing and legato keep exact onsets and distinct IDs across a loop',()=>{
  const {p,t}=song('pulse-b1')
  p.swing=25
  p.length=2
  t.patterns[0]=[newNote(0,48),{...newNote(1,55),slide:true}]
  const e=new Engine(48000),out=block()
  e.update(p)
  const voice=e.tracks.get(t.id).units.get(t.id)
  const log=[],onEvent=voice.onEvent.bind(voice)
  voice.onEvent=event=>{log.push([event.type,event.id,e.frame+event.offset]);onEvent(event)}
  while(e.frame<12100)e.render(out,true)
  assert.deepEqual(log,[['noteOn',1,0],['noteOn',2,7500],['noteOff',1,7500],['noteOn',3,12000],['noteOff',2,12000]])
  assert.equal(voice.heldCount,1)
  e.live(t.id,{type:'noteOn',id:'key',note:65})
  e.render(out,false)
  assert.equal(voice.heldCount,1)
  assert.equal(voice.voices[0].id,'key')
  e.live(t.id,{type:'noteOff',id:'key'})
  e.render(out,false)
  assert.equal(voice.heldCount,0)
})

test('Deleted notes release even when tempo or clip changes',()=>{
  const {p,t}=song('atlas-s2')
  const e=new Engine(48000),out=block()
  e.update(p)
  e.render(out,true)
  p.bpm=80
  t.patterns[0]=[]
  e.update(p)
  e.render(out,true)
  const row=e.tracks.get(t.id)
  assert.equal(row.pending.length,0)
  assert.equal(row.units.get(t.id).voices[0].env.stage,4)
})

test('Piano note replacement and imports reject malformed notes and genomes',()=>{
  const {p,t}=song('morphogen-bz')
  putNote(t.patterns[0],newNote(0,48,3))
  assert.equal(t.patterns[0].length,1)
  for(const prop of [{note:122},{duration:0},{start:32},{detune:NaN},{velocity:-1}]) {
    const bad=structuredClone(p)
    Object.assign(bad.tracks[0].patterns[0][0],prop)
    assert.throws(()=>validate(bad))
  }
  const patch=JSON.parse(saveGenome(t))
  patch.genomes[0].spectrum.pop()
  assert.throws(()=>loadGenome(t,patch))
  assert.equal(t.genomes[0].spectrum.length,32)
  t.preview=true
  assert.throws(()=>validate(p))
})

test('Morphogen mutations are reproducible, non-destructive and recallable',()=>{
  const {p,t}=song('morphogen-bz')
  const parents=structuredClone(t.genomes)
  const copy=structuredClone(t)
  for(const a of [t,copy]){genetics(a,'cross');genetics(a,'mutate')}
  assert.deepEqual(t.child,copy.child)
  assert.deepEqual(t.genomes,parents)
  const patch=saveGenome(t)
  const rendered=bounce(p,24000)
  genetics(t,'parentA')
  assert.notDeepEqual(bounce(p,24000),rendered)
  loadGenome(t,JSON.parse(patch))
  assert.deepEqual(bounce(p,24000),rendered)
  genetics(t,'keepB')
  assert.deepEqual(t.genomes[1],t.child)
  assert.notEqual(t.genomes[1],t.child)
  pads.forEach((_,i)=>{applyPad(t,i);validate(p)})
})

test('Eight independent Morphogen grain clouds pan, release and reset deterministically',()=>{
  const dsp=createModule('morphogen-bz')
  const events=Array.from({length:8},(_,i)=>({offset:0,type:'noteOn',id:i,note:41+3*i}))
  const out=block()
  dsp.process([],out,events)
  assert.equal(new Set(dsp.voices.map(v=>v.grains)).size,8)
  assert.ok(dsp.voices.every(v=>v.active && v.grains[0].life))
  assert.notDeepEqual(out[0],out[1])
  const first=structuredClone(out)
  dsp.process([],out,[{type:'noteOff',offset:0,id:3}])
  assert.equal(dsp.voices.filter(v=>v.env.stage===4).length,1)
  dsp.reset()
  dsp.process([],out,events)
  assert.deepEqual(out,first)
})

test('Five Morphogen modes render distinct finite audio and legacy projects retain Anomaly',()=>{
  const {p,t}=song('morphogen-bz')
  t.params.attack=.01
  const samples=[]
  for(const mode of ['harmonic','ethereal','organic','abyss','anomaly']){
    t.mode=mode
    const pcm=new Int16Array(bounce(validate(p),24000),44)
    assert.ok(pcm.some(x=>x!==0))
    assert.ok(samples.every(previous=>previous.some((x,i)=>x!==pcm[i])))
    samples.push(pcm)
  }
  delete t.mode
  assert.deepEqual(new Int16Array(bounce(validate(p),24000),44),samples.at(-1))
})
