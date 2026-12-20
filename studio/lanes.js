import { curves, interpolate, legalValue, makeLane, span, targets, valueAt } from './automation.js'
import { patternName } from './timeline.js'
import { clamp } from '../dsp/src/core.js'

const colors=['#73d3ba','#bfd598','#b79bde','#ecae69','#8ab8df']
const round=n=>+n.toFixed(5)
const label=k=>k.replace(/([A-Z])/g,' $1')
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const scopeOf=box=>box.dataset.scope==='song'?'song':+box.dataset.scope
const display=(v,s)=>s.labels?s.labels[v-s.min]:
  !s.unit&&s.min===0&&s.max===1?Math.round(v*100)+'%':+v.toFixed(3)+' '+s.unit
const options=(items,selected)=>items.map(([v,title])=>
  `<option value="${v}" ${v===selected?'selected':''}>${title}</option>`).join('')
const selected=(p,ui)=>p.lanes?.find(l=>l.id===ui.laneId)
const field=(key,title,val,min,max,step='any')=>`<label>${title}<input type="number" data-auto="${key}" value="${round(val)}" min="${min}" max="${max}" step="${step}"></label>`

// Draw the same segment functions as the audio renderer. Keep vertical steps exact.
function graph(lane,from,size,selected) {
  const x=at=>5+580*(at-from)/size
  const y=v=>94-84*(v-lane.min)/(lane.max-lane.min)
  const pts=lane.points
  let d='M5 '+y(valueAt(lane,from))
  for(let i=1;i<pts.length;i++) {
    const a=pts[i-1],b=pts[i]
    if(b.at<from||a.at>from+size)continue
    const start=Math.max(from,a.at),end=Math.min(from+size,b.at)
    const n=['bezier','exponential'].includes(a.curve)?24:1
    d+=' L'+x(start)+' '+y(valueAt(lane,start))
    if(a.curve==='step')d+=' H'+x(end)
    for(let j=1;j<=n;j++) {
      const t=start+(end-start)*j/n
      d+=' L'+x(t)+' '+y(interpolate(a,b,(t-a.at)/(b.at-a.at)))
    }
  }
  d+=' L585 '+y(valueAt(lane,from+size))
  return `<path class="area" d="${d} V104 H5 Z"/><path class="line-path" d="${d}"/>`+
    pts.map((pt,i)=>pt.at<from||pt.at>from+size?'':`<circle data-point="${i}" cx="${x(pt.at)}" cy="${y(pt.value)}" r="${i===selected?4.6:3.5}" class="${i===selected?'active':''}"/>`).join('')
}

export function automationView(p,ui,scope) {
  const all=targets(p),song=scope==='song',length=span(p,scope)
  const size=Math.min(length,song&&ui.zoom?ui.zoom*p.division:length)
  const from=song?Math.min(length-size,Math.floor(ui.at/size)*size):0
  const row=ui.row
  const available=[...all].filter(([,v])=>v.row===row||v.row===-1)
  const lanes=(p.lanes||[]).filter(l=>l.scope===scope && available.some(([id])=>id===l.target))
  const lane=lanes.find(l=>l.id===ui.laneId)
  const count=Math.max(1,Math.min(8,Math.ceil(size/(song?p.division:p.division/4))))
  const grid=Array.from({length:count},(_,i)=>`<b>${String(1+Math.floor((from+size*i/count)/(song?p.division:p.division/4))).padStart(2,'0')}</b>`).join('')
  const track=p.tracks[row]
  const title=song?'Song':('Pattern '+patternName(scope))
  return `<section class="automation" data-scope="${scope}" data-from="${from}" data-size="${size}">
    <div class="heading auto-head"><div><h2>Automations</h2><small>${title} / ${escape(track.name)}</small></div>
      <button data-auto-act="add">+ Parameter</button>
      <select aria-label="Automation snap" data-auto="snap">${options([[1,'Snap 1/'+p.division],[.5,'Snap 1/'+p.division*2],[.25,'Snap 1/'+p.division*4],[0,'Free']],ui.autoSnap??1)}</select>
      <button data-auto-act="draw" aria-pressed="${!!ui.drawCurve}">Draw curve</button>
      ${song?`<select data-auto="zoom" aria-label="Timeline range">${options([[0,'View all'],[1,'1 bar'],[4,'4 bars']],ui.zoom||0)}</select>`:''}
    </div>
    ${song?`<div class="auto-source"><label>Track <select data-auto="row">${options(p.tracks.map((t,r)=>[r,escape(t.name)]),row)}</select></label>
      <button data-act="mode" aria-pressed="${p.song}">${p.song?'Song ↻':'Play in song mode'}</button>
      <small>${ui.zoom?'Click the ruler to change the visible range':'Song curves override matching pattern curves'}</small></div>`:''}
    <div class="automation-grid" style="--cells:${count}">
      <div class="auto-ruler"><small>${song?'BAR':'BEAT'}</small><div>${grid}</div></div>
      ${lanes.map((l,i)=>{
        const {key,name,spec}=all.get(l.target),fold=ui.folded.has(l.id)
        return `<div class="auto-lane ${l===lane?'current':''} ${fold?'folded':''} ${l.enabled?'':'disabled'}" data-lane="${l.id}" style="--ink:${colors[i%colors.length]}">
          <div class="auto-label">
            <button data-auto-act="fold" title="${name} / ${label(key)}">${fold?'▸':'▾'} ${label(key)}</button>
            <small>${name}</small>
            <output>${display(valueAt(l,from),spec)}</output>
            <button data-auto-act="read" aria-pressed="${l.enabled}">Read · ${l.enabled?'On':'Off'}</button>
          </div>
          <div class="plot"><svg viewBox="0 0 590 104" preserveAspectRatio="none">${graph(l,from,size,l===lane?ui.point:-1)}</svg></div>
        </div>`
      }).join('')}
      ${!lanes.length?'<button class="empty-automation" data-auto-act="add">+ Add an instrument, effect, channel or master parameter</button>':''}
      <i class="auto-cursor" hidden></i>
    </div>
    ${lane?details(lane,all.get(lane.target),ui,length):''}
    ${lanes.length?'<small>Click to add · Drag to move · Right-click to remove · Alt bypasses snap · The selected point controls the next segment</small>':''}
  </section>`
}

function details(lane,{key,spec},ui,length) {
  const pt=lane.points[ui.point]
  if(!pt)return ''
  const step=spec.step||'any'
  return `<div class="auto-details">
    <strong>Point / ${label(key)}<small>${display(pt.value,spec)}</small></strong>
    ${field('at','Step',pt.at+1,1,Math.max(length,pt.at)+1)}
    ${spec.labels?`<label>Value<select data-auto="value">${options(spec.labels.map((s,i)=>[i+spec.min,s]),pt.value)}</select></label>`:field('value','Value',pt.value,lane.min,lane.max,step)}
    <label>Interpolation<select data-auto="curve" ${spec.step?'disabled':''}>${options(curves.map(c=>[c,c==='bezier'?'Bézier':c]),pt.curve)}</select></label>
    ${field('tension','Tension',pt.tension,0,1,.01)}
    <button data-auto-act="delete" ${lane.points.length<2?'disabled':''}>Delete point</button>
  </div>
  <div class="auto-range">${field('min','Min',lane.min,spec.min,spec.max,step)}${field('max','Max',lane.max,spec.min,spec.max,step)}
    <button data-auto-act="remove">Remove lane</button></div>`
}

export function laneAction(el,p,ui,choose,notify,length=p.length) {
  const box=el.closest('.automation')||el,scope=scopeOf(box)
  const l=el.closest('[data-lane]')?.dataset.lane
  if(l && l!==ui.laneId){ui.laneId=l;ui.point=0}
  const lane=selected(p,ui)
  switch(el.dataset.autoAct) {
    case 'add': {
      const choices=[...targets(p)].filter(([id,v])=>(v.row===ui.row||v.row===-1) &&
        !p.lanes?.some(x=>x.target===id&&x.scope===scope))
      if(!choices.length)return notify('All parameters already have a lane')
      if(p.lanes?.length>=128)return notify('Maximum 128 lanes per project')
      choose('Add automation',choices.map(([id,v])=>[id,v.name+' / '+label(v.key)]),target=>{
        if(scope!=='song')ui.lane='automation'
        const next=makeLane({...p,length},target,scope)
        p.lanes??=[]
        p.lanes.push(next)
        ui.laneId=next.id;ui.point=0
      })
      return
    }
    case 'draw': ui.drawCurve=!ui.drawCurve;break
    case 'read': lane.enabled=!lane.enabled;break
    case 'fold': if(ui.folded.has(l))ui.folded.delete(l);else ui.folded.add(l);break
    case 'remove': p.lanes=p.lanes.filter(x=>x!==lane);ui.laneId=null;break
    case 'delete': if(lane.points.length>1)lane.points.splice(ui.point,1)
      ui.point=Math.min(ui.point,lane.points.length-1);break
  }
}

export function changeLane(el,p,ui) {
  const k=el.dataset.auto,n=+el.value
  if(k==='row'){
    ui.row=n;ui.laneId=null
    requestAnimationFrame(()=>document.querySelector('.clip.focus')?.scrollIntoView({block:'nearest',inline:'nearest'}))
    return
  }
  if(k==='zoom'){ui.zoom=n;return}
  if(k==='snap'){ui.autoSnap=n;return}
  const l=selected(p,ui),pt=l.points[ui.point],spec=targets(p).get(l.target).spec
  if(k==='curve')pt.curve=el.value
  else if(k==='at'){
    const at=clamp(n-1,0,+el.max-1)
    if(!l.points.some(x=>x.at===at))pt.at=at
    l.points.sort((a,b)=>a.at-b.at);ui.point=l.points.indexOf(pt)
  } else if(k==='min'||k==='max'){
    const value=legalValue(spec,n)
    if(k==='min'?value<l.max:value>l.min)l[k]=value
    for(const point of l.points)point.value=clamp(point.value,l.min,l.max)
  } else if(k==='value')pt.value=legalValue(spec,n,l.min,l.max)
  else if(k==='tension')pt.tension=clamp(n,0,1)
}

export function drawLane(e,p,ui,commit,notify) {
  const plot=e.target.closest('.plot')
  if(!plot || e.button!==0)return
  e.preventDefault()
  const lane=p.lanes.find(l=>l.id===plot.closest('[data-lane]').dataset.lane)
  const spec=targets(p).get(lane.target).spec
  const box=plot.closest('.automation'),from=+box.dataset.from,size=+box.dataset.size
  const svg=plot.querySelector('svg'),rect=svg.getBoundingClientRect()
  const points=structuredClone(lane.points)
  const draft={...lane,points}
  let pt=points[e.target.dataset.point],lastAt
  const draw=ui.drawCurve&&!pt
  const move=ev=>{
    const snap=ev.altKey?0:ui.autoSnap??1
    const x=from+size*clamp(((ev.clientX-rect.x)*590/rect.width-5)/580,0,1)
    const at=clamp(snap?Math.round(x/snap)*snap:round(x),from,from+size)
    const y=clamp((94-(ev.clientY-rect.y)*104/rect.height)/84,0,1)
    const value=legalValue(spec,round(lane.min+y*(lane.max-lane.min)),lane.min,lane.max)
    if(draw && lastAt!==undefined) {
      for(let j=points.length-1;j>=0;j--)
        if((points[j].at-lastAt)*(points[j].at-at)<0)points.splice(j,1)
    }
    if(!pt||draw) {
      pt=points.find(a=>a.at===at)
      if(!pt) {
        if(points.length>=256){notify('Maximum 256 points per lane');return}
        pt={at,value,curve:spec.step?'step':'linear',tension:.65}
        points.push(pt)
      }
    }
    if(!points.some(a=>a!==pt&&a.at===at))pt.at=at
    pt.value=value
    lastAt=at
    points.sort((a,b)=>a.at-b.at)
    svg.innerHTML=graph(draft,from,size,points.indexOf(pt))
    plot.parentElement.querySelector('output').textContent=display(value,spec)
  }
  plot.dataset.dragging="true"
  plot.setPointerCapture(e.pointerId)
  if(!pt)move(e)
  plot.onpointermove=move
  plot.onpointercancel=()=>commit()
  plot.onpointerup=()=>{
    if(pt) {
      lane.points=points
      ui.laneId=lane.id;ui.point=points.indexOf(pt)
    }
    commit()
  }
}

export function lanePosition(box,p,position,playing) {
  const scope=scopeOf(box),current=scope==='song'?position%span(p,scope):position%p.length
  const from=+box.dataset.from,size=+box.dataset.size,cursor=box.querySelector('.auto-cursor')
  cursor.hidden=!playing||current<from||current>from+size
  cursor.style.left='calc(171px + (100% - 171px) * '+((current-from)/size)+')'
  for(const row of box.querySelectorAll('[data-lane]')) {
    if(row.querySelector('.plot').dataset.dragging)continue
    const lane=p.lanes.find(l=>l.id===row.dataset.lane)
    if(!lane)continue
    const spec=box.specs.get(lane.target).spec
    row.querySelector('output').textContent=display(valueAt(lane,current),spec)
  }
}
