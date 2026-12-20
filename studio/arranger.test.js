import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { demo, selectPattern, track, validate } from './project.js'
import { compileSong, localStep, songTime, upgrade } from './timeline.js'
import { copySelection, pasteClips, duplicateClips, extend, insertClip, moveClips, splitClip, trim } from './clips.js'
import { Automation, makeLane } from './automation.js'
import { Engine } from './engine.js'
import { newNote } from './piano.js'
import { bounce } from './bounce.js'
import { mergeMidiClips } from './merge-midi.js'

function setup(...types) {
  const p={...demo(),tracks:types.map(type=>track(type,1)),song:true,bpm:120,swing:0}
  for(const t of p.tracks)t.clips=[-1]
  return upgrade(p)
}

test('Version 1 keeps rests, linked sources, timing and PCM when upgraded',()=>{
  const legacy=demo()
  legacy.song=true
  legacy.tracks.length=2
  legacy.length=5
  const p=upgrade(structuredClone(legacy))
  assert.equal(p.arrangement.length,20)
  assert.deepEqual(p.tracks[0].clips.map(c=>[c.start,c.pattern]),[[0,0],[5,0],[15,1]])
  assert.deepEqual(bounce(validate(p),24000),bounce(legacy,24000))
  assert.deepEqual(upgrade(p),p)
  const example=JSON.parse(readFileSync(new URL('../examples/Morphogen-BZ.json',import.meta.url)))
  validate(upgrade(validate(example)))
})

test('Independent patterns beyond 04, sorted clips and sparse banks survive reopening',()=>{
  const p=setup('orbital-k01','atlas-s2'),[t,u]=p.tracks
  for(let i=0;i<80;i++) {
    const c=insertClip(p,t,i*16,16)
    t.patterns[c.pattern][i%16].on=true
  }
  selectPattern(p,83)
  assert.ok(t.patterns[83][15].on)
  assert.equal(u.patterns[82],null)
  assert.deepEqual(u.patterns[83],[])
  assert.equal(p.arrangement.length,1280)
  assert.deepEqual(validate(JSON.parse(JSON.stringify(p))),p)
  const before=structuredClone(p)
  assert.throws(()=>insertClip(p,t,5,16))
  assert.deepEqual(p,before)
})

test('Grouped copies preserve timing and fork notes and only the relevant track automation',()=>{
  const p=setup('atlas-s2','helio-h8'),[t,u]=p.tracks
  const c=insertClip(p,t,2,6),d=insertClip(p,u,4,8)
  t.patterns[c.pattern].push(newNote(0,51))
  p.lanes=[makeLane(p,t.id+'/cutoff',c.pattern),makeLane(p,'master/gain','song')]
  const [copy,drum]=duplicateClips(p,[{row:0,c},{row:1,c:d}])
  assert.deepEqual([copy.start,drum.start],[12,14])
  assert.notEqual(t.patterns[copy.pattern][0].id,t.patterns[c.pattern][0].id)
  assert.equal(p.lanes.length,3)
  assert.equal(p.lanes[2].scope,copy.pattern)
  p.lanes[2].points[0].value=300
  assert.notEqual(p.lanes[0].points[0].value,300)
  t.patterns[copy.pattern][0].note=62
  assert.equal(t.patterns[c.pattern][0].note,51)
  validate(p)
  const before=structuredClone(p)
  assert.throws(()=>moveClips(p,[{row:0,c}],10))
  assert.throws(()=>moveClips(p,[{row:0,c}],20,1))
  assert.deepEqual(p,before)
})

test('The clipboard snapshots notes and curves and supports repeated pastes',()=>{
  const p=setup('atlas-s2','atlas-s2'),[t,u]=p.tracks
  const c=insertClip(p,t,0,8)
  t.patterns[c.pattern].push(newNote(0,51))
  p.lanes=[makeLane(p,t.id+'/cutoff',c.pattern)]
  const clipboard=copySelection(p,[{row:0,c}])
  t.patterns[c.pattern][0].note=62
  t.clips=[]
  p.lanes=[]
  const [copy]=pasteClips(p,clipboard,1,6)
  pasteClips(p,clipboard,1,14)
  assert.equal(u.patterns[copy.pattern][0].note,51)
  assert.equal(p.lanes.length,2)
  assert.equal(p.lanes[1].target,u.id+'/cutoff')
  validate(p)
})

test('Cross-track drag remaps instrument automation and leaves the original source intact',()=>{
  const p=setup('atlas-s2','atlas-s2'),[t,u]=p.tracks
  const c=insertClip(p,t,0,16)
  t.patterns[c.pattern].push(newNote(0,51))
  p.lanes=[makeLane(p,t.id+'/cutoff',c.pattern)]
  const [moved]=moveClips(p,[{row:0,c}],6,1)
  assert.equal(t.clips.length,0)
  assert.equal(u.clips[0].id,c.id)
  assert.equal(u.patterns[moved.pattern][0].note,51)
  assert.equal(p.lanes[1].target,u.id+'/cutoff')
  assert.equal(t.patterns[c.pattern].length,1)
  validate(p)
})

test('Trim, repeat, split and loop share local time with sample automation',()=>{
  const p=setup('atlas-s2'),t=p.tracks[0]
  const c=insertClip(p,t,0,8)
  Object.assign(c,trim(c,3,22))
  extend(p,22)
  const right=splitClip(p,t,c,13)
  assert.deepEqual([c.offset,right.offset],[3,5])
  const lane=makeLane(p,'mix:'+t.id+'/gain',right.pattern)
  assert.equal(lane.points.at(-1).at,right.period)
  Object.assign(lane.points[0],{value:-16})
  Object.assign(lane.points[1],{value:0})
  p.lanes=[lane]
  p.arrangement.loop={enabled:true,start:13,end:17}
  const map=compileSong(validate(p))[0],automation=new Automation(p)
  automation.fill(13*16,16)
  for(let i=0;i<128;i++) {
    const pos=songTime(p,13+i/16)
    assert.equal(pos,13+(i%64)/16)
    assert.equal(automation.buses.get('mix:'+t.id).gain[i],-16+16*localStep(map[Math.floor(pos)],pos)/right.period)
  }
  const wav=bounce(p,24000)
  p.arrangement.loop.enabled=false
  assert.deepEqual(bounce(p,24000),wav)
})

test('Seek resumes held notes, clips apply pitch and velocity, then release on time',()=>{
  const p=setup('atlas-s2'),t=p.tracks[0]
  const c=insertClip(p,t,2,8)
  Object.assign(c,{transpose:12,velocity:50})
  t.patterns[c.pattern].push(newNote(1,48,5),newNote(7,50,5))
  const engine=new Engine(24000)
  engine.update(validate(p))
  engine.seek(5)
  const out=[new Float32Array(128),new Float32Array(128)],events=[]
  engine.tracks.get(t.id).units.get(t.id).onEvent=e=>events.push({...e,sample:engine.frame+e.offset})
  while(engine.position<11)engine.render(out,true)
  assert.deepEqual(events.map(e=>[e.type,e.sample/engine.duration]),[
    ['noteOn',5],['noteOff',8],['noteOn',9],['noteOff',10]])
  assert.equal(events[0].note,60)
  assert.equal(events[0].velocity,48/127)
})

test('Invalid timeline and clip references cannot reach the engine',()=>{
  const p=setup('orbital-k01'),t=p.tracks[0]
  insertClip(p,t,0,8)
  insertClip(p,t,8,8)
  for(const changes of [{start:1},{offset:8},{period:0},{pattern:8},{length:9},{velocity:-1},{id:t.id}]) {
    const bad=structuredClone(p)
    Object.assign(bad.tracks[0].clips[1],changes)
    assert.throws(()=>validate(bad))
  }
  p.arrangement.loop.end=0
  assert.throws(()=>validate(p))
})

test('A 64-bar MIDI source plays beyond step 32 and survives copy and reopening',()=>{
  const p=setup('atlas-s2'),t=p.tracks[0]
  p.division=32
  const length=64*p.division
  const clip=insertClip(p,t,0,length)
  const bass=newNote(0,60,8),last=newNote(length-4,72,4)
  t.patterns[clip.pattern].push(bass,last)
  assert.equal(clip.period,length)
  assert.equal(t.midiPeriods[clip.pattern],length)
  const [copy]=duplicateClips(p,[{row:0,c:clip}])
  assert.equal(copy.period,length)
  assert.equal(t.midiPeriods[copy.pattern],length)
  const loaded=validate(JSON.parse(JSON.stringify(p))),e=new Engine(48000)
  e.update(loaded)
  e.seek(length-4)
  e.render([new Float32Array(128),new Float32Array(128)],true)
  const voice=e.tracks.get(t.id).units.get(t.id).voices.find(v=>v.active)
  assert.equal(voice.note,72)
})

test('Merging MIDI renders trims, repeated notes, links and automation into a continuous pattern',()=>{
  const p=setup('atlas-s2'),t=p.tracks[0]
  p.swing=19
  const first=insertClip(p,t,0,10)
  Object.assign(first,{period:6,offset:1,transpose:-12,velocity:50})
  const second=insertClip(p,t,12,8)
  Object.assign(second,{period:4,transpose:12,velocity:150})
  const unaffected=insertClip(p,t,24,6,first.pattern)
  const source={...newNote(0,60,2),bend:2}
  const target={...newNote(4,64,1),slide:true,glideFrom:source.id,glide:1.75,curve:.8}
  t.patterns[first.pattern].push(source,target)
  t.patterns[second.pattern].push(newNote(1,60,2))
  const key='mix:'+t.id+'/gain'
  const lane=makeLane(p,key,first.pattern,6)
  lane.points=[{at:0,value:-18,curve:'bezier',tension:.9},{at:2,value:2,curve:'exponential',tension:.7},
    {at:6,value:-6,curve:'linear',tension:0}]
  p.lanes=[lane]
  const before=structuredClone(p)
  const capture=project=>{
    const e=new Engine(24000),events=[]
    const out=[new Float32Array(128),new Float32Array(128)]
    e.update(project)
    const voice=e.tracks.get(t.id).units.get(t.id),onEvent=voice.onEvent.bind(voice)
    voice.onEvent=event=>{
      events.push([event.type,e.frame+event.offset,event.note,event.glideStart,event.bend,
        event.velocity,event.duration,event.elapsedSteps])
      onEvent(event)
    }
    while(e.position<22)e.render(out,true)
    return events
  }
  const merged=mergeMidiClips(p,[{row:0,c:second},{row:0,c:first}],'Merged section')
  assert.deepEqual(t.clips,[merged,unaffected])
  assert.deepEqual([merged.start,merged.length,merged.period,merged.offset],[0,20,20,0])
  assert.deepEqual(t.patterns[first.pattern],[source,target])
  const notes=t.patterns[merged.pattern]
  assert.deepEqual(notes.map(n=>[n.start,n.note]),[[0,48],[3,52],[5,48],[9,52],[13,72],[17,72]])
  assert.equal(notes[1].glideFrom,notes[0].id)
  assert.equal(notes[3].glideFrom,notes[2].id)
  assert.equal(notes[0].preRoll,1)
  assert.equal(notes.at(-1).velocityScale,127/96)
  const result=validate(JSON.parse(JSON.stringify(p)))
  assert.deepEqual(capture(result),capture(before))
  const oldAutomation=new Automation(before),newAutomation=new Automation(result)
  for(let step=0;step<22;step++) {
    oldAutomation.fill(step*16,16);newAutomation.fill(step*16,16)
    for(let i=0;i<128;i++)assert.ok(Math.abs(oldAutomation.buses.get('mix:'+t.id).gain[i]-
      newAutomation.buses.get('mix:'+t.id).gain[i])<1e-10)
  }
})

test('Merging around an unselected clip leaves every source unchanged',()=>{
  const p=setup('atlas-s2'),t=p.tracks[0]
  const a=insertClip(p,t,0,4)
  insertClip(p,t,4,4)
  const c=insertClip(p,t,8,4)
  const before=structuredClone(p)
  assert.throws(()=>mergeMidiClips(p,[{row:0,c:a},{row:0,c:c}]),/Select all the clips/)
  assert.deepEqual(p,before)
})
