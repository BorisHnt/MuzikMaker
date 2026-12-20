import { blankPattern, isSynth, uid } from './project.js'
import { endOf, localStep, MAX_PATTERNS, MAX_STEPS, ordered, patternName } from './timeline.js'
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

export function insertClip(p,t,start,length,pattern) {
  const c={id:uid(),start,length,offset:0,period:pattern===undefined?Math.min(length,32):p.length,
    transpose:0,velocity:100,pattern:pattern??t.patterns.length}
  if(!fits(t,c))throw Error('Choose an empty range')
  if(c.pattern>=MAX_PATTERNS)throw Error('Maximum 1,024 patterns per track')
  t.patterns[c.pattern]??=blankPattern(t)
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
    return {to,notes,pattern}
  })
  if((p.lanes?.length||0)+lanes.length>128)throw Error('Maximum 128 automation lanes')
  for(const {to,notes} of copies)to.patterns.push(notes)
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

export function splitClip(p,t,c,at) {
  if(at<=c.start||at>=endOf(c))throw Error('Place the playhead inside the clip to split')
  const right={...c,id:uid(),start:at,length:endOf(c)-at,offset:localStep(c,at)}
  unlinkClip(p,t,right)
  c.length=at-c.start
  t.clips.splice(t.clips.indexOf(c)+1,0,right)
  return right
}

export function selection(p,ids) {
  return p.tracks.flatMap((t,row)=>t.clips.filter(c=>ids.has(c.id)).map(c=>({row,c})))
}

export function copySelection(p,items) {
  // Retain only the selected scores and enough routing info to remap their curves.
  const tracks=p.tracks.map(({id,type,params,fx,name})=>({id,type,params,fx,name,patterns:[]}))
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
