import { automationView } from './lanes.js'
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
export function piano(p,ui,name,model) {
  const t=p.tracks[ui.row], list=t.patterns[p.pattern]
  const base=root(t,ui),top=Math.min(119,base+rows-1)
  const visible=list.filter(s=>s.note>top-rows && s.note<=top && s.start<p.length)
  const selected=visible.find(s=>s.id===ui.note)
  const seq=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('')
  const tool=(id,title)=>`<button data-act="${id}" aria-pressed="${ui.tool===id}">${title}</button>`
  const field=(k,title,min,max,step=1,fallback=0)=>`<label>${title}<input type="number" data-field="${k}" min="${min}" max="${max}" step="${step}" value="${selected[k]??fallback}"></label>`
  const notes=visible.map(s=>{
    const active=s.id===ui.note, w=Math.min(p.length-s.start,s.duration)
    const style='left:'+s.start*100/p.length+'%;width:'+w*100/p.length+'%;top:'+(top-s.note)*18+'px'
    const prev=s.slide && list.find(n=>n.start+n.duration===s.start)
    const path=(steps,from,to)=>{
      const x=100*(s.curve??1)/3
      return `<svg class="gliss" viewBox="0 0 100 1" preserveAspectRatio="none" style="left:${s.start*100/p.length}%;width:${steps*100/p.length}%;top:${(top-from)*18+9}px"><path vector-effect="non-scaling-stroke" d="M0 0 C${x} 0 ${100-x} ${18*(from-to)} 100 ${18*(from-to)}"/></svg>`
    }
    const glide=prev?path(s.glide??.5,prev.note+prev.detune+(prev.bend||0),s.note+s.detune):''
    const bend=s.bend?path(s.duration,s.note+s.detune,s.note+s.detune+s.bend):''
    return `${glide}${bend}
      <button data-event="${s.id}" class="event ${active?'selected':''} ${s.slide?'slide':''}" title="${pitch(s.note)} · ${s.duration}/${p.division} · ${s.velocity}" style="${style}">${pitch(s.note)}<i></i></button>`
  }).join('')
  return `<div class="heading piano-title"><div><h2>Piano roll</h2><small>${name} / ${model}</small></div>
    ${tool('select','Select')}${tool('draw','Draw')}${tool('glide','Glide')}
    <select data-piano="snap" aria-label="Snap">${[8,16,32,64,0].map(d=>`<option value="${d}" ${d===(ui.snap??p.division)?'selected':''}>${d?'Snap 1/'+d:'Free'}</option>`).join('')}</select>
    <select data-piano="scale" aria-label="Scale">${Object.entries(scales).map(([k,[title]])=>`<option value="${k}" ${k===ui.scale?'selected':''}>${title}</option>`).join('')}</select></div>
    <div class="roll scroll" style="--steps:${p.length};--beat:${p.division/4};--snap:${ui.snap===0?1:gridSize(p,ui)}">
      <div class="paper" style="min-width:${p.length*23+64}px">
        <div class="key-label">NOTE<br>AUDITION</div>
        <div class="ticks">${seq(p.length,i=>`<span data-col="${i}">${i%(p.division/4)===0?`<b>${String(1+Math.floor(i/(p.division/4))).padStart(2,'0')}</b>`:''}${i%(p.division/4)+1}</span>`)}</div>
        <div class="ivory">${seq(rows,i=>`<button data-pitch="${top-i}" class="${pitch(top-i).includes('♯')?'black':''}">${pitch(top-i)}</button>`)}</div>
        <div class="score" data-top="${top}">
          ${seq(rows,i=>`<div class="${allowed(ui,top-i)?'':'outside '}${(top-i)%12===0?'tonic':pitch(top-i).includes('♯')?'sharp':''}"></div>`)}
          ${notes}<i id="cursor" hidden></i>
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
    <button title="Accent" data-act="noteAccent" aria-pressed="${selected.accent}">Accent</button>
    <button data-act="duplicate">Duplicate</button><button data-act="delete">×</button>`:
    '<small>Draw a note or select one to edit · Drag its right edge to change duration · Use + / − to change octave</small>'}</div>
    ${selected&&ui.lane==='pitch'?`<div class="note-details">
      ${field('glide','Glide steps',0,8,'any',.5)}${field('curve','S-curve',0,1,.01,1)}${field('bend','End pitch · st',-12,12,.01)}
      <small>Glide from a touching note · Bend changes pitch over this note.</small></div>`:''}
    ${selected&&ui.lane==='expression'?`<div class="note-details">${field('expression','End level',0,1,.01,1)}<small>Each voice fades from its original velocity to the selected fraction.</small></div>`:''}
    <div class="keys-bar"><button data-act="rack">Rack ↗</button><button data-act="clearRow">Clear track</button>
    <button data-act="quantize">Quantize</button><label>Steps <input data-prop="length" type="number" min="1" max="32" value="${p.length}"></label>${keyboard(t,ui)}</div>`
}

// Keep the current gesture local until pointer-up, then commit a single undo entry.
export function editRoll(e,p,ui,preview,commit,notify) {
  const grid=e.target.closest('.score')
  if(!grid || e.button!==0)return
  e.preventDefault()
  const t=p.tracks[ui.row],list=t.patterns[p.pattern]
  const el=e.target.closest('[data-event]')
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
    draft.glide??=.5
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
