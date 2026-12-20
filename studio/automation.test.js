import test from 'node:test'
import assert from 'node:assert/strict'
import { upgrade } from './timeline.js'
import { unlinkClip } from './clips.js'
import { demo, editing, makeModule, track, validate } from './project.js'
import { Automation, makeLane, valueAt } from './automation.js'
import { newNote, quantize } from './piano.js'
import { Engine } from './engine.js'
import { views } from './views.js'
import { bounce } from './bounce.js'

function setup() {
  const t=track('atlas-s2',3)
  t.clips=[1,0,-1]
  t.patterns[1].push(newNote(0,60,2))
  t.fx.push(makeModule('ferrum'))
  const p={...demo(),tracks:[t],length:2,swing:0,bpm:120,lanes:[]}
  const lane=(target,scope,first,last,curve='linear')=>{
    const l=makeLane(p,target,scope)
    Object.assign(l.points[0],{value:first,curve})
    l.points[1].value=last
    p.lanes.push(l)
    return l
  }
  return {p,t,lane}
}

test('Arranger embeds only the clicked track and edits its clip without changing song playback',()=>{
  const {p,t}=setup()
  p.song=true
  p.tracks.push(track('orbital-k01',3))
  upgrade(p)
  const ui={view:'arranger',row:0,at:0,clip:t.clips[0].id,selected:new Set(),grid:4,editor:'clip',lane:'velocity',scale:'all',octaves:{},step:0}
  const score=editing(p,ui)
  assert.equal(score.pattern,1)
  assert.equal(p.pattern,0)
  score.tracks[0].patterns[score.pattern][0].note=62
  assert.equal(t.patterns[1][0].note,62)
  assert.match(views.arranger(p,ui),/timeline[\s\S]*Piano roll[\s\S]*D4/)
  ui.row=1;ui.clip=p.tracks[1].clips[0].id
  const html=views.arranger(p,ui)
  assert.match(html,/timeline[\s\S]*Drum sequencer/)
  assert.equal((html.match(/data-step=/g)||[]).length,2)
  assert.doesNotMatch(html,/class="score"/)
  ui.editor=null
  assert.doesNotMatch(views.arranger(p,ui),/class="dock"/)
})

test('Unlink copies notes and track curves once and never overwrites a nonempty bank',()=>{
  const {p,t,lane}=setup()
  p.song=true
  t.clips=[1,1,1]
  t.patterns[0].push(newNote(0,49))
  lane(t.id+'/cutoff',1,200,1200)
  lane('master/gain',1,-3,0)
  upgrade(p)
  unlinkClip(p,t,t.clips[1])
  assert.deepEqual(t.clips.map(c=>c.pattern),[1,4,1])
  assert.equal(p.pattern,0)
  assert.notEqual(t.patterns[1][0].id,t.patterns[4][0].id)
  assert.equal(p.lanes.length,3)
  assert.equal(p.lanes[2].scope,4)
  p.lanes[2].points[0].value=300
  assert.equal(p.lanes[0].points[0].value,200)
  t.patterns[3].push(newNote(0,62))
  unlinkClip(p,t,t.clips[0])
  assert.equal(t.clips[0].pattern,5)
  assert.equal(t.patterns[3][0].note,62)
  validate(p)
})

test('All four curves share exact endpoints and legal ranges',()=>{
  const {t,lane}=setup()
  const l=lane(t.id+'/cutoff',0,200,1200)
  for(const curve of ['linear','exponential','bezier','step']){
    l.points[0].curve=curve
    assert.equal(valueAt(l,0),200)
    assert.equal(valueAt(l,2),1200)
    assert.equal(valueAt(l,3),1200)
    const quarter=valueAt(l,.5)
    if(curve==='linear')assert.equal(quarter,450)
    else if(curve==='step')assert.equal(quarter,200)
    else assert.ok(quarter>200 && quarter<450)
  }
})

test('Song lane overrides clips, mute restores clip curves, and empty slots return to the preset',()=>{
  const {p,t,lane}=setup()
  p.song=true
  lane(t.id+'/cutoff',1,200,1200)
  lane(t.id+'/cutoff',0,300,1300)
  const song=lane(t.id+'/cutoff','song',400,1000)
  const render=()=>{
    const a=new Automation(validate(p))
    a.fill(0,20)
    return a.buses.get(t.id).cutoff
  }
  let values=render()
  assert.equal(values[40],600)
  assert.equal(values[120],400)
  song.enabled=false
  values=render()
  assert.equal(values[20],700)
  assert.equal(values[40],300)
  assert.equal(values[80],t.params.cutoff)
  assert.equal(values[120],200)
})

test('Instrument, FX, channel and master automation reach live audio and offline PCM without modifying base settings',()=>{
  const {p,t,lane}=setup()
  p.pattern=1
  const dry=bounce(p,24000)
  lane(t.id+'/cutoff',1,70,100)
  lane(t.fx[0].id+'/drive',1,12,16)
  lane('mix:'+t.id+'/pan',1,-1,-1)
  lane('master/gain',1,-18,-12)
  const restored=validate(JSON.parse(JSON.stringify(p)))
  const e=new Engine(24000)
  e.update(restored)
  const out=[new Float32Array(128),new Float32Array(128)]
  const pcm=new Int16Array(bounce(restored,24000),44)
  assert.notDeepEqual(pcm,new Int16Array(dry,44))
  let left=0,right=0
  for(let n=0;n<6400;n+=128){
    e.render(out,true)
    for(let i=0;i<128;i++) {
      const j=n+i-e.limiter.latencyFrames
      if(j>=0 && j<pcm.length/2) {
        assert.equal(Math.round(out[0][i]*32767)||0,pcm[2*j])
        assert.equal(Math.round(out[1][i]*32767)||0,pcm[2*j+1])
      }
      if(j>2400){left+=Math.abs(out[0][i]);right+=Math.abs(out[1][i])}
    }
  }
  assert.ok(left>1 && right<left*.01)
  assert.deepEqual(restored,p)
  const unit=e.tracks.get(t.id).units.get(t.id)
  assert.equal(unit.target.cutoff,t.params.cutoff)
  assert.ok(unit.p.cutoff<=100)
  e.render(out,false)
  assert.ok(unit.p.cutoff>100)
})

test('Stepped switches affect a trigger at sample zero and invalid curves are rejected',()=>{
  const {p,lane}=setup()
  const t=track('helio-h8',1)
  p.tracks=[t]
  t.patterns[0][0].on=true
  const l=lane(t.id+'/open',0,1,0,'step')
  const e=new Engine(48000)
  e.update(validate(p))
  e.render([new Float32Array(128),new Float32Array(128)],true)
  assert.equal(e.tracks.get(t.id).units.get(t.id).voices[0].data[0],1)
  for(const changes of [{value:2},{curve:'linear'},{at:2},{at:-1},{tension:NaN}]) {
    const bad=structuredClone(p)
    Object.assign(bad.lanes[0].points[0],changes)
    assert.throws(()=>validate(bad))
  }
  l.target='missing/mix'
  assert.throws(()=>validate(p))
})

test('Free timing follows swing, quantize keeps the project tempo, per-note pitch and expression render',()=>{
  const {p,t}=setup()
  p.pattern=1;p.swing=20
  const n=t.patterns[1][0]
  Object.assign(n,{start:.5,duration:.5})
  const e=new Engine(48000)
  e.update(validate(p))
  const events=[]
  const unit=e.tracks.get(t.id).units.get(t.id)
  unit.onEvent=ev=>events.push(e.frame+ev.offset)
  while(e.frame<7500)e.render([new Float32Array(128),new Float32Array(128)],true)
  assert.deepEqual(events,[3600,7200])
  const base=bounce(p,24000)
  n.expression=0
  assert.notDeepEqual(bounce(p,24000),base)
  n.expression=1;n.bend=5.5;n.curve=.75
  assert.notDeepEqual(bounce(p,24000),base)
  assert.ok(quantize(p,{row:0,snap:16}))
  assert.equal(n.start,1)
  assert.equal(p.division,16)
})
