import { isSynth, uid } from './project.js'
import { endOf, MAX_MIDI_BARS, MAX_MIDI_NOTES, MAX_PATTERNS, ordered } from './timeline.js'
import { glideRoutes, isPolyphonic, naturalEnd, touches } from './voice-leading.js'
import { mergePatternAutomation } from './merge-automation.js'

function flattenNotes(track,clips,start,transpose,velocity) {
  const entries=[],sources=new Map()
  for(const clip of clips) {
    const notes=track.patterns[clip.pattern]
    const {outgoing,onsets}=isPolyphonic(track)?glideRoutes(notes):{outgoing:new Map(),onsets:new Map()}
    for(let cycle=-clip.offset;cycle<clip.length;cycle+=clip.period)for(const original of notes) {
      if(original.start>=clip.period)continue
      const at=cycle+original.start
      if(at>=clip.length)continue
      const linked=outgoing.get(original.id)
      const finish=linked?.start<clip.period&&cycle+linked.start<clip.length
        ?onsets.get(linked.id)??linked.start:naturalEnd(original,clip.period)
      const begin=Math.max(0,at),end=Math.min(clip.length,cycle+finish)
      if(end<=begin)continue
      if(entries.length>=MAX_MIDI_NOTES)throw Error(`The merged clip exceeds ${MAX_MIDI_NOTES} notes`)
      const writtenEnd=Math.min(clip.length,cycle+naturalEnd(original,clip.period))
      const note={...original,id:uid(),start:clip.start-start+begin,duration:writtenEnd-begin}
      const preRoll=(original.preRoll??0)+begin-at
      if(preRoll)note.preRoll=preRoll
      if(clip.transpose!==transpose) {
        const pitch=Math.max(0,Math.min(127,note.note+note.detune+clip.transpose))
        note.note=Math.round(pitch)
        note.detune=pitch-note.note
      }
      if(clip.velocity!==velocity)
        note.velocityScale=Math.min(127/note.velocity,(note.velocityScale??1)*clip.velocity/100)
      const entry={note,clip,cycle,original,end:clip.start-start+end}
      entries.push(entry)
      if(!sources.has(original.id))sources.set(original.id,[])
      sources.get(original.id).push(entry)
    }
  }
  const positions=new Set()
  for(const {note,clip,cycle,original} of entries) {
    const key=note.start+'/'+note.note
    if(positions.has(key)||note.duration<1/64)throw Error('The rendered clips contain overlapping identical note starts or a note shorter than the MIDI grid')
    positions.add(key)
    if(!original.glideFrom)continue
    const available=sources.get(original.glideFrom)
    if(!available)continue
    const source=available.findLast(from=>from.note.id!==note.id&&(
      from.clip===clip&&from.cycle===cycle&&from.note.start<note.start||
      touches(from.end,note.start)&&from.note.start<note.start))
    if(source)note.glideFrom=source.note.id
  }
  return entries.map(e=>e.note).sort((a,b)=>a.start-b.start)
}

export function mergeMidiClips(p,items,name) {
  const row=items[0]?.row,track=p.tracks[row]
  if(items.length<2||!track||!isSynth(track)||items.some(item=>item.row!==row))
    throw Error('Select at least two MIDI clips on the same track')
  const clips=items.map(({c})=>c).sort(ordered)
  const start=clips[0].start,end=endOf(clips.at(-1)),length=end-start
  if(length>MAX_MIDI_BARS*p.division)throw Error('A merged MIDI clip can span up to 64 bars')
  const selected=new Set(clips)
  if(track.clips.some(c=>c.start<end&&endOf(c)>start&&!selected.has(c)))
    throw Error('Select all the clips on this track inside the merge range')
  const pattern=track.patterns.length
  if(pattern>=MAX_PATTERNS)throw Error('Maximum 1,024 patterns per track')
  const transpose=clips.every(c=>c.transpose===clips[0].transpose)?clips[0].transpose:0
  const velocity=clips.every(c=>c.velocity===clips[0].velocity)?clips[0].velocity:100
  const notes=flattenNotes(track,clips,start,transpose,velocity)
  const lanes=mergePatternAutomation(p,clips,row,{start,length,pattern})
  const clip={id:uid(),start,length,pattern,period:length,offset:0,transpose,velocity,name:name??clips[0].name}
  track.patterns.push(notes)
  ;(track.midiPeriods??={})[pattern]=length
  track.clips=track.clips.filter(c=>!selected.has(c)).concat(clip).sort(ordered)
  if(lanes.length)(p.lanes??=[]).push(...lanes)
  return clip
}
