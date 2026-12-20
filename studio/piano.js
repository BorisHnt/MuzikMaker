import { automationView } from './lanes.js'
import { synths, uid } from './project.js'
import { canLinkGlide, curvedProgress, defaultChordGlide, forwardLinks, isPolyphonic, matchVoices,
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
  if(list.length>=256)return false
  list.push(s)
  return true
}

export function keyboard(t,ui) {
  const base=root(t,ui)
  return `<button data-act="lower" title="Octave down" ${base<=12?'disabled':''}>−</button>
    <strong>${pitch(base)}</strong><button data-act="higher" title="Octave up" ${base>=108?'disabled':''}>+</button>
    <div class="keybed">${Array.from(base===108?keys.slice(0,-1):keys,(key,i)=>`<button class="${names[i%12].includes('♯')?'black':''}" data-pitch="${i+base}" title="${pitch(i+base)}">${key}</button>`).join('')}</div>`
}

const rows=17
const scales={all:['Chromatic'],minor:['C minor',0,2,3,5,7,8,10],major:['C major',0,2,4,5,7,9,11],pent:['C pent.',0,3,5,7,10]}
const allowed=(ui,n)=>ui.scale==='all'||scales[ui.scale].includes(n%12)
const gridSize=(p,ui)=>ui.snap===0?1/64:p.division/(ui.snap||p.division)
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
const touchingNotes = (list,start,length,endOf=n=>naturalEnd(n,length)) => list.filter(n=>{
  if(n.start>=length)return false
  const end=endOf(n)
  return touches(end,start)||touches(end,start+length)
}).sort((a,b)=>a.note-b.note)

function rollGlides(list,length) {
  const links=new Map(),groups=new Map(),pitches=new Map()
  const forward=forwardLinks(list)
  const end=n=>{
    const next=forward.get(n.id)
    return next?.start<length?next.start:naturalEnd(n,length)
  }
  for(const n of list)if(n.start<length) {
    if(!groups.has(n.start))groups.set(n.start,[])
    groups.get(n.start).push(n)
  }
  for(const [start,notes] of [...groups].sort(([a],[b])=>a-b)) {
    const sources=notes.some(n=>n.slide)?touchingNotes(list,start,length,end).map(n=>({
      id:n.id,pitch:pitches.get(n.id)??notePitch(n)+(n.bend??0)
    })):[]
    const matches=matchVoices(sources,notes.filter(n=>n.slide).map(n=>({
      id:n.id,pitch:notePitch(n),glideFrom:n.glideFrom
    })))
    for(const n of notes) {
      const from=matches.get(n.id), target=notePitch(n), time=end(n)-n.start
      const glide=n.glide??defaultChordGlide
      if(from)links.set(n.id,from)
      const pitch=from&&time<glide?from.pitch+(target-from.pitch)*curvedProgress(time/glide,n.curve??1):target
      pitches.set(n.id,pitch+(n.bend??0))
    }
  }
  return {links,end}
}

function anchor(note,out,length,top) {
  const bar=Math.min(note.duration,length-note.start)
  const inset=Math.min(.13,bar/3)
  return {x:(note.start+(out?bar-inset:inset))*100,y:(top-note.note)*18+(out?11:7)}
}

function linkPath(from,to) {
  const reach=Math.max(16,Math.abs(to.x-from.x)*.46)
  const lift=Math.abs(to.x-from.x)<32&&Math.abs(to.y-from.y)<8?(Math.min(from.y,to.y)<14?13:-13):0
  return `M${from.x} ${from.y} C${from.x+reach} ${from.y+lift} ${to.x-reach} ${to.y+lift} ${to.x} ${to.y}`
}

function glideDiagram(visible,links,length,top) {
  const notes=new Map(visible.map(n=>[n.id,n]))
  const lines=visible.map(note=>{
    const source=notes.get(links.get(note.id)?.id)
    if(!source)return ''
    const from=anchor(source,true,length,top),to=anchor(note,false,length,top)
    const d=source.start<note.start?linkPath(from,to):
      linkPath(from,{x:length*100,y:from.y})+' '+linkPath({x:0,y:to.y},to)
    return `<g data-glide-link="${note.id}" class="${note.glideFrom?'directed':'automatic'}">
      <title>${pitch(source.note)} → ${pitch(note.note)} · Right-click to remove</title>
      <path class="glide-link-line" vector-effect="non-scaling-stroke" d="${d}"/>
      <path class="glide-link-hit" vector-effect="non-scaling-stroke" d="${d}"/>
    </g>`
  }).join('')
  const handles=visible.flatMap(note=>[false,true].map(out=>{
    const {x,y}=anchor(note,out,length,top),name=out?'out':'in'
    return `<span aria-hidden="true" class="glide-handle glide-${name}" data-glide-${name}="${note.id}"
      title="${pitch(note.note)} · Glide ${out?'out':'in'}" style="left:${x/length}%;top:${y}px"></span>`
  })).join('')
  return `<svg class="glide-links" viewBox="0 0 ${length*100} ${rows*18}" preserveAspectRatio="none">
    ${lines}<path class="glide-draft" vector-effect="non-scaling-stroke"/>
  </svg>${handles}`
}

export function piano(p,ui,name,model) {
  const t=p.tracks[ui.row], list=t.patterns[p.pattern]
  const base=root(t,ui),top=Math.min(119,base+rows-1)
  const visible=list.filter(s=>s.note>top-rows && s.note<=top && s.start<p.length)
  const selected=visible.find(s=>s.id===ui.note)
  const polyphonic=isPolyphonic(t)
  const linkMode=polyphonic&&ui.tool==='glide'
  const glides=polyphonic?rollGlides(list,p.length):null
  const chord=selected&&list.filter(n=>n.start===selected.start)
  const seq=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('')
  const tool=(id,title)=>`<button data-act="${id}" aria-pressed="${ui.tool===id}">${title}</button>`
  const field=(k,title,min,max,step=1,fallback=0)=>`<label>${title}<input type="number" data-field="${k}" min="${min}" max="${max}" step="${step}" value="${selected[k]??fallback}"></label>`
  const notes=visible.map(s=>{
    const active=s.id===ui.note, w=Math.min(p.length-s.start,s.duration)
    const style='left:'+s.start*100/p.length+'%;width:'+w*100/p.length+'%;top:'+(top-s.note)*18+'px'
    const previous=!polyphonic&&s.slide?touchingNotes(list,s.start,p.length).at(-1):null
    const target=notePitch(s),curve=s.curve??1
    const glide=s.glide??defaultChordGlide
    const source=glide>0?(polyphonic?glides.links.get(s.id)?.pitch:previous&&notePitch(previous)+(previous.bend??0)):null
    const from=source??target, duration=glides?glides.end(s)-s.start:Math.min(s.duration,p.length)
    const steps=Math.min(w,s.bend?duration:source==null?0:glide)
    const points=steps>0?seq(17,i=>{
      const time=i/16*steps
      const pitch=source==null?target:from+(target-from)*curvedProgress(Math.min(1,time/glide),curve)
      const bend=(s.bend??0)*curvedProgress(time/duration,curve)
      return `${i?'L':'M'}${i*6.25} ${18*(from-pitch-bend)}`
    }):''
    const path=points?`<svg class="gliss" viewBox="0 0 100 1" preserveAspectRatio="none" style="left:${s.start*100/p.length}%;width:${steps*100/p.length}%;top:${(top-from)*18+9}px"><path vector-effect="non-scaling-stroke" d="${points}"/></svg>`:''
    return `${path}
      <button data-event="${s.id}" class="event ${active?'selected':''} ${s.slide?'slide':''}" title="${pitch(s.note)} · ${s.duration}/${p.division} · ${s.velocity}" style="${style}">${pitch(s.note)}<i></i></button>`
  }).join('')
  return `<div class="heading piano-title"><div><h2>Piano roll</h2><small>${name} / ${model}</small></div>
    ${tool('select','Select')}${tool('draw','Draw')}${tool('glide','Glide')}
    <select data-piano="snap" aria-label="Snap">${[8,16,32,64,0].map(d=>`<option value="${d}" ${d===(ui.snap??p.division)?'selected':''}>${d?'Snap 1/'+d:'Free'}</option>`).join('')}</select>
    <select data-piano="scale" aria-label="Scale">${Object.entries(scales).map(([k,[title]])=>`<option value="${k}" ${k===ui.scale?'selected':''}>${title}</option>`).join('')}</select></div>
    ${linkMode?'<small class="glide-help">Drag from a note’s right dot to another note’s left dot. Right-click a link to remove it.</small>':''}
    <div class="roll scroll" style="--steps:${p.length};--beat:${p.division/4};--snap:${ui.snap===0?1:gridSize(p,ui)}">
      <div class="paper" style="min-width:${p.length*23+64}px">
        <div class="key-label">NOTE<br>AUDITION</div>
        <div class="ticks">${seq(p.length,i=>`<span data-col="${i}">${i%(p.division/4)===0?`<b>${String(1+Math.floor(i/(p.division/4))).padStart(2,'0')}</b>`:''}${i%(p.division/4)+1}</span>`)}</div>
        <div class="ivory">${seq(rows,i=>`<button data-pitch="${top-i}" class="${pitch(top-i).includes('♯')?'black':''}">${pitch(top-i)}</button>`)}</div>
        <div class="score${linkMode?' glide-mode':''}" data-top="${top}">
          ${seq(rows,i=>`<div class="${allowed(ui,top-i)?'':'outside '}${(top-i)%12===0?'tonic':pitch(top-i).includes('♯')?'sharp':''}"></div>`)}
          ${notes}${linkMode?glideDiagram(visible,glides.links,p.length,top):''}<i id="cursor" hidden></i>
        </div>
        ${ui.lane==='automation'?'':`<div class="key-label">${ui.lane==='pitch'?'PITCH':ui.lane==='expression'?'EXPR.':'VELOCITY'}<br>${ui.lane==='pitch'?'+12':ui.lane==='expression'?'100%':'127'}<br>${ui.lane==='pitch'?'0':'·'}<br>${ui.lane==='pitch'?'−12':'0'}</div>
        <div class="velocities">${visible.map(s=>{
          const k=ui.lane==='pitch'?'bend':ui.lane
          const v=s[k]??(k==='expression'?1:0)
          const [min,max,step]=k==='velocity'?[1,127,1]:k==='bend'?[-12,12,.01]:[0,1,.01]
          const position=(v-min)/(max-min)*100
          const start=s.start*100/p.length
          const offset=3+6*visible.filter(n=>n.start===s.start&&n.note<s.note).length
          return `<input type="range" min="${min}" max="${max}" step="${step}" data-velocity="${s.id}" data-attribute="${k}" aria-label="${k} ${pitch(s.note)}" value="${v}" class="${s===selected?'selected':''}" style="left:calc(${start}% + ${offset}px);--v:${position}%">`
        }).join('')}</div>`}
      </div>
    </div>
    <div class="lane-tabs">${[['velocity','Velocity'],['pitch','Pitch / glide'],['expression','Expression'],['automation','Automation']].map(([id,title])=>
      `<button data-act="lane" data-lane-view="${id}" aria-pressed="${ui.lane===id}">${title}</button>`).join('')}
      <button data-auto-act="add" data-scope="${p.pattern}">+ Add lane</button></div>
    ${ui.lane==='automation'?automationView(p,ui,p.pattern):''}
    <div class="note-details">${selected?`<div><h2>${pitch(selected.note)}</h2><small>Step ${+(selected.start+1).toFixed(3)} / MIDI</small></div>
    ${field('duration','Duration',1/64,32,'any')}${field('velocity','Velocity',1,127)}${field('detune','Pitch offset',-1,1,.01)}
    <button data-act="noteSlide" aria-pressed="${selected.slide}">Glide</button>
    ${polyphonic&&chord.length>1?`<button data-act="chordGlide" aria-pressed="${chord.every(n=>n.slide)}">Glide chord</button>`:''}
    <button title="Accent" data-act="noteAccent" aria-pressed="${selected.accent}">Accent</button>
    <button data-act="duplicate">Duplicate</button><button data-act="delete">×</button>`:
    '<small>Draw a note or select one to edit · Drag its right edge to change duration · Use + / − to change octave</small>'}</div>
    ${selected&&ui.lane==='pitch'?`<div class="note-details">
      ${field('glide','Glide steps',0,8,'any',defaultChordGlide)}${field('curve','S-curve',0,1,.01,1)}${field('bend','End pitch · st',-12,12,.01)}
      ${polyphonic&&selected.slide?glideSource(list,selected,p.length,glides.links.get(selected.id)):''}
      ${polyphonic&&selected.slide&&chord.some(n=>n!==selected&&n.slide)?'<button data-act="chordGlideTiming">Apply timing to chord</button>':''}</div>`:''}
    ${selected&&ui.lane==='expression'?`<div class="note-details">${field('expression','End level',0,1,.01,1)}<small>Each voice fades from its original velocity to the selected fraction.</small></div>`:''}
    <div class="keys-bar"><button data-act="rack">Rack ↗</button><button data-act="clearRow">Clear track</button>
    <button data-act="quantize">Quantize</button><label>Steps <input data-prop="length" type="number" min="1" max="32" value="${p.length}"></label>${keyboard(t,ui)}</div>`
}

function glideSource(list,note,length,match) {
  const sources=list.filter(n=>canLinkGlide(n,note,length)).sort((a,b)=>b.start-a.start||a.note-b.note)
  const automatic=match&&list.find(n=>n.id===match.id)
  return `<label>Glide source<select data-glide-source>
    <option value="">${!note.glideFrom&&automatic?'Auto · '+pitch(automatic.note):'Auto'}</option>
    ${sources.map(n=>`<option value="${n.id}" ${n.id===note.glideFrom?'selected':''}>${pitch(n.note)} · Step ${+(n.start+1).toFixed(3)}</option>`).join('')}
    ${note.glideFrom&&!sources.some(n=>n.id===note.glideFrom)?`<option value="${note.glideFrom}" selected>Source unavailable</option>`:''}
  </select></label>`
}

export function unlinkRollGlide(e,p,ui,commit) {
  const link=e.target.closest('[data-glide-link]')
  if(!link)return false
  e.preventDefault()
  const note=p.tracks[ui.row].patterns[p.pattern].find(n=>n.id===link.dataset.glideLink)
  if(note) {
    removeGlideLink(note)
    ui.note=note.id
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
      {x:(ev.clientX-rect.left)/rect.width*length*100,y:ev.clientY-rect.top}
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
      setGlideLink(list,source,note)
      ui.note=note.id
      ui.lane='pitch'
      commit()
    }
  },options)
  grid.addEventListener('pointercancel',cancel,options)
  grid.addEventListener('lostpointercapture',cancel,options)
  move(e)
}

// Keep the current gesture local until pointer-up, then commit a single undo entry.
export function editRoll(e,p,ui,preview,commit,notify) {
  const grid=e.target.closest('.score')
  if(!grid || e.button!==0)return
  e.preventDefault()
  const t=p.tracks[ui.row],list=t.patterns[p.pattern]
  const el=e.target.closest('[data-event]')
  if(ui.tool==='glide'&&isPolyphonic(t)) {
    const start=list.find(n=>n.id===e.target.dataset.glideOut)
    if(start)return dragGlide(e,grid,list,start,p.length,ui,commit)
    if(e.target.closest('[data-glide-link]'))return
    ui.note=el?.dataset.event??e.target.dataset.glideIn??null
    ui.lane='pitch'
    commit()
    return
  }
  const rect=grid.getBoundingClientRect(),width=rect.width/p.length
  const snap=Math.min(p.length,e.altKey?1/64:gridSize(p,ui))
  const x=ev=>Math.max(0,Math.min(p.length-snap,Math.floor((ev.clientX-rect.left)/width/snap)*snap))
  const y=ev=>{
    const n=+grid.dataset.top-Math.max(0,Math.min(16,Math.floor((ev.clientY-rect.top)/18)))
    if(allowed(ui,n))return n
    for(let d=1;d<=3;d++){
      if(n-d>=+grid.dataset.top-16 && allowed(ui,n-d))return n-d
      if(n+d<=+grid.dataset.top && allowed(ui,n+d))return n+d
    }
    return n
  }
  const old=list.find(n=>n.id===el?.dataset.event)
  if(!old && ui.tool==='select'){ui.note=null;commit();return}
  const draft=old?{...old}:newNote(x(e),y(e),snap)
  if(ui.tool==='glide'){
    draft.slide=!draft.slide
    draft.glide??=defaultChordGlide
    ui.lane='pitch'
  }
  const resize=!old||e.target.tagName==='I'
  const ghost=el||document.createElement('button')
  ghost.className='event selected'
  if(!old)grid.append(ghost)
  const move=ev=>{
    if(resize)draft.duration=Math.max(1/64,x(ev)-draft.start+snap)
    else {
      draft.start=Math.max(0,Math.min(p.length-1/64,old.start+x(ev)-x(e)))
      draft.note=ui.scale==='all'?Math.max(12,Math.min(119,old.note+y(ev)-y(e))):y(ev)
    }
    ghost.style.left=draft.start*width+'px'
    ghost.style.top=(+grid.dataset.top-draft.note)*18+'px'
    ghost.style.width=Math.min(draft.duration,p.length-draft.start)*width+'px'
    ghost.textContent=pitch(draft.note)
  }
  grid.setPointerCapture(e.pointerId)
  if(!old)move(e)
  grid.onpointermove=move
  grid.onpointercancel=()=>commit()
  grid.onpointerup=()=>{
    if(old)Object.assign(old,draft)
    if(!putNote(list,old||draft))notify('Maximum 256 notes per track and pattern')
    else {ui.note=draft.id;preview(t,draft.note+draft.detune)}
    commit()
  }
}
