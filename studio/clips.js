import { blankPattern, isSynth, uid } from './project.js'
import { endOf, MAX_MIDI_BARS, MAX_PATTERNS, MAX_STEPS, ordered, patternName, sourcePeriod } from './timeline.js'
import { targets } from './automation.js'
import { renewNoteIds } from './voice-leading.js'

export function fits(t,c,ignored=new Set()) {
  return c.start>=0 && c.length>0 && endOf(c)<=MAX_STEPS &&
    t.clips.every(other=>ignored.has(other.id)||endOf(other)<=c.start||other.start>=endOf(c))
}

export function extend(p,end) {
  const a=p.arrangement
  if(end>a.length)a.length=Math.min(MAX_STEPS,Math.ceil(end/p.division)*p.division)
}

export function setMidiCycle(p,t,clip,length) {
  const next={...clip,period:length,offset:clip.offset%length}
  if(clip.offset===0&&length>clip.period)next.length=Math.max(clip.length,length)
  if(!fits(t,next,new Set([clip.id])))throw Error('Place the end of the MIDI phrase before the next clip')
  Object.assign(clip,next)
  ;(t.midiPeriods??={})[clip.pattern]=length
  extend(p,endOf(clip))
}

export function growMidiCycle(p,t,clip,next) {
  if(isSynth(t)&&clip.offset===0&&clip.period===clip.length&&next.length>clip.length)
    next.period=Math.max(clip.period,Math.min(next.length,MAX_MIDI_BARS*p.division))
}

export function rememberMidiCycle(t,clip) {
  if(isSynth(t)&&!t.clips.some(c=>c!==clip&&c.pattern===clip.pattern))
    (t.midiPeriods??={})[clip.pattern]=clip.period
}

export function insertClip(p,t,start,length,pattern) {
  const synth=isSynth(t)
  const period=pattern===undefined?Math.min(length,synth?MAX_MIDI_BARS*p.division:32):sourcePeriod(p,t,pattern)
  const c={id:uid(),start,length,offset:0,period,
    transpose:0,velocity:100,pattern:pattern??t.patterns.length}
  if(!fits(t,c))throw Error('Choose an empty range')
  if(c.pattern>=MAX_PATTERNS)throw Error('Maximum 1,024 patterns per track')
  t.patterns[c.pattern]??=blankPattern(t)
  if(synth&&pattern===undefined)(t.midiPeriods??={})[c.pattern]=period
  c.name=t.name+' '+patternName(c.pattern)
  t.clips.push(c)
  t.clips.sort(ordered)
  extend(p,endOf(c))
  return c
}

// Prepare every copy before changing the project, including automation mappings.
function prepareCopies(p,items,source=p) {
  const specs=targets(p),original=source===p?specs:targets(source),counts=new Map(),lanes=[]
  const copies=items.map(({from,to,c})=>{
    if(isSynth(from)!==isSynth(to))throw Error('Keep drums on drum tracks and MIDI on synth tracks')
    const pattern=counts.get(to)??to.patterns.length
    if(pattern>=MAX_PATTERNS)throw Error('Maximum 1,024 patterns per track')
    counts.set(to,pattern+1)
    const notes=structuredClone(from.patterns[c.pattern])
    if(isSynth(to))renewNoteIds(notes)
    for(const lane of source.lanes||[]) {
      const {id,key,row}=original.get(lane.target)
      if(lane.scope!==c.pattern || source.tracks[row]!==from)continue
      const dest=id===from.id?to.id:id==='mix:'+from.id?'mix:'+to.id:
        to.fx[from.fx.findIndex(f=>f.id===id)]?.id
      const target=dest+'/'+key
      const spec=specs.get(target)?.spec
      if(spec!==original.get(lane.target).spec)throw Error('Destination cannot play this automation')
      lanes.push({...structuredClone(lane),id:uid(),scope:pattern,target})
    }
    return {to,notes,pattern,period:from.midiPeriods?.[c.pattern]??c.period}
  })
  if((p.lanes?.length||0)+lanes.length>128)throw Error('Maximum 128 automation lanes')
  for(const {to,notes,pattern,period} of copies) {
    to.patterns.push(notes)
    if(isSynth(to))(to.midiPeriods??={})[pattern]=period
  }
  if(lanes.length)(p.lanes??=[]).push(...lanes)
  return copies
}

export function unlinkClip(p,t,c) {
  c.pattern=prepareCopies(p,[{from:t,to:t,c}])[0].pattern
}

export function trim(c,start,end) {
  const offset=(c.offset+start-c.start)%c.period
  return {...c,start,length:end-start,offset:(offset+c.period)%c.period}
}

export function canSplitClip(c,at) {
  return Number.isInteger(at)&&c.start<at&&at<endOf(c)
}

export function splitClips(p,items,at) {
  const splits=items.filter(({c})=>canSplitClip(c,at)).map(({row,c})=>{
    const t=p.tracks[row]
    const right={...trim(c,at,endOf(c)),id:uid()}
    return {from:t,to:t,c,right}
  })
  if(!splits.length)throw Error('Choose a position inside a clip to split')
  const copies=prepareCopies(p,splits)
  return splits.map(({to,c,right},i)=>{
    right.pattern=copies[i].pattern
    c.length=at-c.start
    to.clips.splice(to.clips.indexOf(c)+1,0,right)
    return right
  })
}

export function splitClip(p,t,c,at) {
  return splitClips(p,[{row:p.tracks.indexOf(t),c}],at)[0]
}

export function selection(p,ids) {
  return p.tracks.flatMap((t,row)=>t.clips.filter(c=>ids.has(c.id)).map(c=>({row,c})))
}

export function copySelection(p,items) {
  // Retain only the selected scores and enough routing info to remap their curves.
  const tracks=p.tracks.map(({id,type,params,fx,name,midiPeriods})=>({id,type,params,fx,name,midiPeriods,patterns:[]}))
  for(const {row,c} of items)tracks[row].patterns[c.pattern]=p.tracks[row].patterns[c.pattern]
  return structuredClone({items,source:{tracks,lanes:p.lanes}})
}

export function pasteClips(p,clipboard,row,at) {
  const {items,source}=clipboard
  const delta=at-Math.min(...items.map(x=>x.c.start))
  return moveClips(p,items,delta,row-items[0].row,true,source)
}

export function placements(p,items,delta,rows,copy,source=p) {
  const ignored=new Set(copy?[]:items.map(x=>x.c.id))
  return items.map(({row,c})=>{
    const from=source.tracks[row],to=p.tracks[row+rows],next={...c,start:c.start+delta}
    if(!to||isSynth(from)!==isSynth(to)||!fits(to,next,ignored))throw Error('Choose free space on a compatible track')
    return {from,to,c,next}
  })
}

export function moveClips(p,items,delta,rows=0,copy=false,source=p) {
  const moves=placements(p,items,delta,rows,copy,source)
  const copies=copy||rows?prepareCopies(p,moves,source):null
  if(!copy)for(const {from,c} of moves)from.clips.splice(from.clips.indexOf(c),1)
  return moves.map(({to,next},i)=>{
    if(copies) {
      if(next.name===to.name+' '+patternName(next.pattern))next.name=to.name+' '+patternName(copies[i].pattern)
      next.pattern=copies[i].pattern
    }
    if(copy)next.id=uid()
    to.clips.push(next)
    to.clips.sort(ordered)
    extend(p,endOf(next))
    return next
  })
}

export function duplicateClips(p,items) {
  const first=Math.min(...items.map(x=>x.c.start))
  const last=Math.max(...items.map(x=>endOf(x.c)))
  let delta=last-first
  // Skip occupied intervals without changing the spacing of a multi-track selection.
  for(;;) {
    if(last+delta>MAX_STEPS)throw Error('No more room on the timeline')
    const before=delta
    for(const {row,c} of items)for(const other of p.tracks[row].clips) {
      if(c.start+delta<endOf(other)&&endOf(c)+delta>other.start)delta=endOf(other)-c.start
    }
    if(delta===before)return moveClips(p,items,delta,0,true)
  }
}
