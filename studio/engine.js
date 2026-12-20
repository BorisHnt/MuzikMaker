import { isSynth } from './project.js'
import { createModule } from '../dsp/src/index.js'
import { db, smoothCoef } from '../dsp/src/core.js'

const stereo = () => [new Float32Array(128), new Float32Array(128)]
const order = (a,b) => a.offset-b.offset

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
    this.project = p
    const frames = this.rate*240/p.bpm/p.division
    if (this.duration !== frames) this.frame = this.frame/(this.duration || frames)*frames
    this.duration = frames
    this.steps = p.length * (p.song ? p.tracks[0].clips.length : 1)
    const solo = p.tracks.some(t=>t.solo)
    const previous = this.tracks
    this.tracks = new Map()
    for(const t of p.tracks) {
      const oldRow=previous.get(t.id)
      const row = oldRow?.track.type===t.type ? oldRow : {
        pending:[],
        raw:stereo(), buffer:stereo(), events:[], peak:0, units:new Map()
      }
      const units = new Map()
      for(const u of [t,...t.fx]) {
        const old = row.units.get(u.id)
        const dsp = old?.id===u.type ? old : createModule(u.type,{sampleRate:this.rate,params:u.params})
        dsp.preset(u.params)
        if(u.type==='morphogen-bz') {
          if(u.preview)dsp.setGenomes(u.child,u.child)
          else dsp.setGenomes(...u.genomes)
        }
        if(u.type==='relay-dl4') dsp.setParam('bpm',p.bpm)
        units.set(u.id,dsp)
      }
      row.units = units
      row.track = t
      if(isSynth(t)) {
        row.score=t.patterns.map(notes=>{
          const steps=Array.from({length:32},()=>[])
          for(const note of notes) steps[note.start].push(note)
          return steps
        })
        // Release deleted notes, even when a pattern is cleared mid-playback.
        for(const held of row.pending) {
          if(!row.score[held.pattern]?.[held.start].some(n=>n.id===held.source) || (!p.song && held.pattern!==p.pattern))
            held.end=0
        }
      }
      const gain = t.mute || (solo && !t.solo) ? 0 : db(t.gain)
      row.left = gain*Math.min(1,1-t.pan)
      row.right = gain*Math.min(1,1+t.pan)
      row.l ??= row.left
      row.r ??= row.right
      this.tracks.set(t.id,row)
    }
    this.master = db(p.master)
    this.volume ??= this.master
  }

  reset() {
    this.frame = this.peak = 0
    this.limiter.reset()
    for(const row of this.tracks.values()) {
      row.pending.length = row.events.length = row.peak = 0
      for(const dsp of row.units.values()) dsp.reset()
    }
  }

  tap(id) {
    this.tracks.get(id)?.events.push({type:'trigger',offset:0,velocity:.9})
  }

  live(track,event) {
    const row=this.tracks.get(track)
    if(row?.score)row.events.push({...event,offset:0})
  }

  scheduleNotes(row,index,pattern,n) {
    const p=this.project
    const swing=step=>step%p.length%2?p.swing/100:0
    const offset=Math.round((index+swing(index))*this.duration-this.frame)
    if(offset<0 || offset>=128)return
    for(const s of row.score[pattern][n]) {
      const id=++this.noteId
      const end=index+Math.min(s.duration,p.length)
      const note=s.note+s.detune
      const previous=s.slide && row.pending.find(h=>Math.abs(h.end-index-swing(index))<1e-6)
      const glide=previous && !('legato' in row.track.params)
      row.events.push({type:'noteOn',offset,id,note:glide?previous.note:note,
        velocity:Math.min(1,s.velocity/127*(s.accent?1.18:1)),accent:s.accent,slide:s.slide||undefined})
      if(glide)row.events.push({type:'glide',id,note,offset,seconds:.055})
      row.pending.push({id,end:end+swing(end),pattern,start:n,source:s.id,note})
    }
  }

  schedule(row,index) {
    if(index<0) return
    const p = this.project
    const n = index%p.length
    const t = row.track
    const pattern = p.song ? t.clips[Math.floor(index%this.steps/p.length)] : p.pattern
    if(pattern<0)return
    if(row.score)return this.scheduleNotes(row,index,pattern,n)
    const s = t.patterns[pattern]?.[n]
    if(!s?.on) return
    // Each repetition of a step shares one reproducible probability draw.
    if(s.probability<100) {
      const draw = Math.sin((index+1)*128.31 + t.id.charCodeAt(0))*43758.5453
      if((draw-Math.floor(draw))*100>=s.probability) return
    }
    const swing = n%2 ? p.swing/100 : 0
    const start = (index+swing)*this.duration + s.timing*this.rate/1000
    for(let i=0;i<s.ratchet;i++){
      const frame = Math.max(0,start + i*this.duration*(1-swing)/s.ratchet)
      const offset = Math.round(frame-this.frame)
      if(offset>=0 && offset<128) row.events.push({
        type:'trigger', offset,
        velocity:Math.min(1,s.velocity/127*(s.accent?1.18:1)), accent:s.accent
      })
    }
  }

  render(out, playing) {
    const [left,right] = out
    left.fill(0); right.fill(0)
    const margin = .03*this.rate
    const first = Math.floor((this.frame-margin-1)/this.duration)
    const last = Math.floor((this.frame+128+margin)/this.duration)
    // Render sources first. Sidechains always read the dry instrument bus.
    for(const row of this.tracks.values()) {
      if(playing) {
        // Include shuffled ratchets from earlier steps and advanced hits across a loop.
        for(let i=first;i<=last;i++) this.schedule(row,i)
      }
      // At a shared boundary, start the next note before releasing the old ID.
      // Mono engines can then glide without retriggering their envelopes.
      for(let j=row.pending.length-1;j>=0;j--) {
        const h=row.pending[j]
        const offset=playing?Math.max(0,Math.round(h.end*this.duration-this.frame)):0
        if(offset<128) {
          row.events.push({type:'noteOff',offset,id:h.id})
          row.pending.splice(j,1)
        }
      }
      if(row.events.length>1) row.events.sort(order)
      row.units.get(row.track.id).process([],row.raw,row.events)
      row.events.length = 0
    }
    for(const row of this.tracks.values()) {
      let input = row.raw
      for(const fx of row.track.fx) {
        const unit=row.units.get(fx.id)
        if(fx.type==='vector-ld1') {
          let peak=unit.inputPeak||0
          for(let i=0;i<128;i++) peak=Math.max(peak,Math.abs(input[0][i]),Math.abs(input[1][i]))
          unit.inputPeak=peak
        }
        unit.process([input,this.tracks.get(fx.source)?.raw],row.buffer)
        unit.displayPeak=Math.max(unit.displayPeak||0,unit.peak)
        input = row.buffer
      }
      for(let i=0;i<128;i++) {
        row.l = row.left + (row.l-row.left)*this.smooth
        row.r = row.right + (row.r-row.right)*this.smooth
        const l = input[0][i]*row.l, r = input[1][i]*row.r
        row.peak = Math.max(row.peak,Math.abs(l),Math.abs(r))
        left[i]+=l; right[i]+=r
      }
    }
    for(let i=0;i<128;i++) {
      this.volume = this.master + (this.volume-this.master)*this.smooth
      left[i]*=this.volume; right[i]*=this.volume
      this.peak = Math.max(this.peak,Math.abs(left[i]),Math.abs(right[i]))
    }
    this.limiter.process([out],out)
    if(playing) this.frame+=128
  }
}
