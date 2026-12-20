import { blankPattern, isSynth, modules, uid, MAX_TRACKS } from './project.js'
import { MAX_MIDI_NOTES, MAX_MIDI_STEPS, MAX_PATTERNS, MAX_STEPS, endOf, sourcePeriod, ordered } from './timeline.js'
import { duplicateClips, extend, fits, moveClips, selection, splitClips, trim } from './clips.js'
import { targets } from './automation.js'
import { canLinkGlide, isPolyphonic, removeGlideLink, renewNoteIds, setGlideLink } from './voice-leading.js'
import { splitNotes } from './piano-selection.js'
import { mergeMidiClips } from './merge-midi.js'

const check=(condition,message)=>{if(!condition)throw Error(message)}
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max
const patternIndex=n=>integer(n,0,MAX_PATTERNS-1)
const mapUnit=(map,target)=>{
  const slash=target.lastIndexOf('/')
  const unit=target.slice(0,slash)
  return (map.get(unit)??unit)+target.slice(slash)
}

export function removeTracks(p,tracks) {
  const remove=new Set(tracks.map(t=>t.id))
  check(p.tracks.some(t=>!remove.has(t.id)),'Keep at least one track')
  p.tracks=p.tracks.filter(t=>!remove.has(t.id))
  for(const t of p.tracks)t.fx=t.fx.filter(f=>!remove.has(f.source))
  if(p.lanes){
    const keep=targets(p)
    p.lanes=p.lanes.filter(l=>keep.has(l.target))
  }
}

function duplicateTrack(p,t,a,created) {
  check(p.tracks.length<MAX_TRACKS,`Maximum ${MAX_TRACKS} tracks`)
  const copy=structuredClone(t)
  if(a.name===undefined)copy.name=(t.name.slice(0,19)+' copy')
  else copy.name=a.name
  copy.id=uid()
  const map=new Map([[t.id,copy.id],['mix:'+t.id,'mix:'+copy.id]])
  for(const f of copy.fx){const prev=f.id;f.id=uid();map.set(prev,f.id)}
  if(isSynth(copy))for(const pattern of copy.patterns)if(pattern)renewNoteIds(pattern)
  if(a.copy_clips===false)copy.clips=[]
  else for(const c of copy.clips)c.id=uid()
  const where=a.index??p.tracks.indexOf(t)+1
  check(integer(where,0,p.tracks.length),'Invalid track position')
  if(p.lanes&&a.copy_automation!==false) {
    const lanes=p.lanes.flatMap(l=>map.has(l.target.slice(0,l.target.lastIndexOf('/')))
      ?[{...structuredClone(l),id:uid(),target:mapUnit(map,l.target)}]:[])
    check(p.lanes.length+lanes.length<=128,'Maximum 128 automation lanes')
    p.lanes.push(...lanes)
  }
  p.tracks.splice(where,0,copy)
  created(a,copy.id)
}

function copyOrClearPattern(p,a,t,bank) {
  const copy=a.op==='copy_pattern'
  const from=a.source, to=copy?a.destination:a.pattern
  check(patternIndex(to)&&(!copy||patternIndex(from)&&from!==to),'Invalid or duplicate pattern index')
  const rows=t?[t]:p.tracks
  if(copy)check(rows.some(t=>Array.isArray(t.patterns[from])),'Source pattern does not exist')
  const specs=targets(p),row=t?p.tracks.indexOf(t):null
  const affects=l=>row===null||specs.get(l.target)?.row===row
  if(p.lanes&&(copy||a.clear_automation!==false)) {
    const existing=p.lanes.filter(l=>l.scope!==to||!affects(l))
    const clones=copy&&a.copy_automation!==false?p.lanes.filter(l=>l.scope===from&&affects(l))
      .map(l=>({...structuredClone(l),id:uid(),scope:to})):[]
    check(existing.length+clones.length<=128,'Maximum 128 automation lanes')
    p.lanes=existing.concat(clones)
  }
  for(const row of rows) {
    bank(row,to)
    const notes=copy&&row.patterns[from]?structuredClone(row.patterns[from]):blankPattern(row)
    if(copy&&isSynth(row))renewNoteIds(notes)
    if(copy&&row.midiPeriods) {
      if(row.midiPeriods[from]!==undefined)row.midiPeriods[to]=row.midiPeriods[from]
      else delete row.midiPeriods[to]
    }
    row.patterns[to]=notes
  }
}

function transformNotes(p,t,notes,a) {
  check(isSynth(t),'Not a synth')
  const length=a.length??sourcePeriod(p,t,a.pattern)
  check(integer(length,1,MAX_MIDI_STEPS),'Invalid cycle length')
  const from=a.from??0,to=a.to??length
  check(Number.isFinite(from)&&Number.isFinite(to)&&from>=0&&to>from&&to<=length,'Invalid note range')
  const trans=a.transpose??0,factor=a.velocity_scale??1
  check(integer(trans,-48,48)&&Number.isFinite(factor)&&factor>=0&&factor<=4,'Invalid note transformation')
  const denominator=a.snap
  check(denominator===undefined||[4,8,16,32,64].includes(denominator),'Use a grid denominator of 4, 8, 16, 32 or 64')
  const step=denominator===undefined?0:p.division/denominator
  for(const n of notes) {
    if(n.start<from||n.start>=to)continue
    n.note+=trans
    n.velocity=Math.max(1,Math.min(127,Math.round(n.velocity*factor)))
    if(step)n.start=Math.min(Math.floor((length-1/64)/step),Math.round(n.start/step))*step
  }
}

export function extraOperation(p,a,{getTrack,getUnit,getClip,created,resolve,bank,assign,readNote,editStep}) {
  switch(a.op) {
    case 'remove_tracks': {
      check(Array.isArray(a.tracks)&&a.tracks.length>=1&&a.tracks.length<=MAX_TRACKS,'Choose one or more tracks')
      removeTracks(p,a.tracks.map(getTrack))
      break
    }
    case 'move_track': {
      const t=getTrack(a.track)
      check(integer(a.index,0,p.tracks.length-1),'Invalid track position')
      p.tracks.splice(p.tracks.indexOf(t),1)
      p.tracks.splice(a.index,0,t)
      break
    }
    case 'duplicate_track': duplicateTrack(p,getTrack(a.track),a,created);break
    case 'set_grid': assign(p,a,['division','length']);break
    case 'set_midi_period': {
      const t=getTrack(a.track)
      check(isSynth(t)&&integer(a.length,1,MAX_MIDI_STEPS),'Choose a MIDI track and a period of 1–2,048 steps')
      bank(t,a.pattern)
      ;(t.midiPeriods??={})[a.pattern]=a.length
      break
    }
    case 'resize_song': {
      const end=a.length,old=p.arrangement
      check(integer(end,1,MAX_STEPS),'Invalid song length')
      check(p.tracks.every(t=>!t.clips.some(c=>endOf(c)>end))&&old.sections.every(s=>s.start<end)&&
        (p.lanes||[]).every(l=>l.scope!=='song'||l.points.every(point=>point.at<=end)),'Clips, sections or automation cross the new end')
      old.length=end
      old.loop.end=Math.min(old.loop.end,end)
      old.loop.start=Math.min(old.loop.start,old.loop.end-1)
      break
    }
    case 'clear_pattern': case 'copy_pattern':
      copyOrClearPattern(p,a,a.track===undefined?null:getTrack(a.track),bank)
      break
    case 'set_notes': {
      const t=getTrack(a.track)
      check(isSynth(t)&&Array.isArray(a.notes)&&a.notes.length<=256,'Use up to 256 synth notes')
      const target=bank(t,a.pattern)
      const notes=a.notes.map(readNote)
      check(a.replace!==false||target.length+notes.length<=MAX_MIDI_NOTES,`Maximum ${MAX_MIDI_NOTES} notes per pattern`)
      t.patterns[a.pattern]=a.replace===false?target.concat(notes):notes
      break
    }
    case 'edit_glide_links': {
      const t=getTrack(a.track),length=a.length??sourcePeriod(p,t,a.pattern)
      check(isSynth(t)&&isPolyphonic(t),'Choose a polyphonic synth')
      check(integer(length,1,MAX_MIDI_STEPS),'Invalid cycle length')
      check(Array.isArray(a.links)&&a.links.length>=1&&a.links.length<=64,'Choose 1–64 glide links')
      const notes=bank(t,a.pattern),byId=new Map(notes.map(n=>[n.id,n]))
      for(const link of a.links) {
        const note=byId.get(resolve(link.to))
        check(note,'Unknown destination note')
        if(link.remove_from!==undefined) {
          check(link.from===null,'Set from to null to remove a specific source')
          const source=byId.get(resolve(link.remove_from))
          check(source,'Unknown source note')
          removeGlideLink(note,source.id)
        } else if(link.from===null)removeGlideLink(note)
        else {
          const source=byId.get(resolve(link.from))
          check(source&&canLinkGlide(source,note,length),'Choose an earlier source note or one that meets the destination at the loop boundary')
          setGlideLink(source,note)
          assign(note,link,['glide','curve'])
        }
      }
      break
    }
    case 'set_steps': {
      const t=getTrack(a.track)
      check(!isSynth(t)&&Array.isArray(a.steps)&&a.steps.length<=32,'Use up to 32 drum steps')
      if(a.replace===true){bank(t,a.pattern);t.patterns[a.pattern]=blankPattern(t)}
      const pattern=bank(t,a.pattern)
      for(const step of a.steps)editStep(pattern,step)
      break
    }
    case 'transform_notes': {
      const t=getTrack(a.track)
      transformNotes(p,t,bank(t,a.pattern),a)
      break
    }
    case 'trim_clip': {
      const {t,c}=getClip(a),start=a.start??c.start,end=a.end??endOf(c)
      check(integer(start,0,MAX_STEPS-1)&&integer(end,start+1,MAX_STEPS),'Invalid clip range')
      const next=trim(c,start,end)
      check(fits(t,next,new Set([c.id])),'Choose an empty range')
      Object.assign(c,next)
      t.clips.sort(ordered)
      extend(p,end)
      break
    }
    case 'split_clips': {
      check(Array.isArray(a.clips)&&a.clips.length>=1&&a.clips.length<=64,'Choose 1–64 clips')
      const ids=new Set(a.clips.map(resolve)),items=selection(p,ids)
      check(items.length===ids.size&&ids.size===a.clips.length,'Unknown or duplicate clip')
      check(integer(a.at,1,MAX_STEPS-1),'Invalid song step')
      for(const right of splitClips(p,items,a.at))created(a,right.id)
      break
    }
    case 'split_notes': {
      const t=getTrack(a.track),length=a.length??sourcePeriod(p,t,a.pattern)
      check(isSynth(t)&&integer(length,1,MAX_MIDI_STEPS),'Choose a MIDI track and a valid cycle length')
      check(Array.isArray(a.ids)&&a.ids.length>=1&&a.ids.length<=256,'Choose 1–256 notes')
      check(a.alias===undefined||a.ids.length===1,'An alias requires a single selected note')
      const notes=bank(t,a.pattern),ids=new Set(a.ids.map(resolve))
      const selected=notes.filter(n=>ids.has(n.id))
      check(selected.length===a.ids.length,'Unknown or duplicate note')
      for(const right of splitNotes(notes,selected,a.at,length))created(a,right.id)
      break
    }
    case 'edit_clip_group': {
      check(Array.isArray(a.clips)&&a.clips.length>=1&&a.clips.length<=64,'Choose 1–64 clips')
      const ids=new Set(a.clips.map(resolve)),items=selection(p,ids)
      check(items.length===ids.size,'Unknown clip')
      if(a.action==='remove')for(const {row,c} of items)p.tracks[row].clips=p.tracks[row].clips.filter(x=>x!==c)
      else if(a.action==='duplicate')for(const c of duplicateClips(p,items))created(a,c.id)
      else {
        check((a.action==='move'||a.action==='copy')&&integer(a.delta,-MAX_STEPS,MAX_STEPS),'Choose an action and valid step offset')
        for(const c of moveClips(p,items,a.delta,0,a.action==='copy'))created(a,c.id)
      }
      break
    }
    case 'merge_midi_clips': {
      check(Array.isArray(a.clips)&&a.clips.length>=2&&a.clips.length<=64,'Choose 2–64 MIDI clips')
      const ids=new Set(a.clips.map(resolve)),items=selection(p,ids)
      check(items.length===ids.size&&ids.size===a.clips.length,'Unknown or duplicate clip')
      created(a,mergeMidiClips(p,items,a.name).id)
      break
    }
    case 'reset_parameters': {
      const unit=getUnit(a.unit),preset=modules.get(unit.type).preset
      const keys=a.parameters??Object.keys(preset).filter(k=>k!=='schemaVersion')
      check(Array.isArray(keys)&&keys.length>0&&keys.length<=Object.keys(preset).length,'Invalid parameter selection')
      for(const key of keys) {
        check(key!=='schemaVersion'&&Object.hasOwn(preset,key),'Unknown or protected parameter')
        unit.params[key]=preset[key]
        if(key==='morph'&&unit.preview)unit.preview=false
      }
      break
    }
    default:return false
  }
  return true
}
