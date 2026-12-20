import { targets, validateLanes } from './automation.js'
import { catalog, createGenome } from '../dsp/src/index.js'

export const modules = new Map(catalog.map(m => [m.id, m]))
export const drums = {
  'orbital-k01': ['Kick', '#e7ac57', [0,4,8,12]],
  'nightform-sn4': ['Snare', '#e18fca', [4,12,15]],
  'helio-h8': ['Hi-hat', '#dfd28a', [0,2,4,6,8,10,12,14,15]],
  'elev-cl4': ['Clap', '#d2e968', [4,12]],
  'orbital-t02': ['Tom', '#b69edf', [10,14]],
  'aureole-c9': ['Cymbal', '#8ccfe3', [0,8]]
}

export const synths = {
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
export const patterns = ['A','B','C','D']
export function track(type, bars) {
  const extra=type==='morphogen-bz'?{genomes:[createGenome(73),createGenome(991)],parent:0,preview:false,child:null,seed:4218}:{}
  return {...makeModule(type), ...extra, name:instruments[type][0], mute:false, solo:false, gain:0, pan:0, fx:[],
    clips:Array(bars).fill(0), patterns:patterns.map(() => synths[type]?[]:Array.from({length:32}, emptyStep))}
}

// An open clip can be edited while a different clip is playing in Song mode.
export function editing(p,ui) {
  const pattern=p.tracks[ui.row]?.clips[ui.slot]
  return ui.view==='arranger' && ui.editor==='clip' && pattern>=0 ? {...p,pattern} : p
}

// Fork a linked clip only into an unused, empty bank on this track.
export function unlinkClip(p,row,slot) {
  const t=p.tracks[row],source=t.clips[slot]
  if(source<0 || t.clips.filter(c=>c===source).length<2)return false
  const specs=targets(p)
  const lanes=(p.lanes||[]).filter(l=>specs.get(l.target).row===row)
  const dest=t.patterns.findIndex((a,i)=>!t.clips.includes(i) &&
    !lanes.some(l=>l.scope===i) && (isSynth(t)?!a.length:
      a.every(s=>Object.entries(emptyStep()).every(([k,v])=>v===s[k]))))
  const copies=lanes.filter(l=>l.scope===source)
  if(dest<0 || (p.lanes?.length||0)+copies.length>128)return false
  const notes=structuredClone(t.patterns[source])
  if(isSynth(t))for(const n of notes)n.id=uid()
  for(const l of copies)p.lanes.push({...structuredClone(l),id:uid(),scope:dest})
  t.patterns[dest]=notes
  t.clips[slot]=dest
  if(!p.song)p.pattern=dest
  return true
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
    const m = modules.get(u.type)
    // Older CL-4 projects used a fixed four-impulse clap.
    if(u.type==='elev-cl4' && !Object.hasOwn(u.params,'voices')) u.params.voices=4
    check(m?.kind===kind && Object.keys(u.params).length===Object.keys(m.parameters).length)
    for (const [k,v] of Object.entries(m.parameters)) {
      range(u.params[k],v.min,v.max)
      if (v.step) check(Number.isInteger(u.params[k]))
    }
  }
  check(p.version===1 && [8,16,32].includes(p.division))
  range(p.bpm,40,240); int(p.length,1,32); int(p.swing,0,60); range(p.master,-60,6)
  flag(p.song); int(p.pattern,0,3)
  check(Array.isArray(p.tracks)); int(p.tracks.length,1,16)
  const bars = p.tracks[0].clips.length
  int(bars,1,64)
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
    check(Array.isArray(t.clips) && t.clips.length===bars)
    for(const c of t.clips) int(c,-1,3)
    check(Array.isArray(t.patterns) && t.patterns.length===4)
    if(t.type!=='morphogen-bz') check(t.genomes===undefined)
    if(t.type==='morphogen-bz') {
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
      if(isSynth(t)) {
        check(Array.isArray(a) && a.length<=256)
        const positions=new Set()
        for(const s of a) {
          check(typeof s.id==='string' && /^[a-z0-9-]{1,64}$/i.test(s.id) && !ids.has(s.id))
          ids.add(s.id)
          range(s.start,0,32-1/64); int(s.note,12,119); range(s.duration,1/64,32)
          if(s.glide!==undefined)range(s.glide,0,8)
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
