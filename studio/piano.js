import { automationView } from './lanes.js'
import { synths, uid } from './project.js'
import { MAX_MIDI_BARS, MAX_MIDI_NOTES, MAX_MIDI_STEPS, swingStep } from './timeline.js'
import { baseRowHeight, pitchRows, topPitch } from './piano-viewport.js'
import { canSplitNote, editNoteGroup, noteCursor, notePositionClash, occupiedNotePositions, selectedNotes, selectNotes, setNoteCursor, splitNotes } from './piano-selection.js'
import { canLinkGlide, curvedProgress, defaultChordGlide, glidePlan, glideSources, isPolyphonic, millisPerStep, newChordGlide,
  naturalEnd, removeGlideLink, removeNote, setGlideLink, touches } from './voice-leading.js'

const names=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B']
export const pitch=n=>names[n%12]+(Math.floor(n/12)-1)
export const keys='awsedftgyhujk'
export const root=(t,ui)=>ui.octaves[t.id]??synths[t.type][2]
export const newNote=(start,note,duration=1)=>({id:uid(),start,note,duration,velocity:96,detune:0,slide:false,accent:false})
export function putNote(list,s) {
  const duplicate=list.findIndex(n=>s.start===n.start && s.note===n.note && s.id!==n.id)
  if(duplicate>=0)removeNote(list,duplicate)
  if(list.includes(s))return true
  if(list.length>=MAX_MIDI_NOTES)return false
  list.push(s)
  return true
}

export function keyboard(t,ui) {
  const base=root(t,ui)
  return `<button data-act="lower" title="Octave down" ${base<=12?'disabled':''}>−</button>
    <strong>${pitch(base)}</strong><button data-act="higher" title="Octave up" ${base>=108?'disabled':''}>+</button>
    <div class="keybed">${Array.from(base===108?keys.slice(0,-1):keys,(key,i)=>`<button class="${names[i%12].includes('♯')?'black':''}" data-pitch="${i+base}" title="${pitch(i+base)}">${key}</button>`).join('')}</div>`
}

const scales={all:['Chromatic'],minor:['C minor',0,2,3,5,7,8,10],major:['C major',0,2,4,5,7,9,11],pent:['C pent.',0,3,5,7,10]}
const allowed=(ui,n)=>ui.scale==='all'||scales[ui.scale].includes(n%12)
const gridSize=(p,ui)=>ui.snap===0?1/64:p.division/(ui.snap||p.division)
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n))

function snapPitch(ui,value,min=0,max=topPitch) {
  const note=clamp(value,min,max)
  if(allowed(ui,note))return note
  for(let d=1;d<12;d++) {
    if(note-d>=min&&allowed(ui,note-d))return note-d
    if(note+d<=max&&allowed(ui,note+d))return note+d
  }
  return note
}
export function quantize(p,ui) {
  const notes=p.tracks[ui.row].patterns[p.pattern]
  const step=ui.snap===0?1:gridSize(p,ui)
  const last=Math.floor((p.length-1/64)/step)*step
  const next=notes.map(s=>s.start>=p.length?s.start:Math.min(last,Math.round(s.start/step)*step))
  if(new Set(notes.map((s,i)=>s.note+'/'+next[i])).size!==notes.length)return false
  notes.forEach((s,i)=>{if(s.start<p.length)s.start=next[i]})
  return true
}
const notePitch = n => n.note+n.detune
const touchingNotes = (list,start,length) => list.filter(n=>{
  if(n.start>=length)return false
  const end=naturalEnd(n,length)
  return touches(end,start)||touches(end,start+length)
}).sort((a,b)=>a.note-b.note)

function anchor(note,out,length,top) {
  const bar=Math.min(note.duration,length-note.start)
  const inset=Math.min(.13,bar/3)
  return {x:(note.start+(out?bar-inset:inset))*100,y:(top-note.note)*baseRowHeight+(out?11:7)}
}

function linkPath(from,to) {
  const reach=Math.max(16,Math.abs(to.x-from.x)*.46)
  const lift=Math.abs(to.x-from.x)<32&&Math.abs(to.y-from.y)<8?(Math.min(from.y,to.y)<14?13:-13):0
  return `M${from.x} ${from.y} C${from.x+reach} ${from.y+lift} ${to.x-reach} ${to.y+lift} ${to.x} ${to.y}`
}

function glideDiagram(visible,branches,length,top) {
  const notes=new Map(visible.map(n=>[n.id,n]))
  const lines=visible.flatMap(note=>{
    const links=new Map((branches.get(note.id)??[]).map(branch=>[branch.entry.id,branch]))
    return [...links.values()].map(({entry,source:voice})=>{
      const source=notes.get(voice.id)
      if(!source)return ''
      const from=anchor(source,true,length,top),to=anchor(note,false,length,top)
      const d=source.start<note.start?linkPath(from,to):
        linkPath(from,{x:length*100,y:from.y})+' '+linkPath({x:0,y:to.y},to)
      return `<g data-glide-link="${note.id}" data-link-source="${entry.reference??''}" class="${entry.reference?'directed':'automatic'}">
        <title>${pitch(source.note)} → ${pitch(note.note)} · Right-click to remove</title>
        <path class="glide-link-line" vector-effect="non-scaling-stroke" d="${d}"/>
        <path class="glide-link-hit" vector-effect="non-scaling-stroke" d="${d}"/>
      </g>`
    })
  }).join('')
  const handles=visible.flatMap(note=>[false,true].map(out=>{
    const {x,y}=anchor(note,out,length,top),name=out?'out':'in'
    return `<span aria-hidden="true" class="glide-handle glide-${name}" data-glide-${name}="${note.id}"
      title="${pitch(note.note)} · Glide ${out?'out':'in'}" style="left:${x/length}%;top:calc(${y}px * var(--pitch-scale))"></span>`
  })).join('')
  return `<svg class="glide-links" viewBox="0 0 ${length*100} ${pitchRows*baseRowHeight}" preserveAspectRatio="none">
    ${lines}<path class="glide-draft" vector-effect="non-scaling-stroke"/>
  </svg>${handles}`
}

export function piano(p,ui,name,model) {
  const t=p.tracks[ui.row], list=t.patterns[p.pattern]
  const startPitch=Math.min(topPitch,root(t,ui)+16)
  const top=topPitch
  const visible=list.filter(s=>s.start<p.length)
  const selection=selectedNotes(list,ui,p.length)
  const selectedIds=new Set(selection.map(s=>s.id))
  const selected=visible.find(s=>s.id===ui.note)
  const insertion=noteCursor(p,ui)
  const counts=new Map(),ranks=new Map()
  for(const n of [...visible].sort((a,b)=>a.start-b.start||a.note-b.note)) {
    const rank=counts.get(n.start)??0
    ranks.set(n.id,rank)
    counts.set(n.start,rank+1)
  }
  const polyphonic=isPolyphonic(t)
  const linkMode=polyphonic&&ui.tool==='glide'
  const clock={...p,length:p.gridLength??p.length}
  const time=step=>swingStep(clock,step+(p.rollOrigin??0))
  const glides=polyphonic?glidePlan(list,p.length,{time}):null
  const selectedBranches=(selected&&glides?.branches.get(selected.id))||[]
  const source=selectedBranches[0]?.source
  const stepMs=millisPerStep(p)
  const directed=selected&&polyphonic&&glideSources(selected).length>0
  const selectedGlide=selected&&(selectedBranches[0]?.steps??selected.glide??defaultChordGlide)
  const chord=selected&&list.filter(n=>n.start===selected.start)
  const seq=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('')
  const tool=(id,title)=>`<button data-act="${id}" aria-pressed="${ui.tool===id}">${title}</button>`
  const field=(k,title,min,max,step=1,fallback=0)=>`<label>${title}<input type="number" data-field="${k}" min="${min}" max="${max}" step="${step}" value="${selected[k]??fallback}"></label>`
  const notes=visible.map(s=>{
    const active=selectedIds.has(s.id), w=Math.min(p.length-s.start,s.duration)
    const style='left:'+s.start*100/p.length+'%;width:'+w*100/p.length+'%;top:calc('+(top-s.note)+' * var(--pitch-height))'
    const previous=!polyphonic&&s.slide?touchingNotes(list,s.start,p.length).at(-1):null
    const target=notePitch(s),curve=s.curve??1
    const branches=glides?.branches.get(s.id)
    const paths=branches?.length?branches.map(({entry,source})=>({
      start:entry.onset,source:source.pitch,glide:entry.from?s.start-entry.onset:s.glide??defaultChordGlide
    })):[{start:s.start,source:previous?notePitch(previous)+(previous.bend??0):null,glide:s.glide??defaultChordGlide}]
    const path=paths.map(({start,source,glide})=>{
      const from=glide>0?source??target:target
      const duration=glides?glides.end(s)-start:Math.min(s.duration,p.length)
      const lead=s.start-start
      const steps=Math.min(p.length-start,s.bend?duration:source==null?0:glide)
      if(steps<=0)return ''
      const points=seq(17,i=>{
        const at=i/16*steps
        const current=glide>0?from+(target-from)*curvedProgress(Math.min(1,at/glide),curve):target
        const bend=duration>lead?(s.bend??0)*curvedProgress(Math.max(0,(at-lead)/(duration-lead)),curve):0
        return `${i?'L':'M'}${i*6.25} ${baseRowHeight*(from-current-bend)}`
      })
      return `<svg class="gliss" viewBox="0 0 100 1" preserveAspectRatio="none" style="left:${start*100/p.length}%;width:${steps*100/p.length}%;top:calc(${top-from+.5} * var(--pitch-height))"><path vector-effect="non-scaling-stroke" d="${points}"/></svg>`
    }).join('')
    return `${path}
      <button data-event="${s.id}" aria-pressed="${active}" class="event ${active?'selected':''} ${s.slide?'slide':''}" title="${pitch(s.note)} · ${s.duration}/${p.division} · ${s.velocity}" style="${style}"><span>${pitch(s.note)}</span><i data-note-edge="left" title="Resize start"></i><i data-note-edge="right" title="Resize end"></i></button>`
  }).join('')
  return `<div class="heading piano-title"><div><h2>Piano roll</h2><small>${name} / ${model}</small></div>
    ${tool('select','Select')}${tool('draw','Draw')}${tool('splitNote','Cut notes')}${tool('glide','Glide')}
    <select data-piano="snap" aria-label="Snap">${[8,16,32,64,0].map(d=>`<option value="${d}" ${d===(ui.snap??p.division)?'selected':''}>${d?'Snap 1/'+d:'Free'}</option>`).join('')}</select>
    <select data-piano="scale" aria-label="Scale">${Object.entries(scales).map(([k,[title]])=>`<option value="${k}" ${k===ui.scale?'selected':''}>${title}</option>`).join('')}</select>
    <label>MIDI bars <input data-midi-bars type="number" min="1" max="${MAX_MIDI_BARS}" value="${Math.ceil(p.length/p.division)}"></label>
    ${p.length>p.division*2?`<label>Go to bar <input data-midi-jump type="number" min="1" max="${Math.ceil(p.length/p.division)}" value="1"></label>`:''}</div>
    ${ui.tool==='splitNote'?'<small class="glide-help">Click inside a note to cut it. Select several notes before cutting to split them together.</small>':''}
    ${linkMode?'<small class="glide-help">Drag from a right dot to a left dot. Several notes can share a destination. Right-click a link to remove it.</small>':''}
    <div class="piano-zoom">
      <div class="piano-clipboard" role="group" aria-label="MIDI clipboard">
        <button data-act="copyNotes" title="Copy selected notes · Ctrl + C" ${selection.length?'':'disabled'}>Copy</button>
        <button data-act="pasteNotes" title="Paste at the insertion line · Ctrl + V" ${ui.noteClipboard?.length?'':'disabled'}>Paste</button>
        <span aria-live="polite">${selection.length>1?`${selection.length} notes selected`:''}</span>
      </div>
      <div role="group" aria-label="Time zoom"><span>Time</span>
        <button data-roll-zoom="x:out" aria-label="Zoom out in time" title="Ctrl + scroll">−</button>
        <button data-roll-zoom="x:in" aria-label="Zoom in in time" title="Ctrl + scroll">+</button>
        <button data-roll-zoom="x:fit" title="Fit the whole pattern">Fit</button>
      </div>
      <div role="group" aria-label="Pitch zoom"><span>Pitch</span>
        <button data-roll-zoom="y:out" aria-label="Zoom out in pitch" title="Ctrl + Shift + scroll">−</button>
        <button data-roll-zoom="y:in" aria-label="Zoom in in pitch" title="Ctrl + Shift + scroll">+</button>
      </div>
    </div>
    <div class="roll scroll" tabindex="0" aria-label="Piano roll grid" data-roll="${t.id}/${p.pattern}" data-start-pitch="${startPitch}" data-steps="${p.length}"
      style="--steps:${p.length};--beat:${p.division/4};--snap:${ui.snap===0?1:gridSize(p,ui)};--pitch-rows:${pitchRows}">
      <div class="paper">
        <div class="key-label">NOTE<br>AUDITION</div>
        <div class="ticks">${seq(p.length,i=>`<span data-col="${i}">${i%p.division===0?`<b>${String(1+Math.floor(i/p.division)).padStart(2,'0')}</b>`:''}${i%(p.division/4)+1}</span>`)}</div>
        <div class="ivory">${seq(pitchRows,i=>`<button data-pitch="${top-i}" class="${pitch(top-i).includes('♯')?'black':''}">${pitch(top-i)}</button>`)}</div>
        <div class="score${linkMode?' glide-mode':''}${ui.tool==='splitNote'?' cutting-notes':''}" data-top="${top}">
          ${seq(pitchRows,i=>`<div class="${allowed(ui,top-i)?'':'outside '}${(top-i)%12===0?'tonic':pitch(top-i).includes('♯')?'sharp':''}"></div>`)}
          ${notes}${linkMode?glideDiagram(visible,glides.branches,p.length,top):''}
          ${insertion===null?'':`<i class="note-insertion" style="left:${insertion*100/p.length}%"></i>`}<i id="cursor" hidden></i><i class="note-cut-line" hidden></i>
        </div>
        ${ui.lane==='automation'?'':`<div class="key-label">${ui.lane==='pitch'?'PITCH':ui.lane==='expression'?'EXPR.':'VELOCITY'}<br>${ui.lane==='pitch'?'+12':ui.lane==='expression'?'100%':'127'}<br>${ui.lane==='pitch'?'0':'·'}<br>${ui.lane==='pitch'?'−12':'0'}</div>
        <div class="velocities">${visible.map(s=>{
          const k=ui.lane==='pitch'?'bend':ui.lane
          const v=s[k]??(k==='expression'?1:0)
          const [min,max,step]=k==='velocity'?[1,127,1]:k==='bend'?[-12,12,.01]:[0,1,.01]
          const position=(v-min)/(max-min)*100
          const start=s.start*100/p.length
          const offset=3+6*ranks.get(s.id)
          return `<input type="range" min="${min}" max="${max}" step="${step}" data-velocity="${s.id}" data-attribute="${k}" aria-label="${k} ${pitch(s.note)}" value="${v}" class="${selectedIds.has(s.id)?'selected':''}" style="left:calc(${start}% + ${offset}px);--v:${position}%">`
        }).join('')}</div>`}
      </div>
    </div>
    <div class="lane-tabs">${[['velocity','Velocity'],['pitch','Pitch / glide'],['expression','Expression'],['automation','Automation']].map(([id,title])=>
      `<button data-act="lane" data-lane-view="${id}" aria-pressed="${ui.lane===id}">${title}</button>`).join('')}
      <button data-auto-act="add" data-scope="${p.pattern}">+ Add lane</button></div>
    ${ui.lane==='automation'?automationView(p,ui,p.pattern):''}
    <div class="note-details">${selected?`<div><h2>${pitch(selected.note)}</h2><small>Step ${+(selected.start+1).toFixed(3)} / MIDI</small></div>
    ${field('note','MIDI note',0,127)}${field('duration','Duration',1/64,MAX_MIDI_STEPS,'any')}${field('velocity','Velocity',1,127)}${field('detune','Fine pitch',-1,1,.01)}
    <button data-act="noteSlide" aria-pressed="${selected.slide}">Glide</button>
    ${polyphonic&&chord.length>1?`<button data-act="chordGlide" aria-pressed="${chord.every(n=>n.slide)}">Glide chord</button>`:''}
    <button title="Accent" data-act="noteAccent" aria-pressed="${selected.accent}">Accent</button>
    <button data-act="duplicate">Duplicate</button><button data-act="delete">×</button>`:
    '<small>Use Select and drag to select notes. Shift-click adds or removes a note.</small>'}</div>
    ${selected&&ui.lane==='pitch'?`<div class="note-details">
      ${directed?`<div><small>${glideSources(selected).length} linked source${glideSources(selected).length===1?'':'s'}</small><strong>${source?[...new Set(selectedBranches.map(({steps})=>Math.round(steps*stepMs)))].join(' / ')+' ms':'Source unavailable'}</strong></div>`
        :field('glide','Glide steps · '+Math.round(selectedGlide*stepMs)+' ms',0,8,'any',defaultChordGlide)}
      ${field('curve','S-curve',0,1,.01,1)}${field('bend','Bend · semitones',-12,12,.01)}
      ${polyphonic&&selected.slide?glideSource(list,selected,p.length,source):''}
      ${source||selected.bend?`<button data-act="hearPitch" ${source?`data-glide-preview="${selectedBranches.map(({source,steps})=>[source.pitch,steps].join(':')).join(',')}"`:''}>Hear pitch</button>`:''}
      ${polyphonic&&!directed&&selected.slide&&chord.some(n=>n!==selected&&n.slide&&!glideSources(n).length)?'<button data-act="chordGlideTiming">Apply timing to chord</button>':''}</div>`:''}
    ${selected&&ui.lane==='expression'?`<div class="note-details">${field('expression','End level',0,1,.01,1)}<small>Each voice fades from its original velocity to the selected fraction.</small></div>`:''}
    <div class="keys-bar"><button data-act="rack">Rack ↗</button><button data-act="clearRow">Clear track</button>
    <button data-act="quantize">Quantize</button><label>Steps <input data-midi-steps type="number" min="1" max="${Math.max(p.length,MAX_MIDI_BARS*p.division)}" value="${p.length}"></label>${keyboard(t,ui)}</div>`
}

function glideSource(list,note,length,match) {
  const linked=new Set(glideSources(note))
  const sources=list.filter(n=>canLinkGlide(n,note,length)&&!linked.has(n.id)).sort((a,b)=>b.start-a.start||a.note-b.note)
  const automatic=match&&list.find(n=>n.id===match.id)
  return `<label>Glide source<select data-glide-source>
    <option value="" selected disabled>${linked.size?'Add a source':automatic?'Auto · '+pitch(automatic.note):'Auto'}</option>
    ${linked.size?'<option value="auto">Use automatic glide</option>':''}
    ${sources.map(n=>`<option value="${n.id}">${pitch(n.note)} · Step ${+(n.start+1).toFixed(3)}</option>`).join('')}
  </select></label>`
}

export function unlinkRollGlide(e,p,ui,commit) {
  const link=e.target.closest('[data-glide-link]')
  if(!link)return false
  e.preventDefault()
  const note=p.tracks[ui.row].patterns[p.pattern].find(n=>n.id===link.dataset.glideLink)
  if(note) {
    removeGlideLink(note,link.dataset.linkSource)
    selectNotes(ui,[note])
    commit()
  }
  return true
}

function dragGlide(e,grid,list,source,length,ui,commit) {
  const preview=grid.querySelector('.glide-draft')
  const from=anchor(source,true,length,+grid.dataset.top)
  const valid=new Map(list.filter(n=>canLinkGlide(source,n,length)).map(n=>[n.id,n]))
  const handles=[...grid.querySelectorAll('[data-glide-in]')]
  for(const handle of handles)handle.classList.toggle('eligible',valid.has(handle.dataset.glideIn))
  grid.classList.add('linking')
  const target=ev=>document.elementsFromPoint(ev.clientX,ev.clientY)
    .map(el=>el.dataset.glideIn??el.dataset.event).map(id=>valid.get(id)).find(Boolean)
  const move=ev=>{
    if(ev.pointerId!==e.pointerId)return
    const rect=grid.getBoundingClientRect(),note=target(ev)
    for(const handle of handles)handle.classList.toggle('hover',handle.dataset.glideIn===note?.id)
    const to=note?anchor(note,false,length,+grid.dataset.top):
      {x:(ev.clientX-rect.left)/rect.width*length*100,y:(ev.clientY-rect.top)/rect.height*pitchRows*baseRowHeight}
    preview.setAttribute('d',linkPath(from,to))
  }
  const listeners=new AbortController(), options={signal:listeners.signal}
  const cancel=()=>{
    listeners.abort()
    grid.classList.remove('linking')
    preview.removeAttribute('d')
    for(const handle of handles)handle.classList.remove('eligible','hover')
    if(grid.hasPointerCapture(e.pointerId))grid.releasePointerCapture(e.pointerId)
  }
  grid.setPointerCapture(e.pointerId)
  grid.addEventListener('pointermove',move,options)
  grid.addEventListener('pointerup',ev=>{
    if(ev.pointerId!==e.pointerId)return
    const note=target(ev)
    cancel()
    if(note) {
      setGlideLink(source,note)
      selectNotes(ui,[note])
      ui.lane='pitch'
      commit()
    }
  },options)
  grid.addEventListener('pointercancel',cancel,options)
  grid.addEventListener('lostpointercapture',cancel,options)
  move(e)
}

function selectRectangle(e,grid,list,p,ui,snap,commit) {
  const point=event=>{
    const bounds=grid.getBoundingClientRect()
    return {x:Math.min(1,Math.max(0,(event.clientX-bounds.left)/bounds.width)),
      y:Math.min(1,Math.max(0,(event.clientY-bounds.top)/bounds.height))}
  }
  const start=point(e),previous=e.shiftKey?selectedNotes(list,ui,p.length):[]
  const marquee=document.createElement('i')
  marquee.className='note-marquee'
  const listener=new AbortController(),options={signal:listener.signal}
  function bounds(event) {
    const end=point(event)
    return [Math.min(start.x,end.x),Math.max(start.x,end.x),Math.min(start.y,end.y),Math.max(start.y,end.y)]
  }
  function move(event) {
    if(event.pointerId!==e.pointerId||Math.hypot(event.clientX-e.clientX,event.clientY-e.clientY)<3)return
    const [left,right,top,bottom]=bounds(event)
    if(!marquee.isConnected)grid.append(marquee)
    Object.assign(marquee.style,{left:left*100+'%',top:top*100+'%',width:(right-left)*100+'%',height:(bottom-top)*100+'%'})
  }
  function finish() {
    listener.abort()
    marquee.remove()
    if(grid.hasPointerCapture(e.pointerId))grid.releasePointerCapture(e.pointerId)
  }
  grid.setPointerCapture(e.pointerId)
  grid.addEventListener('pointermove',move,options)
  grid.addEventListener('pointercancel',finish,options)
  grid.addEventListener('lostpointercapture',finish,options)
  grid.addEventListener('pointerup',event=>{
    if(event.pointerId!==e.pointerId)return
    move(event)
    if(marquee.isConnected) {
      const [left,right,top,bottom]=bounds(event)
      const hits=list.filter(n=>{
        const row=topPitch-n.note
        return n.start<right*p.length&&n.start+n.duration>left*p.length&&row<bottom*pitchRows&&row+1>top*pitchRows
      })
      selectNotes(ui,[...new Set([...previous,...hits])])
    }else{
      selectNotes(ui,previous)
      setNoteCursor(p,ui,Math.floor(start.x*p.length/snap)*snap)
    }
    finish()
    commit()
  },options)
}

function noteCutAt(e,grid,p,ui) {
  const rect=grid.getBoundingClientRect()
  const snap=e.altKey?1/64:gridSize(p,ui)
  return Math.round((e.clientX-rect.left)/rect.width*p.length/snap)*snap
}

export function mountNoteCut(main,p,ui) {
  const grid=main.querySelector('.cutting-notes')
  if(!grid)return
  const marker=grid.querySelector('.note-cut-line'),notes=p.tracks[ui.row].patterns[p.pattern]
  grid.onpointermove=e=>{
    const el=e.target.closest('[data-event]')
    const note=el&&notes.find(n=>n.id===el.dataset.event)
    const at=noteCutAt(e,grid,p,ui)
    marker.hidden=!note||!canSplitNote(note,at,p.length)
    if(!marker.hidden)marker.style.left=at*100/p.length+'%'
  }
  grid.onpointerleave=()=>{marker.hidden=true}
}

// Keep the current gesture local until pointer-up, then commit a single undo entry.
export function editRoll(e,p,ui,preview,commit,notify) {
  const grid=e.target.closest('.score')
  if(!grid || e.button!==0)return
  e.preventDefault()
  const t=p.tracks[ui.row],list=t.patterns[p.pattern]
  const el=e.target.closest('[data-event]')
  const snap=Math.min(p.length,e.altKey?1/64:gridSize(p,ui))
  const old=list.find(n=>n.id===el?.dataset.event)
  if(ui.tool==='splitNote') {
    const at=noteCutAt(e,grid,p,ui)
    if(!old) {
      setNoteCursor(p,ui,at)
      commit()
      return
    }
    const selection=selectedNotes(list,ui,p.length)
    try {
      const pieces=splitNotes(list,selection.includes(old)?selection:[old],at,p.length)
      selectNotes(ui,pieces)
      setNoteCursor(p,ui,at)
      commit()
    }catch(error){notify(error.message)}
    return
  }
  if(e.shiftKey&&old) {
    const selection=selectedNotes(list,ui,p.length)
    if(selection.includes(old))selectNotes(ui,selection.filter(n=>n!==old))
    else selectNotes(ui,[...selection,old])
    commit()
    return
  }
  if(ui.tool==='glide'&&isPolyphonic(t)) {
    const start=list.find(n=>n.id===e.target.dataset.glideOut)
    if(start)return dragGlide(e,grid,list,start,p.length,ui,commit)
    if(e.target.closest('[data-glide-link]'))return
    const note=old??list.find(n=>n.id===e.target.dataset.glideIn)
    selectNotes(ui,note?[note]:[])
    ui.lane='pitch'
    commit()
    return
  }
  if(!old&&(ui.tool==='select'||e.shiftKey))return selectRectangle(e,grid,list,p,ui,snap,commit)
  const point=ev=>{
    const rect=grid.getBoundingClientRect()
    return {step:(ev.clientX-rect.left)/rect.width*p.length,
      note:topPitch-clamp(Math.floor((ev.clientY-rect.top)/rect.height*pitchRows),0,topPitch)}
  }
  const at=x=>clamp(Math.floor(x/snap)*snap,0,p.length-snap)
  const origin=point(e),edge=e.target.closest('[data-note-edge]')?.dataset.noteEdge
  const selection=old&&ui.tool!=='glide'?selectedNotes(list,ui,p.length):[]
  const notes=old?(selection.includes(old)?selection:[old]):[newNote(at(origin.step),snapPitch(ui,origin.note),snap)]
  const primary=old??notes[0]
  const primaryIndex=notes.indexOf(primary)
  const low=Math.min(...notes.map(n=>n.note)),high=Math.max(...notes.map(n=>n.note))
  const occupied=old?occupiedNotePositions(list,notes):null
  const ids=new Set(notes.map(n=>n.id))
  const displays=new Map([...grid.querySelectorAll('[data-event]')].filter(el=>ids.has(el.dataset.event))
    .map(el=>[el.dataset.event,el]))
  if(!old) {
    const ghost=document.createElement('button')
    ghost.append(document.createElement('span'))
    grid.append(ghost)
    displays.set(primary.id,ghost)
  }
  for(const node of grid.querySelectorAll('.event.selected'))node.classList.toggle('selected',ids.has(node.dataset.event))
  grid.classList.add('editing-note')
  let drafts,blocked,lastStep,lastNote
  const move=ev=>{
    if(ev.pointerId!==e.pointerId)return
    const next=point(ev)
    const step=old?Math.round((next.step-origin.step)/snap)*snap:at(next.step)
    const shift=edge||!old?0:next.note-origin.note
    const note=shift?snapPitch(ui,primary.note+shift,primary.note-low,topPitch+primary.note-high)-primary.note:0
    if(step===lastStep&&note===lastNote)return
    lastStep=step
    lastNote=note
    drafts=old?editNoteGroup(notes,edge,step,note,p.length):
      [{...primary,duration:Math.max(1/64,step-primary.start+snap)}]
    blocked=old&&notePositionClash(drafts,occupied)
    for(const draft of drafts) {
      const ghost=displays.get(draft.id)
      ghost.className=`event selected ${draft.slide?'slide':''} ${blocked?'drag-blocked':''}`
      ghost.style.left=draft.start*100/p.length+'%'
      ghost.style.top=`calc(${topPitch-draft.note} * var(--pitch-height))`
      ghost.style.width=Math.min(draft.duration,p.length-draft.start)*100/p.length+'%'
      ghost.querySelector('span').textContent=pitch(draft.note)
    }
  }
  const listener=new AbortController(),options={signal:listener.signal}
  function finish() {
    listener.abort()
    if(grid.hasPointerCapture(e.pointerId))grid.releasePointerCapture(e.pointerId)
  }
  const cancel=()=>{
    finish()
    if(grid.isConnected)commit()
  }
  grid.setPointerCapture(e.pointerId)
  grid.addEventListener('pointermove',move,options)
  grid.addEventListener('pointercancel',cancel,options)
  grid.addEventListener('lostpointercapture',cancel,options)
  grid.addEventListener('pointerup',ev=>{
    if(ev.pointerId!==e.pointerId)return
    move(ev)
    finish()
    const note=drafts[primaryIndex]
    if(ui.tool==='glide') {
      note.slide=!note.slide
      note.glide??=newChordGlide
      ui.lane='pitch'
    }
    if(blocked)notify('A note already has the same pitch and start')
    else if(old) {
      notes.forEach((current,i)=>Object.assign(current,drafts[i]))
      selectNotes(ui,notes,primary)
      preview(t,note.note+note.detune)
    }else if(putNote(list,note)) {
      selectNotes(ui,[note])
      preview(t,note.note+note.detune)
    }else notify(`Maximum ${MAX_MIDI_NOTES} notes per track and pattern`)
    commit()
  },options)
  move(e)
}
