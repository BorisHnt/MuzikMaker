import test from 'node:test'
import assert from 'node:assert/strict'
import { createModule } from '../dsp/src/index.js'
import { track, demo, synths, validate } from './project.js'
import { applyPad, genetics, loadGenome, pads, saveGenome } from './genome.js'
import { newNote, putNote } from './piano.js'
import { Engine } from './engine.js'
import { bounce } from './bounce.js'
import { glideRoutes, glideSources, matchVoices, removeGlideLink, setGlideLink } from './voice-leading.js'
import { captureNotes, editNoteGroup, notePositionClash, occupiedNotePositions, pasteNotes, splitNotes } from './piano-selection.js'

const block=()=>[new Float32Array(128),new Float32Array(128)]

test('Pasting notes preserves their spacing and remaps only the glides in the selection',()=>{
  const source=newNote(1.25,60,2)
  const target={...newNote(5.5,72,2),glideFrom:source.id,slide:true,bend:3,curve:.75,expression:.63}
  const notes=[source,target],clipboard=captureNotes(notes)
  const pasted=pasteNotes(notes,clipboard,10,32)
  assert.deepEqual(pasted.map(n=>n.start),[10,14.25])
  assert.equal(pasted[1].glideFrom,pasted[0].id)
  assert.notEqual(pasted[0].id,source.id)
  assert.equal(target.glideFrom,source.id)
  assert.equal(pasted[1].bend,3)
  assert.equal(pasted[1].expression,.63)
  assert.equal(pasted[1].curve,.75)

  const [unlinked]=pasteNotes(notes,captureNotes([target]),20,32)
  assert.equal(unlinked.glideFrom,null)
  assert.equal(unlinked.slide,false)
  assert.equal(unlinked.bend,3)
  const before=structuredClone(notes)
  assert.throws(()=>pasteNotes(notes,clipboard,10,32),/same pitch and start/)
  assert.throws(()=>pasteNotes(notes,clipboard,30,32),/do not fit/)
  assert.deepEqual(notes,before)
})

test('Moving a selection clamps the group as a whole and preserves its glide links',()=>{
  const a=newNote(2.5,121,3),b={...newNote(6.5,125,1),glideFrom:a.id,slide:true}
  const occupied=newNote(15+63/64,127)
  const moved=editNoteGroup([a,b],undefined,20,7,16)
  assert.deepEqual(moved.map(n=>[n.start,n.note,n.duration]),[[11+63/64,123,3],[15+63/64,127,1]])
  assert.equal(moved[1].glideFrom,moved[0].id)
  assert.deepEqual([a.start,b.start],[2.5,6.5])
  const used=occupiedNotePositions([a,b,occupied],[a,b])
  assert.equal(notePositionClash([a,b],used),false)
  assert.equal(notePositionClash(moved,used),true)
})

test('Resizing a selection keeps the opposite edges in place and retains a minimum length',()=>{
  const notes=[newNote(2,60,2),newNote(6,64,3)]
  const left=editNoteGroup(notes,'left',-4,0,12)
  assert.deepEqual(left.map(n=>[n.start,n.duration,n.start+n.duration]),[[0,4,4],[4,5,9]])
  const right=editNoteGroup(notes,'right',6,0,12)
  assert.deepEqual(right.map(n=>[n.start,n.duration]),[[2,5],[6,6]])
  const squeezed=editNoteGroup(notes,'left',4,0,12)
  assert.deepEqual(squeezed.map(n=>[n.duration,n.start+n.duration]),[[1/64,4],[1+1/64,9]])
})

test('Cutting notes keeps timing and redirects each outgoing glide from the appropriate piece',()=>{
  const upstream=newNote(0,55),source=newNote(2,60,6),peer=newNote(1,48,7)
  const early=newNote(4,64),late=newNote(10,67)
  setGlideLink(upstream,source)
  setGlideLink(source,early)
  setGlideLink(source,late)
  setGlideLink(peer,late)
  const list=[upstream,source,peer,early,late]
  const [right,peerRight]=splitNotes(list,[source,peer,early],5.25,16)
  assert.deepEqual([source.start,source.duration,right.start,right.duration],[2,3.25,5.25,2.75])
  assert.deepEqual(glideSources(source),[upstream.id])
  assert.equal(right.slide,false)
  assert.deepEqual(glideSources(early),[source.id])
  assert.deepEqual(glideSources(late),[right.id,peerRight.id])
  assert.equal(new Set(list.map(n=>n.id)).size,list.length)

  const before=structuredClone(list)
  assert.throws(()=>splitNotes(list,[source,right],5.25,16),/inside a selected note/)
  assert.throws(()=>splitNotes(list,[source],3,3),/inside a selected note/)
  assert.deepEqual(list,before)
})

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

test('Chord voice leading keeps shared tones, minimizes travel and respects manual links',()=>{
  const sources=[{id:'g',pitch:67},{id:'low',pitch:48},{id:'c',pitch:60},{id:'e',pitch:64}]
  const close=[{id:'b',pitch:71},{id:'stay',pitch:64},{id:'d',pitch:62}]
  const pairs=(notes)=>[...matchVoices(sources,notes)].map(([id,s])=>[id,s.id])
  assert.deepEqual(pairs(close).sort(),[['b','g'],['d','c'],['stay','e']])
  assert.deepEqual(pairs([{...close[0],glideFrom:'c'},...close.slice(1)]).sort(),[['b','c'],['d','g'],['stay','e']])
  assert.equal(pairs([{...close[0],glideFrom:'missing'}]).length,0)
  const expanded=matchVoices(sources.slice(0,1),[...close,{id:'f',pitch:66}])
  assert.deepEqual([...expanded.keys()],['f'])
})

test('Polyphonic chord glides preserve the voice and envelope on all three poly synths',()=>{
  for(const type of ['atlas-s2','nexus-f4','morphogen-bz']) {
    const {p,t}=song(type)
    p.swing=25
    const chord=[60,64,67].map(n=>newNote(0,n))
    Object.assign(chord[0],{bend:2,expression:.4})
    t.patterns[0]=[...chord,...[59,64,69,77].map(n=>({
      ...newNote(1,n,2),slide:true,glide:1,curve:0,velocity:68
    }))]
    const e=new Engine(48000),out=block(),transitions=[]
    e.update(p)
    const synth=e.tracks.get(t.id).units.get(t.id),onEvent=synth.onEvent.bind(synth)
    synth.onEvent=event=>{
      if(event.type!=='noteTransition'){onEvent(event);return}
      const voice=synth.voices.find(v=>v.id===event.fromId)
      const {t,renderedGain,note,renderedBend}=voice
      const phase=voice.phase.slice()
      onEvent(event)
      assert.equal(voice.id,event.id,type)
      assert.equal(voice.t,t,type)
      assert.deepEqual(voice.phase,phase,type)
      assert.equal(voice.glideStart,note+renderedBend,type)
      assert.equal(voice.velocityFrom,renderedGain,type)
      transitions.push([event.note,event.fromId,e.frame+event.offset])
    }
    while(e.frame<10700)e.render(out,true)
    assert.deepEqual(transitions,[[59,1,7500],[64,2,7500],[69,3,7500]],type)
    const voice=synth.voices.find(v=>v.id===4)
    assert.ok(voice.note>59&&voice.note<62,type)
    assert.ok(synth.voices.some(v=>v.active&&v.note===77),type)
    while(e.frame<17000)e.render(out,true)
    assert.equal(voice.note,59,type)
    assert.ok(out[0].some(sample=>Math.abs(sample)>.001),type)
    e.render(out,false)
    assert.equal(e.tracks.get(t.id).pending.length,0,type)
    assert.equal(voice.env.stage,4,type)
  }
})

test('Explicit glide links carry across a loop and are chased only from notes that really played',()=>{
  const {p,t}=song('atlas-s2')
  const last=newNote(3,67), first={...newNote(0,60),slide:true,glideFrom:last.id}
  t.patterns[0]=[first,last]
  const e=new Engine(48000),out=block()
  e.update(p)
  const synth=e.tracks.get(t.id).units.get(t.id),events=[],onEvent=synth.onEvent.bind(synth)
  synth.onEvent=event=>{events.push([event.type,event.note,e.frame+event.offset]);onEvent(event)}
  while(e.frame<24100)e.render(out,true)
  assert.deepEqual(events.filter(([type])=>type!=='noteOff'),[
    ['noteOn',60,0],['noteOn',67,18000],['noteTransition',60,24000]
  ])
  e.seek(0)
  e.render(out,true)
  assert.deepEqual(events.at(-1),['noteOn',60,0])
})

test('Directed glides start at the source end and arrive at the written destination',()=>{
  const {p,t}=song('nexus-f4')
  p.swing=25
  const short=newNote(0,60),overlap=newNote(0,67,3)
  const down={...newNote(2,58),slide:true,glideFrom:overlap.id}
  const up={...newNote(2,70),slide:true,glideFrom:short.id}
  t.patterns[0]=[short,overlap,down,up]
  const e=new Engine(48000),out=block()
  e.update(p)
  const synth=e.tracks.get(t.id).units.get(t.id),events=[],onEvent=synth.onEvent.bind(synth)
  synth.onEvent=event=>{events.push([event.type,event.note,event.fromId,e.frame+event.offset,event.glideSteps]);onEvent(event)}
  while(e.frame<8000)e.render(out,true)
  assert.deepEqual(events.filter(([type])=>type==='noteTransition'),[
    ['noteTransition',70,1,7500,.75]
  ])
  const ramp=synth.voices.find(v=>v.target===70)
  assert.ok(ramp.note>60&&ramp.note<70)
  while(e.frame<12100)e.render(out,true)
  assert.deepEqual(events.filter(([type])=>type==='noteTransition'),[
    ['noteTransition',70,1,7500,.75],['noteTransition',58,2,12000,0]
  ])
  assert.equal(ramp.note,70)
  assert.deepEqual(t.patterns[0].map(n=>n.duration),[1,3,1,1])
})

test('Seeking to or into a glide restores its pitch trajectory for real oscillators',()=>{
  const {p,t}=song('atlas-s2')
  p.length=8
  const source={...newNote(0,60),bend:2}
  const destination={...newNote(4,74,4),slide:true,glideFrom:source.id,glide:2,curve:0}
  t.patterns[0]=[source,destination]
  for(const fs of [44100,48000]) {
    const e=new Engine(fs),out=block()
    e.update(p)
    const synth=e.tracks.get(t.id).units.get(t.id),phase=synth.phase.bind(synth)
    const heard=[]
    synth.phase=(voice,index,frequency)=>{
      if(index===0&&voice.target===74)heard.push({pitch:voice.note,frequency})
      return phase(voice,index,frequency)
    }
    for(const [step,pitch] of [[1,62],[2,66],[3,70],[4,74],[7,74]]) {
      heard.length=0
      e.seek(step)
      e.render(out,true)
      assert.equal(heard.length,128)
      assert.ok(Math.abs(heard[0].pitch-pitch)<.003,fs+' Hz, step '+step)
      if(step<4)assert.ok(heard.at(-1).frequency>heard[0].frequency)
    }
  }
})

test('A held voice splits into independent pitches and a later destination continues the first branch',()=>{
  for(const type of ['atlas-s2','nexus-f4','morphogen-bz']) {
    const {p,t}=song(type)
    p.length=8
    const source=newNote(0,60)
    const low={...newNote(2,55,2),slide:true,glideFrom:source.id,curve:0,glide:1}
    const high={...newNote(2,72,3),slide:true,glideFrom:source.id,curve:1,glide:3}
    const next={...newNote(5,52),slide:true,glideFrom:source.id,glide:1}
    t.patterns[0]=[source,high,low,next]
    assert.equal(glideRoutes(t.patterns[0]).incoming.get(next.id)[0].from,low.id)
    const e=new Engine(48000),out=block(),events=[]
    e.update(p)
    const synth=e.tracks.get(t.id).units.get(t.id),onEvent=synth.onEvent.bind(synth)
    synth.onEvent=event=>{
      onEvent(event)
      if(event.type==='noteTransition') {
        const voice=synth.voices.find(v=>v.id===event.id)
        events.push({note:event.note,from:event.fromId,id:event.id,phase:[...voice.phase],amp:voice.env.value,t:voice.t})
      }
    }
    while(e.frame<15100)e.render(out,true)
    assert.equal(events.length,2,type)
    assert.equal(events[0].from,events[1].from,type)
    assert.deepEqual(events[0].phase,events[1].phase,type)
    assert.equal(events[0].amp,events[1].amp,type)
    assert.equal(events[0].t,events[1].t,type)
    const lowVoice=synth.voices.find(v=>v.target===55),highVoice=synth.voices.find(v=>v.target===72)
    assert.ok(lowVoice.note<59&&highVoice.note>60,type)
    assert.notEqual(lowVoice.phase,highVoice.phase,type)
    while(e.frame<30500)e.render(out,true)
    assert.equal(events.at(-1).from,events.find(event=>event.note===55).id,type)
    assert.equal(events.at(-1).note,52,type)
  }
})

test('Two held voices converge independently and arrive at the written note together',()=>{
  for(const type of ['atlas-s2','nexus-f4','morphogen-bz']) {
    const {p,t}=song(type)
    p.length=16
    const low=newNote(0,48,1),high=newNote(0,72,3),target={...newNote(6,60,2),curve:0}
    setGlideLink(low,target)
    setGlideLink(high,target)
    t.patterns[0]=[low,high,target]
    const e=new Engine(48000),out=block(),transitions=[],attacks=[]
    e.update(p)
    const synth=e.tracks.get(t.id).units.get(t.id),onEvent=synth.onEvent.bind(synth)
    synth.onEvent=event=>{
      if(event.type==='noteOn')attacks.push(event.note)
      if(event.type!=='noteTransition'){onEvent(event);return}
      const voice=synth.voices.find(v=>v.id===event.fromId)
      const phase=voice.phase.slice(),age=voice.t,level=voice.env.value
      onEvent(event)
      assert.equal(voice.id,event.id,type)
      assert.deepEqual(voice.phase,phase,type)
      assert.equal(voice.t,age,type)
      assert.equal(voice.env.value,level,type)
      transitions.push([event.fromId,event.id,e.frame+event.offset,event.glideStart,event.glideSteps])
    }
    while(e.frame<24100)e.render(out,true)
    assert.deepEqual(attacks,[48,72],type)
    assert.deepEqual(transitions,[[1,3,6000,48,5],[2,4,18000,72,3]],type)
    const lowVoice=synth.voices.find(v=>v.id===3),highVoice=synth.voices.find(v=>v.id===4)
    assert.ok(lowVoice.note>48&&lowVoice.note<60,type)
    assert.ok(highVoice.note<72&&highVoice.note>60,type)
    while(e.frame<36128)e.render(out,true)
    assert.deepEqual([lowVoice.note,highVoice.note],[60,60],type)
    while(e.frame<48128)e.render(out,true)
    assert.equal(e.tracks.get(t.id).pending.length,0,type)

    e.seek(4)
    e.render(out,true)
    const chased=synth.voices.filter(v=>v.active).map(v=>v.note).sort((a,b)=>a-b)
    assert.equal(chased.length,2,type)
    assert.ok(chased[0]>55&&chased[0]<56,type)
    assert.ok(chased[1]>67&&chased[1]<68.01,type)
  }
})

test('Removing or copying a convergence retains the other glide links',()=>{
  const low=newNote(0,48),high=newNote(0,60),target=newNote(6,60)
  setGlideLink(low,target)
  setGlideLink(high,target)
  setGlideLink(low,target)
  assert.deepEqual(glideSources(target),[low.id,high.id])
  const [copyLow,copyTarget]=pasteNotes([],captureNotes([low,target]),1,16)
  assert.deepEqual(glideSources(copyTarget),[copyLow.id])
  removeGlideLink(target,high.id)
  assert.deepEqual(glideSources(target),[low.id])
  assert.equal(target.slide,true)
  removeGlideLink(target,low.id)
  assert.deepEqual(glideSources(target),[])
  assert.equal(target.slide,false)
})

test('Pitch motion reaches the grains that were already sounding in Morphogen',()=>{
  const synth=createModule('morphogen-bz',{params:{chaos:0,granular:1,spectral:0,fm:0,grainSize:.25}})
  const out=block()
  synth.process([],out,[{type:'noteOn',offset:0,id:'pad',note:60}])
  const grain=synth.voices[0].grains[0],initial=grain.pos,age=grain.age
  const n=synth.grainSource.length
  synth.process([],out,[])
  const base=(grain.pos-initial+n)%n, prior=grain.pos
  synth.process([],out,[{type:'glide',offset:0,id:'pad',note:72,seconds:0}])
  const pitched=(grain.pos-prior+n)%n
  assert.equal(grain.age,age+256)
  assert.ok(Math.abs(pitched/base-2)<1e-8)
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
