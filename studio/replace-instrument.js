import { blankPattern, instruments, isSynth, synths, track } from './project.js'
import { newNote } from './piano.js'

function convertPatterns(project,source,destination) {
  const msPerStep=240000/(project.bpm*project.division)
  if(isSynth(destination)) {
    const pitch=synths[destination.type][2]
    return source.patterns.map(pattern=>pattern?.flatMap((step,i)=>{
      if(!step.on)return []
      // Keep deterministic triggers inside the original sequencer step. Drum
      // probability and microtiming do not have equivalent synth note fields.
      const duration=1/step.ratchet
      return Array.from({length:step.ratchet},(_,r)=>({
        ...newNote(i+r*duration,pitch,duration),velocity:step.velocity,accent:step.accent
      }))
    })??null)
  }
  return source.patterns.map(pattern=>{
    if(!pattern)return null
    const steps=blankPattern(destination)
    for(const note of pattern) {
      const index=Math.floor(note.start), step=steps[index]
      if(!step||step.on&&step.velocity>=note.velocity)continue
      step.on=true
      step.velocity=note.velocity
      step.accent=note.accent
      step.timing=Math.min(30,Math.round((note.start-index)*msPerStep))
    }
    return steps
  })
}

export function replaceInstrument(project,id,type,{convert=false}={}) {
  const index=project.tracks.findIndex(t=>t.id===id)
  const source=project.tracks[index]
  if(!source)throw Error('Track no longer exists')
  if(!Object.hasOwn(instruments,type))throw Error('Unknown instrument')
  if(source.type===type)return source

  const destination=track(type,0)
  const differentFamily=isSynth(source)!==isSynth(destination)
  if(differentFamily&&!convert)throw Error('Changing families requires converting the notes or drum hits')
  if(differentFamily&&isSynth(source)&&(Object.values(source.midiPeriods??{}).some(n=>n>32)||
    source.clips.some(c=>c.period>32)||source.patterns.some(notes=>notes?.some(n=>n.start>=32))))
    throw Error('A long MIDI pattern exceeds the drum sequencer cycle')

  // Use fresh instrument state, including Morphogen genomes and the Pulse
  // schema version. Keep track identity, the FX chain and all clip positions.
  const patterns=differentFamily?convertPatterns(project,source,destination):source.patterns
  const replacement={
    ...destination,id:source.id,name:source.name,mute:source.mute,solo:source.solo,
    gain:source.gain,pan:source.pan,fx:source.fx,clips:source.clips,patterns
  }
  if(!differentFamily&&source.midiPeriods)replacement.midiPeriods=source.midiPeriods
  replacement.params.level=source.params.level
  project.tracks[index]=replacement
  if(project.lanes) {
    // Module-specific controls have different meanings across instruments.
    // The common output trim, channel mix and downstream effects keep their lanes.
    const prefix=id+'/'
    project.lanes=project.lanes.filter(l=>!l.target.startsWith(prefix)||l.target===prefix+'level')
  }
  return replacement
}
