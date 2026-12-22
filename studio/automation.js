import { atlasMorphKeys } from '../dsp/src/instruments/atlas-parameters.js'
import { compileSong, localStep, MAX_MIDI_STEPS, MAX_STEPS, midiPeriod, patternCount, patternSpan, songLength, songTime } from './timeline.js'
import { catalog } from '../dsp/src/index.js'
import { clamp, lerp, P } from '../dsp/src/core.js'

const modules=new Map(catalog.map(m=>[m.id,m]))
const gain=P(0,-60,6,'dB'),pan=P(0,-1,1)
export const curves=['linear','exponential','bezier','step']
export const MAX_AUTOMATION_POINTS=4096
export const span=(p,scope)=>scope==='song'?songLength(p):p.length

// Targets survive reordering. Two instances of the same effect remain independent.
export function targets(p) {
  const result=new Map()
  function register(id,row,name,specs,values,localTempo=false) {
    for(const [key,spec] of Object.entries(specs)) {
      if(!spec.automatable || (key==='bpm'&&!localTempo))continue
      result.set(id+'/'+key,{id,key,row,name,spec,value:values[key]})
    }
  }
  p.tracks.forEach((t,row)=>{
    for(const [i,u] of [t,...t.fx].entries()){
      const m=modules.get(u.type)
      register(u.id,row,(i?'FX '+i+' · ':'')+m.name,m.parameters,u.params,u.type==='relay-dl4')
    }
    register('mix:'+t.id,row,'Channel',{gain,pan},t)
  })
  register('master',-1,'Master',{gain},{gain:p.master})
  return result
}

export function makeLane(p,target,scope,length) {
  const {spec,value,row}=targets(p).get(target)
  const point=at=>({at,value,curve:spec.step?'step':'linear',tension:.65})
  return {id:crypto.randomUUID(),target,scope,enabled:true,min:spec.min,max:spec.max,
    points:[point(0),point(scope==='song'?songLength(p):length??midiPeriod(p,p.tracks[row],scope))]}
}

export function validateLanes(p,ids,check) {
  if(p.lanes===undefined)return
  check(Array.isArray(p.lanes) && p.lanes.length<=128)
  const specs=targets(p),used=new Set()
  for(const l of p.lanes) {
    check(typeof l.id==='string' && /^[a-z0-9-]{1,64}$/i.test(l.id) && !ids.has(l.id))
    ids.add(l.id)
    check(typeof l.enabled==='boolean')
    const destination=specs.get(l.target),pair=l.target+'@'+l.scope
    check(destination && !used.has(pair))
    const row=p.tracks[destination.row]
    check(l.scope==='song'||Number.isInteger(l.scope)&&l.scope>=0&&
      (row?Array.isArray(row.patterns[l.scope]):l.scope<patternCount(p)))
    used.add(pair)
    const {spec}=destination
    const valid=v=>Number.isFinite(v) && v>=spec.min && v<=spec.max && (!spec.step||Number.isInteger(v))
    check(valid(l.min) && valid(l.max) && l.min<l.max)
    check(Array.isArray(l.points) && l.points.length>0 && l.points.length<=MAX_AUTOMATION_POINTS)
    let last=-1
    for(const pt of l.points) {
      check(Number.isFinite(pt.at) && pt.at>=0 && pt.at<=(l.scope==='song'?MAX_STEPS:MAX_MIDI_STEPS) && pt.at>last)
      check(valid(pt.value) && pt.value>=l.min && pt.value<=l.max)
      check(curves.includes(pt.curve) && (!spec.step||pt.curve==='step'))
      check(Number.isFinite(pt.tension) && pt.tension>=0 && pt.tension<=1)
      if(pt.toValue!==undefined)check(valid(pt.toValue)&&pt.toValue>=l.min&&pt.toValue<=l.max)
      if(pt.bypass!==undefined)check(typeof pt.bypass==='boolean')
      if(pt.range!==undefined)check(Array.isArray(pt.range)&&pt.range.length===2&&
        pt.range.every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&pt.range[0]<pt.range[1])
      last=pt.at
    }
  }
}

function shape(a,t) {
  if(a.curve==='bezier')return lerp(t,t*t*(3-2*t),a.tension)
  if(a.curve==='exponential') {
    // A normalized exponential also works across zero and negative dB ranges.
    const k=1+6*a.tension
    return Math.expm1(k*t)/Math.expm1(k)
  }
  return t
}

export function interpolate(a,b,t) {
  if(a.curve==='step')return t<1?a.value:b.value
  if(!a.range)return lerp(a.value,a.toValue??b.value,shape(a,t))
  const [lo,hi]=a.range
  const low=shape(a,lo), high=shape(a,hi)
  const position=high>low?(shape(a,lerp(lo,hi,t))-low)/(high-low):t
  return lerp(a.value,a.toValue??b.value,position)
}

export function automationIndex(lane,at) {
  const points=lane.points
  let lo=0,hi=points.length-1
  if(at<=points[0].at)return 0
  if(at>=points[hi].at)return hi
  while(hi-lo>1) {
    const mid=(lo+hi)>>1
    if(points[mid].at<=at)lo=mid
    else hi=mid
  }
  return lo
}

function segmentValue(lane,index,at,fallback) {
  const a=lane.points[index],b=lane.points[index+1]
  if(a.bypass)return fallback??a.value
  return !b||at<=a.at?a.value:interpolate(a,b,(at-a.at)/(b.at-a.at))
}

export function valueAt(lane,at,fallback) {
  return segmentValue(lane,automationIndex(lane,at),at,fallback)
}

// Compile at project change time. Reuse 128-sample control buffers on the audio thread.
export class Automation {
  constructor(p,song=compileSong(p)) {
    this.song=song
    this.project=p
    this.buses=new Map()
    this.controls=[]
    this.positions=new Float64Array(128)
    this.atlasMasks=new Map()
    if(!p.lanes?.length)return
    const specs=targets(p), grouped=new Map()
    for(const lane of p.lanes) {
      if(!lane.enabled || (!p.song && lane.scope!==p.pattern))continue
      const {id,key,row,value}=specs.get(lane.target)
      if(p.song && row===-1 && lane.scope!=='song')continue
      let control=grouped.get(lane.target)
      if(!control) {
        const samples=new Float64Array(128)
        control={samples,row,base:value,patterns:[],period:midiPeriod(p,p.tracks[row])}
        grouped.set(lane.target,control)
        if(!this.buses.has(id))this.buses.set(id,{})
        this.buses.get(id)[key]=samples
        const track=p.tracks[row]
        if(track?.id===id&&track.type==='atlas-s2'&&atlasMorphKeys.includes(key)) {
          if(!this.atlasMasks.has(id))this.atlasMasks.set(id,{})
          control.mask=new Uint8Array(128)
          this.atlasMasks.get(id)[key]=control.mask
        }
        this.controls.push(control)
      }
      if(lane.scope==='song')control.song=lane
      else control.patterns[lane.scope]=lane
    }
    this.length=patternSpan(p)
  }

  fill(frame,duration) {
    const p=this.project
    if(!this.controls.length)return
    // All lanes share this clock; compute it once per sample, not once per lane.
    for(let i=0;i<128;i++) {
      const step=(frame+i)/duration
      this.positions[i]=p.song?songTime(p,step):step%this.length
    }
    for(const c of this.controls) {
      for(let i=0;i<128;i++) {
        const at=this.positions[i]
        if(c.song) {
          c.samples[i]=valueAt(c.song,at)
          if(c.mask)c.mask[i]=1
        }
        else {
          const clip=this.song?.[c.row][Math.floor(at)]
          const lane=c.patterns[p.song?clip?.pattern:p.pattern]
          const local=clip?localStep(clip,at):at%c.period
          const index=lane?automationIndex(lane,local):0
          if(c.mask)c.mask[i]=lane&&!lane.points[index].bypass?1:0
          c.samples[i]=lane?segmentValue(lane,index,local,c.base):c.base
        }
      }
    }
  }
}

export function legalValue(spec,n,min=spec.min,max=spec.max) {
  return clamp(spec.step?Math.round(n):n,min,max)
}
