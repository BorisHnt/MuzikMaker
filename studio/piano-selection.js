import { MAX_MIDI_NOTES } from './timeline.js'
import { removeGlideLink, renewNoteIds } from './voice-leading.js'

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

export function pasteNotes(destination,clipboard,start,length) {
  if(clipboard.length+destination.length>MAX_MIDI_NOTES)throw Error(`Maximum ${MAX_MIDI_NOTES} notes per pattern`)
  const copies=structuredClone(clipboard)
  const ids=new Set(copies.map(n=>n.id))
  for(const n of copies) {
    n.start+=start
    if(n.start<0||n.start>length-1/64)throw Error('The notes do not fit at this position')
    if(n.glideFrom&&!ids.has(n.glideFrom))removeGlideLink(n)
  }
  const occupied=new Set(destination.map(position))
  if(copies.some(n=>occupied.has(position(n))))throw Error('A note already has the same pitch and start. Choose another paste position.')
  renewNoteIds(copies)
  destination.push(...copies)
  return copies
}

export function deleteSelectedNotes(destination,notes) {
  const ids=new Set(notes.map(n=>n.id))
  const remaining=destination.filter(n=>!ids.has(n.id))
  for(const n of remaining)if(ids.has(n.glideFrom))removeGlideLink(n)
  destination.splice(0,destination.length,...remaining)
}

export const rollKey=(p,ui)=>p.tracks[ui.row].id+'/'+p.pattern
export function noteCursor(p,ui) {
  return ui.noteCursor?.key===rollKey(p,ui)?ui.noteCursor.at:null
}
export function setNoteCursor(p,ui,at) {
  ui.noteCursor={key:rollKey(p,ui),at:Math.max(0,Math.min(p.length,at))}
}
