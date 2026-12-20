export const defaultChordGlide = .5
export const newChordGlide = 3
export const millisPerStep=p=>240000/p.bpm/p.division
export const touches = (end,start) => Math.abs(end-start)<1e-6
export const isPolyphonic = t => !('legato' in t.params)&&!(t.params.schemaVersion===2&&t.params.voiceMode>0)
export const curvedProgress = (time,curve) => time+curve*(time*time*(3-2*time)-time)

export const naturalEnd = (note,length) => note.start+Math.min(note.duration,length)
export const canLinkGlide = (source,destination,length) =>
  source.id!==destination.id&&source.start<length&&destination.start<length&&
  (source.start<destination.start||touches(naturalEnd(source,length),destination.start+length))

export function glideSources(note) {
  return note.glideSources??(note.glideFrom?[note.glideFrom]:[])
}

export function replaceGlideSources(note,sources) {
  note.glideFrom=sources[0]??null
  if(sources.length>1)note.glideSources=sources
  else delete note.glideSources
}

export function filterGlideLinks(note,keep) {
  const sources=glideSources(note)
  const remaining=sources.filter(keep)
  if(remaining.length===sources.length)return
  replaceGlideSources(note,remaining)
  if(!remaining.length)note.slide=false
}

export function removeGlideLink(note,source) {
  if(source)return filterGlideLinks(note,id=>id!==source)
  note.slide=false
  replaceGlideSources(note,[])
}

export function removeNote(notes,index) {
  const [removed]=notes.splice(index,1)
  for(const n of notes)filterGlideLinks(n,id=>id!==removed.id)
}

export function setGlideLink(source,note) {
  note.slide=true
  const sources=glideSources(note)
  if(!sources.includes(source.id))replaceGlideSources(note,[...sources,source.id])
}

// A simultaneous fan-out forks the held voice. Later links follow the first
// branch unless they explicitly target another branch.
export function glideRoutes(notes) {
  const outgoing=new Map(),incoming=new Map(),redirect=new Map()
  const byId=new Map(notes.map(n=>[n.id,n]))
  const targets=notes.filter(n=>n.slide&&glideSources(n).length)
    .sort((a,b)=>a.start-b.start||a.note-b.note)
  function current(id) {
    let dest=id
    while(redirect.has(dest))dest=redirect.get(dest)
    if(dest!==id)redirect.set(id,dest)
    return dest
  }
  for(let i=0;i<targets.length;) {
    const first=new Map(),at=targets[i].start
    while(i<targets.length&&targets[i].start===at) {
      const note=targets[i++],entries=[]
      const seen=new Set()
      for(const reference of glideSources(note)) {
        const earlier=byId.get(reference)?.start<note.start
        const from=earlier?current(reference):reference
        if(seen.has(from))continue
        seen.add(from)
        const source=byId.get(from)
        const onset=earlier?Math.min(note.start,source.start+source.duration):note.start
        entries.push({note,id:note.id+'/'+reference,reference,from,onset})
        if(earlier&&!first.has(from))first.set(from,{note,onset})
      }
      incoming.set(note.id,entries)
    }
    for(const [source,edge] of first) {
      outgoing.set(source,edge)
      redirect.set(source,edge.note.id)
    }
  }
  return {outgoing,incoming}
}

export function glideEntries(notes,routes) {
  return notes.flatMap(note=>{
    const incoming=routes?.incoming.get(note.id)
    const written={note,id:note.id,onset:note.start,fallback:!!incoming}
    return incoming?[...incoming,written]:[written]
  }).sort((a,b)=>a.onset-b.onset||Number(!!a.fallback)-Number(!!b.fallback))
}

export function glideEnd(note,length,routes,limit=length) {
  const edge=routes?.outgoing.get(note.id)
  return edge?.note.start<length&&edge.note.start<limit?edge.onset:naturalEnd(note,length)
}

const byPitch = (a,b) => a.pitch-b.pitch||(a.id<b.id?-1:Number(a.id>b.id))

// For pitches on a line, an optimal assignment of the remaining voices preserves
// their pitch order. If the chord sizes differ, skip voices in the larger chord.
function matchByDistance(sources,destinations,links) {
  if(!sources.length||!destinations.length)return
  const reversed=sources.length>destinations.length
  const [short,long]=reversed?[destinations,sources]:[sources,destinations]
  const stride=long.length+1
  const cost=new Float64Array((short.length+1)*stride).fill(Infinity)
  const take=new Uint8Array(cost.length)
  cost.fill(0,0,stride)
  for(let i=1;i<=short.length;i++)for(let j=i;j<stride;j++) {
    const at=i*stride+j
    const distance=Math.abs(short[i-1].pitch-long[j-1].pitch)
    const paired=cost[at-stride-1]+distance
    const skipped=cost[at-1]
    take[at]=paired<skipped
    cost[at]=take[at]?paired:skipped
  }
  for(let i=short.length,j=long.length;i>0;j--)if(take[i*stride+j]) {
    const [source,destination]=reversed?[long[j-1],short[i-1]]:[short[i-1],long[j-1]]
    links.set(destination.id,source)
    i--
  }
}

export function matchVoices(sources,destinations) {
  return new Map([...matchVoiceGroups(sources,destinations)].map(([id,group])=>[id,group[0]]))
}

export function matchVoiceGroups(sources,destinations) {
  const links=new Map()
  if(!sources.length||!destinations.length)return links
  const named=new Map()
  for(const source of sources) {
    if(!named.has(source.id))named.set(source.id,[])
    named.get(source.id).push(source)
  }
  const claimed=new Set(),automatic=[]
  for(const destination of destinations) {
    const from=destination.glideFrom
    if(!from)automatic.push(destination)
    else if(named.has(from)) {
      links.set(destination.id,named.get(from))
      claimed.add(from)
    }
  }
  const available=sources.filter(s=>!claimed.has(s.id)).sort(byPitch)
  const matched=new Map()
  for(const d of automatic.sort(byPitch)) {
    const where=available.findIndex(s=>touches(s.pitch,d.pitch))
    if(where>=0)matched.set(d.id,available.splice(where,1)[0])
  }
  matchByDistance(available,automatic.filter(d=>!matched.has(d.id)),matched)
  for(const [id,source] of matched)links.set(id,[source])
  return links
}

// Reconstruct the pitches of each held voice for drawing, audition and seeking.
export function glidePlan(list,length,{pitch=n=>n.note+n.detune,time=step=>step,wrap=true}={}) {
  const routes=glideRoutes(list),branches=new Map(),states=new Map()
  const groups=new Map(),endings=new Map(),sounded=new Set()
  const entries=glideEntries(list.filter(n=>n.start<length),routes)
  const timeKey=value=>Math.round(value*1e6)
  const end=note=>glideEnd(note,length,routes)
  const enqueue=(map,key,value)=>{
    if(!map.has(key))map.set(key,[])
    map.get(key).push(value)
  }
  for(const entry of entries)enqueue(groups,timeKey(entry.onset),entry)
  const initialWrap=new Map()
  for(const note of list)if(wrap&&note.start<length&&end(note)>=length) {
    // At the start of a loop, its preceding cycle supplies the held voice.
    enqueue(initialWrap,timeKey(end(note)-length),{id:note.id,pitch:pitch(note)+(note.bend??0)})
  }
  for(const [start,chord] of groups) {
    const candidates=[...(endings.get(start)??[]),...(initialWrap.get(start)??[])]
    const targets=chord.filter(e=>e.note.slide&&!e.fallback)
      .map(e=>({id:e.id,pitch:pitch(e.note),glideFrom:e.from}))
    const matches=matchVoiceGroups(candidates,targets)
    for(const entry of chord) {
      const {note,onset,from,fallback}=entry
      const voices=matches.get(entry.id)
      if(from&&!voices||fallback&&sounded.has(note.id))continue
      const steps=from?time(note.start)-time(onset):note.glide??defaultChordGlide
      const duration=time(end(note))-time(onset)
      const target=pitch(note)
      states.set(entry.id,voices??[])
      sounded.add(note.id)
      if(voices)for(const source of voices)enqueue(branches,note.id,{entry,source,steps})
      for(const source of voices??[null]) {
        const reached=source&&duration<steps
          ?source.pitch+(target-source.pitch)*curvedProgress(duration/steps,note.curve??1)
          :target
        enqueue(endings,timeKey(end(note)),{id:note.id,pitch:reached+(note.bend??0)})
      }
    }
  }
  return {branches,states,end}
}

// New event IDs must carry the links when an independent pattern is created.
export function renewNoteIds(notes) {
  const ids=new Map(notes.map(n=>[n.id,crypto.randomUUID()]))
  for(const n of notes) {
    n.id=ids.get(n.id)
    const sources=glideSources(n)
    if(sources.length)replaceGlideSources(n,sources.map(id=>ids.get(id)).filter(Boolean))
  }
}
