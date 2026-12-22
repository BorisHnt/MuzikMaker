import { migrateChroma, chromaPresets } from '../dsp/src/effects/chroma-v2.js'
import { migrateRelay } from './relay.js'
import { relayDefaults } from '../dsp/src/effects/relay-parameters.js'
import { migrateNexus } from '../dsp/src/instruments/nexus-parameters.js'
import { compileNexusGraph } from '../dsp/src/instruments/nexus-graph.js'
import { migrateAtlas } from '../dsp/src/instruments/atlas-parameters.js'
import { migratePulse } from '../dsp/src/instruments/pulse-parameters.js'
import { isMorphogenMode } from '../dsp/src/instruments/morphogen-modes.js'
import { byId, MAX_MIDI_NOTES, MAX_MIDI_STEPS, MAX_PATTERNS, midiPeriod, validateClips, validateTimeline } from './timeline.js'
import { validateLanes } from './automation.js'
import { catalog, createGenome } from '../dsp/src/index.js'

export const modules = new Map(catalog.map(m => [m.id, m]))
export const MAX_TRACKS = 64
export const MAX_PROJECT_TITLE = 100
export const drums = {
  'orbital-k01': ['Kick', '#e7ac57', [0,4,8,12]],
  'nightform-sn4': ['Snare', '#e18fca', [4,12,15]],
  'helio-h8': ['Hi-hat', '#dfd28a', [0,2,4,6,8,10,12,14,15]],
  'elev-cl4': ['Clap', '#d2e968', [4,12]],
  'orbital-t02': ['Tom', '#b69edf', [10,14]],
  'aureole-c9': ['Cymbal', '#8ccfe3', [0,8]]
}

export const synths = {
  'abyss-b16':['Abyss','#ff3b48',36],
  'pulse-b1':['Bassline','#a9c89a',36],
  'elev-a3':['Acid','#ddef61',48],
  'nexus-f4':['FM','#e89645',60],
  'atlas-s2':['Poly','#df9bc9',60],
  'morphogen-bz':['Genome','#70d7cd',48]
}
export const instruments = {...drums,...synths}
export const isSynth = t => Object.hasOwn(synths,t.type)
export const uid = () => crypto.randomUUID()
export const makeModule = type => ({ id: uid(), type, params: {...modules.get(type).preset} })
export const emptyStep = () => ({on:false, velocity:96, probability:100, timing:0, ratchet:1, accent:false})
export const blankPattern=t=>isSynth(t)?[]:Array.from({length:32},emptyStep)
export function selectPattern(p,index) {
  for(const t of p.tracks) {
    while(t.patterns.length<=index)t.patterns.push(null)
    t.patterns[index]??=blankPattern(t)
  }
  p.pattern=index
}
export function track(type, bars) {
  const extra=type==='morphogen-bz'?{mode:'harmonic',genomes:[createGenome(73),createGenome(991)],parent:0,preview:false,child:null,seed:4218}:{}
  return {...makeModule(type), ...extra, name:instruments[type][0], mute:false, solo:false, gain:0, pan:0, fx:[],
    clips:Array(bars).fill(0), patterns:Array.from({length:4},() => synths[type]?[]:Array.from({length:32}, emptyStep))}
}

// An open clip can be edited while a different clip is playing in Song mode.
export function editing(p,ui) {
  const t=p.tracks[ui.row]
  const c=ui.view==='arranger' && ui.editor==='clip' && byId(t,ui.clip)
  const length=c?.period??midiPeriod(p,t)
  return c||length!==p.length?{...p,pattern:c?.pattern??p.pattern,length,
    rollOrigin:c?c.start-c.offset:0,gridLength:p.gridLength??p.length}:p
}

export function demo() {
  const tracks = Object.keys(drums).map((type, i) => {
    const t = track(type, 4)
    for (const n of drums[type][2]) {
      const velocity = [[110,104,110,104],[103,116,48],[86,63,90,64,86,62,90,62,42],[90,93],[78,70],[84,84]][i]
      const s = t.patterns[0][n]
      s.on = true
      s.velocity = velocity[drums[type][2].indexOf(n)]
      if (i===1 && n===12) Object.assign(s,{timing:4,accent:true})
    }
    t.patterns[1] = structuredClone(t.patterns[0])
    t.patterns[1][i%2 ? 14 : 11].on = true
    t.clips = [i<3 ? 0 : -1, 0, i===0 ? -1 : 0, 1]
    return t
  })
  const drive = makeModule('ferrum')
  Object.assign(drive.params, {drive:5,mix:.38,output:-2})
  tracks[0].params.tune = 55
  tracks[0].fx.push(drive,makeModule('vector-ld1'))
  tracks[1].fx.push(makeModule('prisma-room'))
  tracks[2].fx.push(makeModule('dither-bx8'))
  return {version:1, bpm:124, swing:12, length:16, division:16, master:-3,
    pattern:0, song:false, tracks}
}

// Validate both restored projects and files chosen in the browser before DSP allocation.
export function validate(p) {
  const check = valid => { if (!valid) throw Error('Invalid MuzikMaker project') }
  const range = (n, min, max) => check(Number.isFinite(n) && n>=min && n<=max)
  const int = (n,min,max) => { check(Number.isInteger(n)); range(n,min,max) }
  const flag = b => check(typeof b==='boolean')
  const ids = new Set()
  function unit(u,kind) {
    check(typeof u.id==='string' && /^[a-z0-9-]{1,64}$/i.test(u.id) && !ids.has(u.id))
    ids.add(u.id)
    if(u.type==='chroma-eq5') {
      u.params=migrateChroma(u.params)
      u.type='chroma-v2'
    }
    const m = modules.get(u.type)
    // Older CL-4 projects used a fixed four-impulse clap.
    if(u.type==='elev-cl4' && !Object.hasOwn(u.params,'voices')) u.params.voices=4
    if(u.type==='pulse-b1')u.params=migratePulse(u.params)
    if(u.type==='atlas-s2')u.params=migrateAtlas(u.params)
    if(u.type==='nexus-f4')u.params=migrateNexus(u.params)
    if(u.type==='relay-dl4')migrateRelay(u,p.lanes,check)
    check(m?.kind===kind && Object.keys(u.params).length===Object.keys(m.parameters).length)
    for (const [k,v] of Object.entries(m.parameters)) {
      range(u.params[k],v.min,v.max)
      if (v.step) check(Number.isInteger(u.params[k]))
    }
    if(u.type==='chroma-v2'&&u.chromaAB!==undefined) {
      const {slot,params}=u.chromaAB
      const keys=[...Object.keys(chromaPresets.Flat),'mode']
      check((slot==='A'||slot==='B')&&params&&Object.keys(params).length===keys.length)
      for(const key of keys) {
        const {min,max,step}=m.parameters[key]
        range(params[key],min,max)
        if(step)check(Number.isInteger(params[key]))
      }
    }
    if(u.type==='relay-dl4'&&u.relayAB!==undefined) {
      const {slot,params}=u.relayAB??{}
      const keys=Object.keys(relayDefaults)
      check((slot==='A'||slot==='B')&&params&&Object.keys(params).length===keys.length)
      for(const key of keys) {
        const {min,max,step}=m.parameters[key]
        range(params[key],min,max)
        if(step)check(Number.isInteger(params[key]))
      }
    }
    if(u.type==='nexus-f4')compileNexusGraph(u.params)
  }
  check([1,2].includes(p.version) && [8,16,32].includes(p.division))
  if(p.title!==undefined)check(typeof p.title==='string' && p.title.length<=MAX_PROJECT_TITLE &&
    !/[\u0000-\u001f\u007f]/.test(p.title))
  range(p.bpm,40,240); int(p.length,1,32); int(p.swing,0,60); range(p.master,-60,6)
  flag(p.song); int(p.pattern,0,p.version===2?MAX_PATTERNS-1:3)
  check(Array.isArray(p.tracks)); int(p.tracks.length,1,MAX_TRACKS)
  const bars = p.tracks[0].clips.length
  if(p.version===2)validateTimeline(p.arrangement,check,int)
  else { check(p.arrangement===undefined); int(bars,1,64) }
  for(const t of p.tracks) {
    unit(t,'instrument')
    check(Object.hasOwn(instruments,t.type) && typeof t.name==='string' && t.name.trim() && t.name.length<=24)
    range(t.gain,-60,6); range(t.pan,-1,1); flag(t.solo); flag(t.mute)
    check(Array.isArray(t.fx) && t.fx.length<=8)
    for(const f of t.fx) {
      unit(f,'effect')
      if(f.type==='pulse-sc1') check(p.tracks.some(s=>s.id===f.source && s!==t))
      else check(f.source===undefined)
    }
    const synth=isSynth(t)
    if(t.midiPeriods!==undefined) {
      check(p.version===2&&synth&&t.midiPeriods&&typeof t.midiPeriods==='object'&&!Array.isArray(t.midiPeriods))
      for(const [index,length] of Object.entries(t.midiPeriods)) {
        int(+index,0,MAX_PATTERNS-1)
        check(String(+index)===index&&Array.isArray(t.patterns[index]))
        int(length,1,MAX_MIDI_STEPS)
      }
    }
    if(p.version===2)validateClips(p,t,ids,check,int,synth?MAX_MIDI_STEPS:32)
    else {
      check(Array.isArray(t.clips) && t.clips.length===bars)
      for(const c of t.clips) int(c,-1,3)
      check(Array.isArray(t.patterns) && t.patterns.length===4)
    }
    if(t.type!=='morphogen-bz') check(t.genomes===undefined && t.mode===undefined)
    if(t.type==='morphogen-bz') {
      check(t.mode===undefined || isMorphogenMode(t.mode))
      flag(t.preview); check(!t.preview || t.child)
      int(t.parent,0,1); int(t.seed,1,4294967295)
      check(Array.isArray(t.genomes) && t.genomes.length===2)
      for(const g of t.child===null?t.genomes:[...t.genomes,t.child]) {
        check(g.version===1 && Array.isArray(g.spectrum) && g.spectrum.length===32)
        int(g.seed,0,4294967295)
        for(const v of g.spectrum)range(v,0,1)
        range(g.ratio,.25,12); range(g.index,0,8); range(g.grainPitch,.25,4)
      }
    }
    for(const a of t.patterns) {
      if(p.version===2 && a===null)continue
      if(synth) {
        const maxSteps=p.version===2?MAX_MIDI_STEPS:32
        check(Array.isArray(a) && a.length<=(p.version===2?MAX_MIDI_NOTES:256))
        const positions=new Set()
        for(const s of a) {
          check(typeof s.id==='string' && /^[a-z0-9-]{1,64}$/i.test(s.id) && !ids.has(s.id))
          ids.add(s.id)
          range(s.start,0,maxSteps-1/64); int(s.note,p.version===2?0:12,p.version===2?127:119); range(s.duration,1/64,maxSteps)
          if(s.preRoll!==undefined)range(s.preRoll,0,MAX_MIDI_STEPS)
          if(s.velocityScale!==undefined)range(s.velocityScale,0,127)
          if(s.glide!==undefined)range(s.glide,0,8)
          if(s.glideFrom!=null)check(typeof s.glideFrom==='string'&&/^[a-z0-9-]{1,64}$/i.test(s.glideFrom))
          if(s.glideSources!==undefined) {
            check(Array.isArray(s.glideSources)&&s.glideSources.length>=2&&s.glideSources.length<=MAX_MIDI_NOTES)
            check(s.glideFrom===s.glideSources[0]&&new Set(s.glideSources).size===s.glideSources.length)
            for(const id of s.glideSources)check(typeof id==='string'&&/^[a-z0-9-]{1,64}$/i.test(id))
          }
          if(s.curve!==undefined)range(s.curve,0,1)
          if(s.expression!==undefined)range(s.expression,0,1)
          if(s.bend!==undefined)range(s.bend,-12,12)
          int(s.velocity,1,127); flag(s.accent); flag(s.slide)
          range(s.detune,-1,1)
          const key=s.start+'/'+s.note
          check(!positions.has(key))
          positions.add(key)
        }
        continue
      }
      check(Array.isArray(a) && a.length===32)
      for(const s of a) {
        flag(s.on); flag(s.accent); int(s.velocity,1,127); int(s.probability,0,100)
        int(s.timing,-30,30); int(s.ratchet,1,4)
      }
    }
  }
  validateLanes(p,ids,check)
  return p
}
