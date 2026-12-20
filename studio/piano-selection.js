import { MAX_MIDI_NOTES } from './timeline.js'
import { filterGlideLinks, glideSources, renewNoteIds, replaceGlideSources } from './voice-leading.js'

export function selectedNotes(notes,ui,length) {
  const ids=ui.noteIds?.has(ui.note)?ui.noteIds:new Set([ui.note])
  return notes.filter(n=>n.start<length&&ids.has(n.id))
}

export function selectNotes(ui,notes,primary=notes.at(-1)) {
  ui.noteIds=new Set(notes.map(n=>n.id))
  ui.note=primary?.id??null
}

export function captureNotes(notes) {
  const start=Math.min(...notes.map(n=>n.start))
  return structuredClone(notes).map(n=>({...n,start:n.start-start}))
}

const position=n=>n.start+'/'+n.note
const minDuration=1/64, maxPitch=127
const bound=(n,min,max)=>Math.max(min,Math.min(max,n))

export function editNoteGroup(notes,edge,steps,semitones,length) {
  const first=Math.min(...notes.map(n=>n.start))
  const shortest=Math.min(...notes.map(n=>n.duration))
  if(edge==='left') {
    const delta=bound(steps,-first,shortest-minDuration)
    return notes.map(n=>({...n,start:n.start+delta,duration:n.duration-delta}))
  }
  if(edge==='right') {
    const last=Math.max(...notes.map(n=>n.start+n.duration))
    const delta=bound(steps,minDuration-shortest,Math.max(0,length-last))
    return notes.map(n=>({...n,duration:n.duration+delta}))
  }
  const last=Math.max(...notes.map(n=>n.start))
  const low=Math.min(...notes.map(n=>n.note)),high=Math.max(...notes.map(n=>n.note))
  const delta=bound(steps,-first,Math.max(0,length-minDuration-last))
  const pitch=bound(semitones,-low,maxPitch-high)
  return notes.map(n=>({...n,start:n.start+delta,note:n.note+pitch}))
}

export function occupiedNotePositions(notes,excluding=[]) {
  const ids=new Set(excluding.map(n=>n.id))
  return new Set(notes.filter(n=>!ids.has(n.id)).map(position))
}

export function notePositionClash(notes,occupied) {
  return notes.some(n=>occupied.has(position(n)))
}

export function pasteNotes(destination,clipboard,start,length) {
  if(clipboard.length+destination.length>MAX_MIDI_NOTES)throw Error(`Maximum ${MAX_MIDI_NOTES} notes per pattern`)
  const copies=structuredClone(clipboard)
  const ids=new Set(copies.map(n=>n.id))
  for(const n of copies) {
    n.start+=start
    if(n.start<0||n.start>length-1/64)throw Error('The notes do not fit at this position')
    filterGlideLinks(n,id=>ids.has(id))
  }
  if(notePositionClash(copies,occupiedNotePositions(destination)))throw Error('A note already has the same pitch and start. Choose another paste position.')
  renewNoteIds(copies)
  destination.push(...copies)
  return copies
}

export function canSplitNote(note,at,length) {
  return Number.isFinite(at)&&at>=note.start+minDuration&&at<=note.start+note.duration-minDuration&&at<=length-minDuration
}

export function splitNotes(notes,selection,at,length) {
  const cuts=selection.filter(note=>canSplitNote(note,at,length))
  if(!cuts.length)throw Error('Choose a position inside a selected note to split')
  if(notes.length+cuts.length>MAX_MIDI_NOTES)throw Error(`Maximum ${MAX_MIDI_NOTES} notes per pattern`)
  const occupied=occupiedNotePositions(notes)
  const right=cuts.map(note=>{
    const piece={...note,id:crypto.randomUUID(),start:at,duration:note.start+note.duration-at,slide:false}
    replaceGlideSources(piece,[])
    delete piece.preRoll
    return piece
  })
  if(right.some(n=>occupied.has(position(n)))||new Set(right.map(position)).size!==right.length)
    throw Error('A note already has the same pitch and start. Choose another split position.')
  const movedSources=new Map(cuts.map((note,i)=>[note.id,{note,newId:right[i].id}]))
  for(const note of notes) {
    const sources=glideSources(note)
    if(!sources.some(id=>movedSources.has(id)))continue
    replaceGlideSources(note,sources.map(id=>{
      const cut=movedSources.get(id)
      return cut&&(note.start>at||note.start<=cut.note.start)?cut.newId:id
    }))
  }
  for(const note of cuts)note.duration=at-note.start
  notes.push(...right)
  return right
}

export function deleteSelectedNotes(destination,notes) {
  const ids=new Set(notes.map(n=>n.id))
  const remaining=destination.filter(n=>!ids.has(n.id))
  for(const n of remaining)filterGlideLinks(n,id=>!ids.has(id))
  destination.splice(0,destination.length,...remaining)
}

export const rollKey=(p,ui)=>p.tracks[ui.row].id+'/'+p.pattern
export function noteCursor(p,ui) {
  return ui.noteCursor?.key===rollKey(p,ui)?ui.noteCursor.at:null
}
export function setNoteCursor(p,ui,at) {
  ui.noteCursor={key:rollKey(p,ui),at:Math.max(0,Math.min(p.length,at))}
}
