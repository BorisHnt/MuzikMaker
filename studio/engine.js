import { compileSong, endOf, localStep, midiPeriod, patternSpan, songLength, songTime, swingStep } from './timeline.js'
import { Automation } from './automation.js'
import { isSynth } from './project.js'
import { createModule } from '../dsp/src/index.js'
import { db, smoothCoef } from '../dsp/src/core.js'
import { curvedProgress, defaultChordGlide, glideEnd, glideEntries, glidePlan, glideRoutes, glideSources, isPolyphonic, matchVoiceGroups, touches } from './voice-leading.js'

const stereo = () => [new Float32Array(128), new Float32Array(128)]
const order = (a,b) => a.offset-b.offset||(a.priority??0)-(b.priority??0)

// The transport lives on the audio thread. Position is a fractional sample count
// so tempo changes preserve musical phase and rounding never accumulates per beat.
export class Engine {
  constructor(rate) {
    this.rate = rate
    this.frame = this.noteId = 0
    this.tracks = new Map()
    this.smooth = smoothCoef(rate,.005)
    this.limiter = createModule('vector-ld1',{sampleRate:rate})
    this.peak = 0
  }

  update(p) {
    const previousTime=this.project?this.position:0
    const song=compileSong(p)
    this.project = p
    this.automation = new Automation(p,song)
    const frames = this.rate*240/p.bpm/p.division
    if (this.duration !== frames) this.frame = this.frame/(this.duration || frames)*frames
    this.duration = frames
    this.steps = p.song?songLength(p):patternSpan(p)
    if(Math.abs(this.position-previousTime)>1e-6) {
      this.frame=previousTime%this.steps*frames
      this.origin=0
    }
    const solo = p.tracks.some(t=>t.solo)
    const sidechainSources=new Set(p.tracks.flatMap(t=>t.fx.map(f=>f.source).filter(Boolean)))
    const previous = this.tracks
    this.tracks = new Map()
    for(const [r,t] of p.tracks.entries()) {
      const oldRow=previous.get(t.id)
      const row = oldRow?.track.type===t.type ? oldRow : {
        pending:[],
        raw:stereo(), buffer:stereo(), events:[], peak:0, units:new Map()
      }
      const units = new Map()
      for(const u of [t,...t.fx]) {
        const old = oldRow?.units.get(u.id)
        const dsp = old?.id===u.type ? old : createModule(u.type,{sampleRate:this.rate,params:u.params})
        dsp.preset(u.params)
        if(u.type==='morphogen-bz') {
          dsp.setMode(u.mode??'anomaly')
          if(u.preview)dsp.setGenomes(u.child,u.child)
          else dsp.setGenomes(...u.genomes)
        }
        if(['pulse-b1','atlas-s2','nexus-f4','abyss-b16'].includes(u.type))dsp.bpm=p.bpm
        if(u.type==='relay-dl4')dsp.setHostBpm(p.bpm)
        units.set(u.id,dsp)
      }
      row.units = units
      row.quietFrames=0
      row.sleeping=false
      // Sidechain-connected and automated tracks are never suspended.
      row.canSleep=!sidechainSources.has(t.id) &&
        !t.fx.some(f=>f.source||f.params?.freeze) &&
        !this.automation.buses.has(t.id)&&!this.automation.buses.has('mix:'+t.id)&&
        !t.fx.some(f=>this.automation.buses.has(f.id))
      row.sleepAfter=this.rate/2+t.fx.reduce((n,f)=>n+Math.max(0,units.get(f.id).tailFrames||0),0)
      row.track = t
      row.period=midiPeriod(p,t)
      row.timeline=song?.[r]
      if(isSynth(t)) {
        row.polyphonic=isPolyphonic(t)
        row.seekPlan=null
        row.glideLinks=row.polyphonic?t.patterns.map(notes=>notes?.some(n=>n.slide&&glideSources(n).length)?glideRoutes(notes):null):null
        row.noteEntries=t.patterns.map((notes,pattern)=>notes&&glideEntries(notes,row.glideLinks?.[pattern]))
        row.score=row.noteEntries.map(entries=>{
          if(!entries)return null
          const steps=new Map()
          for(const entry of entries) {
            const step=Math.floor(entry.onset)
            if(!steps.has(step))steps.set(step,[])
            steps.get(step).push(entry)
          }
          return steps
        })
        // Release deleted notes, even when a pattern is cleared mid-playback.
        for(const held of row.pending) {
          const active=row.timeline?.[Math.floor(this.position)]
          if(!row.score[held.pattern]?.get(held.start)?.some(entry=>entry.id===held.entry) ||
            held.pattern!==(p.song?active?.pattern:p.pattern) || held.clip!==active?.id)
            held.end=0
        }
      }
      row.silent=t.mute || (solo && !t.solo)
      row.mixId='mix:'+t.id
      const gain = row.silent ? 0 : db(t.gain)
      row.left = gain*Math.min(1,1-t.pan)
      row.right = gain*Math.min(1,1+t.pan)
      row.l ??= row.left
      row.r ??= row.right
      this.tracks.set(t.id,row)
    }
    this.master = db(p.master)
    this.volume ??= this.master
  }

  get position() {
    const step=this.frame/this.duration
    return this.project.song?songTime(this.project,step):step%this.steps
  }

  seek(step) {
    this.reset()
    this.frame=step*this.duration
    this.origin=step
    this.seeking=true
  }

  reset() {
    this.origin=0
    this.seeking=false
    this.frame = this.peak = 0
    this.limiter.reset()
    for(const row of this.tracks.values()) {
      row.pending.length = row.events.length = row.peak = 0
      row.seekPlan=null
      row.quietFrames=0;row.sleeping=false
      for(const dsp of row.units.values()) dsp.reset()
    }
  }

  tap(id,velocity=.9) {
    this.tracks.get(id)?.events.push({type:'trigger',offset:0,velocity})
  }

  live(track,event) {
    const row=this.tracks.get(track)
    if(row?.score)row.events.push({...event,offset:0})
  }

  scheduleNotes(row,index,pattern,n,clip,remaining,chase=false,seeking=false) {
    const p=this.project
    const warp=step=>swingStep(p,step)
    // When entering a trimmed phrase, sound notes already held at its new start.
    const entries=chase?row.noteEntries[pattern]:row.score[pattern]?.get(n)
    if(!entries?.length)return
    const period=clip?.period??row.period
    const routes=row.glideLinks?.[pattern]
    const pitch=s=>Math.max(0,Math.min(127,s.note+s.detune+(clip?.transpose??0)))
    let group
    for(const entry of entries) {
      const {note:s,onset,from}=entry
      if(onset!==s.start&&(s.start>=period||s.start-n>=remaining))continue
      const finish=glideEnd(s,period,routes,n+remaining)
      if(chase&&(onset>=n||finish<=n))continue
      const start=chase?index:index-n+onset
      const at=warp(start)
      const offset=Math.round(at*this.duration-this.frame)
      if(offset<0 || offset>=128)continue
      const end=warp(Math.min(index-n+finish,index+remaining))
      const elapsed=chase||s.preRoll?at-warp(index-n+onset-(s.preRoll??0)):0
      const arrival=warp(index-n+s.start)
      const lead=arrival-warp(index-n+onset)
      const glide=from?lead:s.glide??defaultChordGlide
      let planned
      if((seeking||chase)&&row.polyphonic&&s.slide) {
        if(row.seekPlan?.index!==index)row.seekPlan={index,states:glidePlan(row.track.patterns[pattern],period,{
          pitch,time:step=>warp(index-n+step),
          wrap:!!clip&&songTime(p,index)-clip.start>n
        }).states}
        planned=row.seekPlan.states.get(entry.id)
      }
      if(group&&group.at!==at) {
        this.scheduleChord(row,group,pattern,clip,chase)
        group=null
      }
      group??={at,offset,notes:[]}
      group.notes.push({entry,end,note:pitch(s),elapsed,planned,glide,lead,arrival})
    }
    if(group)this.scheduleChord(row,group,pattern,clip,chase)
  }

  scheduleChord(row,{at,offset,notes},pattern,clip,chase) {
    let links
    if(row.polyphonic&&!chase&&notes.some(({entry})=>entry.note.slide)) {
      const sources=row.pending.filter(h=>touches(h.end,at)).map(h=>({id:h.source,pitch:h.endPitch,voice:h.id}))
      const destinations=notes.filter(({entry})=>entry.note.slide&&!entry.fallback)
        .map(({entry,note})=>({id:entry.id,pitch:note,glideFrom:entry.from}))
      links=matchVoiceGroups(sources,destinations)
    }
    for(const {entry,end,note,elapsed,planned,glide,lead,arrival} of notes) {
      const {note:s,onset,from,fallback}=entry
      // Attack at the written start only when no glide has already sounded this note.
      if(fallback&&row.pending.some(h=>h.source===s.id&&h.clip===clip?.id&&touches(h.arrival,arrival)))continue
      const sources=links?.get(entry.id)??planned
      if(from&&!sources?.length)continue
      for(const source of sources?.length?sources:[null]) {
        const id=++this.noteId,glideStart=source?.pitch
        const transition=source?.voice!==undefined
        const duration=end-at+elapsed
        const event={
          type:transition?'noteTransition':'noteOn',offset,id,note,
          velocity:Math.min(1,(clip?.velocity??100)/100*s.velocity/127*(s.velocityScale??1)*(s.accent?1.18:1)),
          accent:s.accent,slide:s.slide||undefined,glideSteps:s.glide,
          curve:s.curve,expression:s.expression,bend:s.bend,duration,elapsedSteps:elapsed,articulationDelaySteps:lead
        }
        if(row.polyphonic) {
          event.priority=transition?1:3
          event.preferRelease=true
        }
        if(transition)event.fromId=source.voice
        if(glideStart!==undefined) {
          event.glideStart=glideStart
          event.glideSteps=glide
        }
        row.events.push(event)
        const endPitch=glideStart!==undefined&&glide>duration
          ?glideStart+(note-glideStart)*curvedProgress(duration/glide,s.curve??1)
          :note
        row.pending.push({id,end,pattern,clip:clip?.id,start:Math.floor(onset),source:s.id,
          entry:entry.id,arrival,endPitch:endPitch+(s.bend||0)})
      }
    }
  }

  schedule(row,index) {
    if(index<(this.origin||0)) return
    const p = this.project
    const t = row.track
    const step=p.song?songTime(p,index):index%this.steps
    const clip=row.timeline?.[step]
    if(p.song&&!clip)return
    const n=clip?localStep(clip,step):step%row.period
    const pattern=clip?.pattern??p.pattern
    if(row.score) {
      const loop=p.arrangement?.loop
      const remaining=clip?Math.min(endOf(clip),loop?.enabled?loop.end:this.steps)-step:
        this.steps%row.period?this.steps-step:Infinity
      const seeking=this.seeking&&index===this.origin
      if(n&&(seeking||clip&&(step===clip.start||loop?.enabled&&step===loop.start)))
        this.scheduleNotes(row,index,pattern,n,clip,remaining,true,seeking)
      return this.scheduleNotes(row,index,pattern,n,clip,remaining,false,seeking)
    }
    const s = t.patterns[pattern]?.[n]
    if(!s?.on) return
    // Each repetition of a step shares one reproducible probability draw.
    if(s.probability<100) {
      const draw = Math.sin((index+1)*128.31 + t.id.charCodeAt(0))*43758.5453
      if((draw-Math.floor(draw))*100>=s.probability) return
    }
    const swing = step%p.length%2 ? p.swing/100 : 0
    const start = (index+swing)*this.duration + s.timing*this.rate/1000
    for(let i=0;i<s.ratchet;i++){
      const frame = Math.max((this.origin||0)*this.duration,start + i*this.duration*(1-swing)/s.ratchet)
      const offset = Math.round(frame-this.frame)
      if(offset>=0 && offset<128) row.events.push({
        type:'trigger', offset,
        velocity:Math.min(1,(clip?.velocity??100)/100*s.velocity/127*(s.accent?1.18:1)), accent:s.accent
      })
    }
  }

  render(out, playing) {
    const profiler=this.profiler?.begin()?this.profiler:null
    const [left,right] = out
    left.fill(0); right.fill(0)
    const buses=playing?this.automation.buses:null
    if(playing)this.automation.fill(this.frame,this.duration)
    const margin = .03*this.rate
    const first = Math.floor((this.frame-margin-1)/this.duration)
    const last = Math.floor((this.frame+128+margin)/this.duration)
    // Render sources first. Sidechains always read the dry instrument bus.
    for(const row of this.tracks.values()) {
      if(playing) {
        // Include shuffled ratchets from earlier steps and advanced hits across a loop.
        for(let i=first;i<=last;i++) this.schedule(row,i)
      }
      // Reassign poly voices before releasing old IDs and allocate new voices last.
      // Mono note-ons keep their original ordering for last-note priority.
      for(let j=row.pending.length-1;j>=0;j--) {
        const h=row.pending[j]
        const offset=playing?Math.max(0,Math.round(h.end*this.duration-this.frame)):0
        if(offset<128) {
          row.events.push({type:'noteOff',offset,id:h.id,priority:row.polyphonic?2:0})
          row.pending.splice(j,1)
        }
      }
      if(row.events.length>1) row.events.sort(order)
      const source=row.units.get(row.track.id)
      source.stepFrames=this.duration
      if(source.id==='atlas-s2')source.sceneOverrides=playing?this.automation.atlasMasks.get(row.track.id):null
      row.sleeping=!!(this.sleepEnabled&&row.canSleep&&row.quietFrames>=row.sleepAfter&&
        !row.events.length&&!row.pending.length&&source.voices?.every(v=>!v.active))
      if(row.sleeping){row.raw[0].fill(0);row.raw[1].fill(0);source.peak=0}
      else {
        const started=profiler?.time()
        source.process([],row.raw,row.events,buses?.get(row.track.id))
        profiler?.mark(row.track.id,row.track.id,source.id,started)
      }
      row.events.length = 0
    }
    for(const row of this.tracks.values()) {
      if(row.sleeping){
        const smooth=Math.pow(this.smooth,128)
        row.l=row.left+(row.l-row.left)*smooth;row.r=row.right+(row.r-row.right)*smooth
        continue
      }
      let input = row.raw
      let quiet=row.units.get(row.track.id).peak<1e-8
      for(const fx of row.track.fx) {
        const unit=row.units.get(fx.id)
        if(fx.type==='vector-ld1') {
          let peak=unit.inputPeak||0
          for(let i=0;i<128;i++) peak=Math.max(peak,Math.abs(input[0][i]),Math.abs(input[1][i]))
          unit.inputPeak=peak
        }
        const started=profiler?.time()
        unit.process([input,this.tracks.get(fx.source)?.raw],row.buffer,[],buses?.get(fx.id))
        profiler?.mark(fx.id,row.track.id,unit.id,started)
        quiet=quiet&&unit.peak<1e-8
        unit.displayPeak=Math.max(unit.displayPeak||0,unit.peak)
        input = row.buffer
      }
      row.quietFrames=quiet?row.quietFrames+128:0
      const mix=buses?.get(row.mixId)
      for(let i=0;i<128;i++) {
        let lGain=row.left,rGain=row.right
        if(mix && !row.silent) {
          const gain=db(mix.gain?.[i]??row.track.gain)
          const pan=mix.pan?.[i]??row.track.pan
          lGain=gain*Math.min(1,1-pan)
          rGain=gain*Math.min(1,1+pan)
        }
        row.l = lGain + (row.l-lGain)*this.smooth
        row.r = rGain + (row.r-rGain)*this.smooth
        const l = input[0][i]*row.l, r = input[1][i]*row.r
        row.peak = Math.max(row.peak,Math.abs(l),Math.abs(r))
        left[i]+=l; right[i]+=r
      }
    }
    const master=buses?.get('master')?.gain
    for(let i=0;i<128;i++) {
      const target=master?db(master[i]):this.master
      this.volume = target + (this.volume-target)*this.smooth
      left[i]*=this.volume; right[i]*=this.volume
      this.peak = Math.max(this.peak,Math.abs(left[i]),Math.abs(right[i]))
    }
    const started=profiler?.time()
    this.limiter.process([out],out)
    profiler?.mark('master','master',this.limiter.id,started)
    profiler?.end()
    if(playing) this.frame+=128
  }
}
