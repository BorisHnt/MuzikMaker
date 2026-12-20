// Timeline coordinates are sequencer steps. Only the transport wraps time.
export const MAX_STEPS=32768
export const MAX_PATTERNS=1024
export const MAX_MIDI_BARS=64
export const MAX_MIDI_STEPS=MAX_MIDI_BARS*32
export const MAX_MIDI_NOTES=8192
export const midiPeriod=(p,t,pattern=p.pattern)=>t?.midiPeriods?.[pattern]??p.length
export const patternSpan=p=>p.tracks.reduce((length,t)=>Math.max(length,midiPeriod(p,t)),p.length)
export const sourcePeriod=(p,t,pattern)=>t.midiPeriods?.[pattern]??
  t.clips.find(c=>c.pattern===pattern)?.period??p.length
export const endOf=c=>c.start+c.length
export const localStep=(c,at)=>(at-c.start+c.offset)%c.period
export const songLength=p=>p.arrangement?.length??p.length*p.tracks[0].clips.length
export const patternName=i=>String(i+1).padStart(2,'0')
export const patternCount=p=>Math.max(...p.tracks.map(t=>t.patterns.length))
export const ordered=(a,b)=>a.start-b.start
export const byId=(t,id)=>t.clips.find(c=>c.id===id)

export function timelineClips(p,t) {
  if(p.version===2)return t.clips
  return t.clips.flatMap((pattern,i)=>pattern<0?[]:[{
    start:i*p.length,length:p.length,period:p.length,offset:0,pattern,
    velocity:100,transpose:0,name:t.name+' '+patternName(pattern)
  }])
}

export function upgrade(p) {
  if(p.version===2)return p
  const length=songLength(p)
  p.arrangement={length,loop:{enabled:false,start:0,end:length},sections:[]}
  for(const t of p.tracks)t.clips=timelineClips(p,t).map(c=>({...c,id:crypto.randomUUID()}))
  p.version=2
  return p
}

export function songTime(p,step) {
  const loop=p.arrangement?.loop
  if(loop?.enabled && step>=loop.end)return loop.start+(step-loop.start)%(loop.end-loop.start)
  return step%songLength(p)
}

// Both endpoints use the same swung clock, including fractional note lengths.
export function swingStep(p,step) {
  const whole=Math.floor(step),fraction=step-whole
  const swingAt=i=>(p.song?songTime(p,i):i)%p.length%2
  const a=swingAt(whole),b=swingAt(whole+1)
  return step+(a+(b-a)*fraction)*p.swing/100
}

// Constant time lookup, shared by scheduling and sample-accurate automation.
export function compileSong(p) {
  if(!p.song)return null
  return p.tracks.map(t=>{
    const map=Array(songLength(p)).fill(null)
    for(const c of timelineClips(p,t))map.fill(c,c.start,endOf(c))
    return map
  })
}

export function validateTimeline(a,check,int) {
  int(a.length,1,MAX_STEPS)
  int(a.loop.start,0,a.length-1)
  int(a.loop.end,a.loop.start+1,a.length)
  check(typeof a.loop.enabled==='boolean' && Array.isArray(a.sections))
  let next=0
  for(const s of a.sections) {
    int(s.start,next,a.length-1)
    check(typeof s.name==='string' && s.name.trim() && s.name.length<=32)
    next=s.start+1
  }
}

export function validateClips(p,t,ids,check,int,maxPeriod=32) {
  check(Array.isArray(t.clips) && Array.isArray(t.patterns) && Array.isArray(t.patterns[p.pattern]))
  int(t.patterns.length,1,MAX_PATTERNS)
  let next=0
  for(const c of t.clips) {
    check(typeof c.id==='string' && /^[a-z0-9-]{1,64}$/i.test(c.id) && !ids.has(c.id))
    ids.add(c.id)
    check(typeof c.name==='string' && c.name.trim() && c.name.length<=32)
    int(c.start,next,p.arrangement.length-1)
    int(c.length,1,p.arrangement.length-c.start)
    int(c.period,1,maxPeriod)
    int(c.offset,0,c.period-1)
    int(c.pattern,0,t.patterns.length-1)
    check(Array.isArray(t.patterns[c.pattern]))
    int(c.transpose,-48,48)
    int(c.velocity,0,200)
    next=endOf(c)
  }
}
