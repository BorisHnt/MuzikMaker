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

// A simultaneous fan-out forks the held voice. A later destination follows
// the first branch unless its link explicitly starts from another branch.
export function glideRoutes(notes) {
  const starts=new Map(notes.map(n=>[n.id,n.start]))
  const outgoing=new Map(),parents=new Map(),onsets=new Map(),redirect=new Map()
  const byId=new Map(notes.map(n=>[n.id,n]))
  const links=notes.filter(n=>n.slide&&starts.get(n.glideFrom)<n.start)
    .sort((a,b)=>a.start-b.start||a.note-b.note)
  function current(id) {
    let dest=id
    while(redirect.has(dest))dest=redirect.get(dest)
    if(dest!==id)redirect.set(id,dest)
    return dest
  }
  for(let i=0;i<links.length;) {
    const first=new Map(),at=links[i].start
    while(i<links.length&&links[i].start===at) {
      const n=links[i++],source=current(n.glideFrom)
      parents.set(n.id,source)
      const previous=byId.get(source)
      onsets.set(n.id,Math.min(n.start,previous.start+previous.duration))
      if(!first.has(source))first.set(source,n)
    }
    for(const [source,n] of first) {
      outgoing.set(source,n)
      redirect.set(source,n.id)
    }
  }
  return {outgoing,parents,onsets}
}

export function removeGlideLink(note) {
  note.slide=false
  note.glideFrom=null
}

export function removeNote(notes,index) {
  const [removed]=notes.splice(index,1)
  for(const n of notes)if(n.glideFrom===removed.id)removeGlideLink(n)
}

export function setGlideLink(source,note) {
  note.slide=true
  note.glideFrom=source.id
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
  const links=new Map()
  if(!sources.length||!destinations.length)return links
  const available=[...sources].sort(byPitch)
  const waiting=[...destinations].sort(byPitch)
  const assign=(destination,where)=>{
    if(where>=0)links.set(destination.id,available.splice(where,1)[0])
  }
  const named=new Map(available.map(s=>[s.id,s]))
  const claimed=new Set()
  for(const d of waiting)if(d.glideFrom&&named.has(d.glideFrom)) {
    links.set(d.id,named.get(d.glideFrom))
    claimed.add(d.glideFrom)
  }
  const automatic=waiting.filter(d=>!d.glideFrom)
  for(let i=available.length-1;i>=0;i--)if(claimed.has(available[i].id))available.splice(i,1)
  for(const d of automatic)assign(d,available.findIndex(s=>touches(s.pitch,d.pitch)))
  matchByDistance(available,automatic.filter(d=>!links.has(d.id)),links)
  return links
}

// Reconstruct the start pitch from the score for drawing, audition and seeking.
export function glidePlan(list,length,{pitch=n=>n.note+n.detune,time=step=>step,wrap=true}={}) {
  const links=new Map(),groups=new Map(),pitches=new Map()
  const {outgoing,parents,onsets}=glideRoutes(list)
  const onset=n=>onsets.get(n.id)??n.start
  const glide=n=>n.glideFrom?time(n.start)-time(onset(n)):n.glide??defaultChordGlide
  const end=n=>{
    const next=outgoing.get(n.id)
    if(next?.start<length)return onset(next)
    return naturalEnd(n,length)
  }
  const notes=list.filter(n=>n.start<length)
  for(const n of notes) {
    if(!groups.has(onset(n)))groups.set(onset(n),[])
    groups.get(onset(n)).push(n)
  }
  const endings=new Map()
  const timeKey=value=>Math.round(value*1e6)
  for(const note of notes) {
    const key=timeKey(end(note))
    if(!endings.has(key))endings.set(key,[])
    endings.get(key).push(note)
  }
  for(const [start,chord] of [...groups].sort(([a],[b])=>a-b)) {
    const sliding=chord.filter(n=>n.slide)
    if(sliding.length) {
      const candidates=[...(endings.get(timeKey(start))??[]),...(wrap?endings.get(timeKey(start+length))??[]:[])]
      const sources=candidates.map(n=>({id:n.id,pitch:pitches.get(n.id)??pitch(n)+(n.bend??0)}))
      const targets=sliding.map(n=>({id:n.id,pitch:pitch(n),glideFrom:parents.get(n.id)??n.glideFrom}))
      for(const [id,source] of matchVoices(sources,targets))links.set(id,source)
    }
    for(const n of chord) {
      const source=links.get(n.id),target=pitch(n),duration=time(end(n))-time(onset(n))
      const durationOfGlide=glide(n)
      const reached=source&&duration<durationOfGlide
        ?source.pitch+(target-source.pitch)*curvedProgress(duration/durationOfGlide,n.curve??1)
        :target
      pitches.set(n.id,reached+(n.bend??0))
    }
  }
  return {links,end,onset,glide}
}

// New event IDs must carry the links when an independent pattern is created.
export function renewNoteIds(notes) {
  const ids=new Map(notes.map(n=>[n.id,crypto.randomUUID()]))
  for(const n of notes) {
    n.id=ids.get(n.id)
    if(n.glideFrom)n.glideFrom=ids.get(n.glideFrom)??null
  }
}
