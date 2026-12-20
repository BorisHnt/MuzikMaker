import { synths, uid } from './project.js'

const names=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B']
export const pitch=n=>names[n%12]+(Math.floor(n/12)-1)
export const keys='awsedftgyhujk'
export const root=(t,ui)=>ui.octaves[t.id]??synths[t.type][2]
export const newNote=(start,note,duration=1)=>({id:uid(),start,note,duration,velocity:96,detune:0,slide:false,accent:false})
export function putNote(list,s) {
  const duplicate=list.findIndex(n=>s.start===n.start && s.note===n.note && s.id!==n.id)
  if(duplicate>=0)list.splice(duplicate,1)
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
export function piano(p,ui,name,model) {
  const t=p.tracks[ui.row], list=t.patterns[p.pattern]
  const base=root(t,ui),top=Math.min(119,base+rows-1)
  const visible=list.filter(s=>s.note>top-rows && s.note<=top && s.start<p.length)
  const selected=visible.find(s=>s.id===ui.note)
  const seq=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('')
  const tool=(id,title)=>`<button data-act="${id}" aria-pressed="${ui.tool===id}">${title}</button>`
  const field=(k,title,min,max,step=1)=>`<label>${title}<input type="number" data-field="${k}" min="${min}" max="${max}" step="${step}" value="${selected[k]}"></label>`
  const notes=visible.map(s=>{
    const active=s.id===ui.note, w=Math.min(p.length-s.start,s.duration)
    const style='left:'+s.start*100/p.length+'%;width:'+w*100/p.length+'%;top:'+(top-s.note)*18+'px'
    const prev=s.slide && list.find(n=>n.start+n.duration===s.start)
    return `${prev?`<svg class="gliss" style="left:${s.start*100/p.length}%;top:${(top-prev.note)*18+9}px"><path d="M-5 0 C0 0 0 ${18*(prev.note-s.note)} 5 ${18*(prev.note-s.note)}"/></svg>`:''}
      <button data-event="${s.id}" class="event ${active?'selected':''} ${s.slide?'slide':''}" title="${pitch(s.note)} · ${s.duration}/${p.division} · ${s.velocity}" style="${style}">${pitch(s.note)}<i></i></button>`
  }).join('')
  return `<div class="heading piano-title"><div><h2>Piano roll</h2><small>${name} / ${model}</small></div>
    ${tool('select','Select')}${tool('draw','Draw')}${tool('glide','Glide')}
    <select data-prop="division" aria-label="Snap">${[8,16,32].map(d=>`<option value="${d}" ${d===p.division?'selected':''}>Snap 1/${d}</option>`).join('')}</select>
    <label>Length<input data-prop="length" type="number" min="1" max="32" value="${p.length}"></label></div>
    <div class="roll scroll" style="--steps:${p.length};--beat:${p.division/4}">
      <div class="paper" style="min-width:${p.length*23+64}px">
        <div class="key-label">NOTE<br>AUDITION</div>
        <div class="ticks">${seq(p.length,i=>`<span data-col="${i}">${i%(p.division/4)===0?`<b>${String(1+Math.floor(i/(p.division/4))).padStart(2,'0')}</b>`:''}${i%(p.division/4)+1}</span>`)}</div>
        <div class="ivory">${seq(rows,i=>`<button data-pitch="${top-i}" class="${pitch(top-i).includes('♯')?'black':''}">${pitch(top-i)}</button>`)}</div>
        <div class="score" data-top="${top}">
          ${seq(rows,i=>`<div class="${(top-i)%12===0?'tonic':pitch(top-i).includes('♯')?'sharp':''}"></div>`)}
          ${notes}<i id="cursor" hidden></i>
        </div>
        <div class="key-label">VELOCITY<br>127<br>64<br>0</div>
        <div class="velocities">${visible.map(s=>`<input type="range" min="1" max="127" data-velocity="${s.id}" aria-label="Velocity ${pitch(s.note)}" value="${s.velocity}" class="${s===selected?'selected':''}" style="left:${100*s.start/p.length}%;--v:${s.velocity/1.27}%;margin-left:${3+6*visible.filter(n=>n.start===s.start&&n.note<s.note).length}px">`).join('')}</div>
      </div>
    </div>
    <div class="keys-bar"><button data-act="rack">Rack ↗</button><button data-act="clearRow">Clear track</button>${keyboard(t,ui)}</div>
    <div class="note-details">${selected?`<div><h2>${pitch(selected.note)}</h2><small>Step ${selected.start+1} / MIDI</small></div>
    ${field('duration','Duration',1,32)}${field('velocity','Velocity',1,127)}${field('detune','Pitch offset',-1,1,.01)}
    <button data-act="noteSlide" aria-pressed="${selected.slide}">Glide</button>
    <button data-act="noteAccent" aria-pressed="${selected.accent}">Accent</button>
    <button data-act="duplicate">Duplicate</button><button data-act="delete">×</button>`:
    '<small>Draw a note or select one to edit · Drag its right edge to change duration · Use + / − to change octave</small>'}</div>`
}

// Keep the current gesture local until pointer-up, then commit a single undo entry.
export function editRoll(e,p,ui,preview,commit,notify) {
  const grid=e.target.closest('.score')
  if(!grid || e.button!==0)return
  e.preventDefault()
  const t=p.tracks[ui.row],list=t.patterns[p.pattern]
  const el=e.target.closest('[data-event]')
  const rect=grid.getBoundingClientRect(),width=rect.width/p.length
  const x=ev=>Math.max(0,Math.min(p.length-1,Math.floor((ev.clientX-rect.left)/width)))
  const y=ev=>+grid.dataset.top-Math.max(0,Math.min(16,Math.floor((ev.clientY-rect.top)/18)))
  const old=list.find(n=>n.id===el?.dataset.event)
  if(!old && ui.tool==='select'){ui.note=null;commit();return}
  const draft=old?{...old}:newNote(x(e),y(e))
  if(ui.tool==='glide')draft.slide=!draft.slide
  const resize=!old||e.target.tagName==='I'
  const ghost=el||document.createElement('button')
  ghost.className='event selected'
  if(!old)grid.append(ghost)
  const move=ev=>{
    if(resize)draft.duration=Math.max(1,x(ev)-draft.start+1)
    else {
      draft.start=Math.max(0,Math.min(p.length-1,old.start+x(ev)-x(e)))
      draft.note=Math.max(12,Math.min(119,old.note+y(ev)-y(e)))
    }
    ghost.style.left=draft.start*width+'px'
    ghost.style.top=(+grid.dataset.top-draft.note)*18+'px'
    ghost.style.width=Math.min(draft.duration,p.length-draft.start)*width+'px'
    ghost.textContent=pitch(draft.note)
  }
  grid.setPointerCapture(e.pointerId)
  move(e)
  grid.onpointermove=move
  grid.onpointercancel=()=>commit()
  grid.onpointerup=()=>{
    if(old)Object.assign(old,draft)
    if(!putNote(list,old||draft))notify('Maximum 256 notes per track and pattern')
    else {ui.note=draft.id;preview(t,draft.note+draft.detune)}
    commit()
  }
}
