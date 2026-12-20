import { demo, validate, drums, track, patterns, modules, makeModule, emptyStep } from './project.js'
import { views, format } from './views.js'
import { Audio } from './audio.js'
import { mountRack, refreshPanel, meterRack } from './panels.js'

const $ = s=>document.querySelector(s)
const main = $('main'), dialog = $('dialog')
const key = 'muzikmaker.v1'
const audio = new Audio()
let p = demo(), playing=false, armed=false, position=0, timer
const ui = {view:'sequencer',row:1,step:12,slot:0,open:new Set()}
const undo=[], redo=[]
let last, badSave=false
try {
  const saved = localStorage.getItem(key)
  if(saved) p=validate(JSON.parse(saved))
} catch { badSave=true }
for(const t of p.tracks) for(const fx of t.fx) {
  if(['ferrum','dither-bx8'].includes(fx.type)) ui.open.add(fx.id)
}
last=JSON.stringify(p)

function notify(message) {
  clearTimeout(timer)
  $('#notice').textContent=message
  $('#notice').hidden=false
  timer=setTimeout(()=>$('#notice').hidden=true,3500)
}

function commit(redraw=true,remember=true) {
  const next=JSON.stringify(p)
  if(next!==last) {
    if(remember) {
      undo.push(last)
      if(undo.length>60) undo.shift()
      redo.length=0
    }
    last=next
    audio.send({project:p})
    try {
      localStorage.setItem(key,next)
      $('#save').textContent='Saved locally'
    } catch { $('#save').textContent='Unsaved · use Save as' }
  }
  if(redraw) render()
  else {
    $('#undo').disabled=!undo.length
    $('#redo').disabled=!redo.length
  }
}

function history(from,to) {
  if(!from.length) return
  to.push(last)
  p=JSON.parse(from.pop())
  commit(true,false)
}

function navigate(view) {
  ui.view=view
  render()
  window.scrollTo(0,0)
}

function render() {
  ui.row=Math.min(p.tracks.length-1,ui.row)
  ui.step=Math.min(p.length-1,ui.step)
  ui.slot=Math.min(p.tracks[0].clips.length-1,ui.slot)
  $('#bpm').value=p.bpm.toFixed(1)
  $('#undo').disabled=!undo.length
  $('#redo').disabled=!redo.length
  $('nav').innerHTML=Object.keys(views).map(view=>`<button data-view="${view}" aria-current="${view===ui.view}">${view}</button>`).join('')
  const x = $('.scroll')?.scrollLeft || 0
  main.innerHTML=views[ui.view](p,ui)
  if($('.scroll')) $('.scroll').scrollLeft=x
  if(ui.view==='rack') mountRack(main,p).catch(e=>{console.error(e);notify('Could not load rack artwork')})
  showPosition()
}

let highlighted
function showPosition() {
  const beat = p.division/4, index=Math.floor(position)
  const bar=String(Math.floor(index/(4*beat))+1).padStart(2,'0')
  $('#clock').value=bar+'.'+(Math.floor(index/beat)%4+1)+'.'+(index%beat+1)
  const selector=ui.view==='sequencer'?'[data-col="'+index%p.length+'"]':
    ui.view==='arranger'&&p.song?'[data-slot="'+Math.floor(index/p.length)%p.tracks[0].clips.length+'"]':null
  const current=playing&&selector ? main.querySelector(selector) : null
  if(highlighted!==current) {
    main.querySelectorAll('.playing').forEach(el=>el.classList.remove('playing'))
    if(current) main.querySelectorAll(selector).forEach(el=>el.classList.add('playing'))
    highlighted=current
  }
}

function meter(data) {
  if(ui.view==='rack') meterRack(main,data)
  if(playing) { position=data.position; showPosition() }
  if(ui.view==='mixer') {
    for(const el of main.querySelectorAll('meter')) {
      el.value=Math.max(el.value*.86,el.id==='m-master'?data.master:data.levels[el.id.slice(2)]||0)
    }
  }
}

async function activate() {
  try {
    await audio.start(p,meter,notify)
    $('#audio span').textContent='Audio on'
    $('#audio').classList.add('ready')
    return true
  } catch(e) { notify('Audio unavailable · '+e.message); return false }
}
function transport(play,reset=false) {
  playing=play
  if(reset) {
    position=0; armed=false
    meterRack(main,{levels:{}})
    main.querySelectorAll('meter').forEach(el=>el.value=0)
  }
  audio.send({play,reset})
  $('#play').classList.toggle('running',play)
  $('#play').setAttribute('aria-label',play?'Pause':'Play')
  $('#record').setAttribute('aria-pressed',armed)
  showPosition()
}
async function togglePlay() {
  if(playing) transport(false)
  else if(await activate()) transport(true)
}

async function tap(r) {
  const t=p.tracks[r]
  if(!t || !await activate()) return
  audio.send({tap:t.id})
  if(armed && playing) {
    ui.row=r
    ui.step=Math.round(position)%p.length
    t.patterns[p.pattern][ui.step].on=true
    commit()
  }
  main.querySelector('[data-row="'+r+'"] [data-act=tap]')?.animate([{background:drums[t.type][1],color:'#121617'},{}],180)
}
$('#audio').onclick=activate
$('#play').onclick=togglePlay
$('#stop').onclick=()=>transport(false,true)
$('#record').onclick=async()=>{
  if(!armed && !await activate()) return
  armed=!armed
  if(armed) {
    p.song=false
    commit()
    notify('Recording pattern '+patterns[p.pattern]+' · Tap a drum or press 1–9')
  }
  transport(armed||playing)
}
$('#bpm').onchange=e=>{
  p.bpm=Math.round(10*Math.min(240,Math.max(40,Number(e.target.value)||p.bpm)))/10
  e.target.value=p.bpm.toFixed(1)
  commit(false)
}
$('#undo').onclick=()=>history(undo,redo)
$('#redo').onclick=()=>history(redo,undo)
$('nav').onclick=e=>{ if(e.target.dataset.view) navigate(e.target.dataset.view) }

function choose(title,items,pick) {
  dialog.querySelector('h2').textContent=title
  const section=dialog.querySelector('section')
  section.replaceChildren()
  for(const [id,title] of items) {
    const button=document.createElement('button')
    button.textContent=title
    button.onclick=()=>{dialog.close();pick(id);commit()}
    section.append(button)
  }
  dialog.showModal()
}

const rowIndex=el=>Number(el.closest('[data-row]')?.dataset.row??ui.row)
const fxIndex=el=>Number(el.closest('[data-fx]')?.dataset.fx)
function selectStep(el,toggle) {
  ui.row=rowIndex(el)
  ui.step=Number(el.dataset.step)
  const t=p.tracks[ui.row], s=t.patterns[p.pattern][ui.step]
  if(toggle) {
    s.on=!s.on
    if(s.on && !playing) tap(ui.row)
  }
  commit()
  main.querySelector('[data-row="'+ui.row+'"] [data-step="'+ui.step+'"]').focus({preventScroll:true})
}
main.oncontextmenu=e=>{
  const module=e.target.closest('.module')
  if(module) {e.preventDefault();module.querySelector('.more').click();return}
  const pad=e.target.closest('[data-step]')
  if(pad) {e.preventDefault(); selectStep(pad,false)}
}
main.onclick=e=>{
  const el=e.target.closest('button')
  if(!el) return
  const {act,step,pattern,assign,clip}=el.dataset
  const r=rowIndex(el), index=fxIndex(el)
  const t=p.tracks[r], fx=t?.fx[index]
  const list=fx?t.fx:p.tracks, i=fx?index:r
  const s=t?.patterns[p.pattern][ui.step]
  if(step!==undefined) return selectStep(el,!e.shiftKey)
  if(pattern!==undefined) {p.pattern=Number(pattern); p.song=false}
  if(clip!==undefined) { ui.slot=Number(clip); ui.row=r; if(t.clips[ui.slot]<0)t.clips[ui.slot]=p.pattern }
  if(assign!==undefined) t.clips[ui.slot]=Number(assign)
  switch(act) {
    case 'tools': ui.tools=ui.tools===(fx||t).id ? null : (fx||t).id; break
    case 'switch': {
      const {key,value}=el.dataset
      const params=(fx||t).params
      params[key]=value===undefined?Number(!params[key]):Number(value)
      break
    }
    case 'tap': return tap(r)
    case 'mute': case 'solo': t[act]=!t[act]; break
    case 'toggle': s.on=!s.on; break
    case 'accent': s.accent=!s.accent; s.on=true; break
    case 'mode': p.song=!p.song; if(p.song) {armed=false;transport(playing)} break
    case 'clear': for(const row of p.tracks) row.patterns[p.pattern]=Array.from({length:32},emptyStep); break
    case 'copy': return choose('Copy pattern to',patterns.map((a,i)=>[i,'Pattern '+a]).filter(([i])=>i!==p.pattern),i=>{
      for(const row of p.tracks) row.patterns[i]=structuredClone(row.patterns[p.pattern])
      p.pattern=i
    })
    case 'add':
      if(p.tracks.length>=16) return notify('Maximum 16 tracks')
      return choose('Add drum',Object.keys(drums).map(id=>[id,drums[id][0]+' / '+modules.get(id).name]),id=>{
        p.tracks.push(track(id,p.tracks[0].clips.length))
        ui.row=p.tracks.length-1
        requestAnimationFrame(()=>main.querySelector('[data-row="'+ui.row+'"]')?.scrollIntoView({block:'nearest'}))
      })
    case 'fx':
      if(t.fx.length>=8) return notify('Maximum 8 effects per track')
      return choose('Add effect',[...modules.values()].filter(m=>m.kind==='effect'&&(p.tracks.length>1||m.id!=='pulse-sc1')).map(m=>[m.id,m.name]),id=>{
        const f=makeModule(id)
        if(id==='pulse-sc1') f.source=p.tracks.find(x=>x!==t).id
        t.fx.push(f); ui.open.add(f.id)
      })
    case 'fold': if(ui.open.has(fx.id))ui.open.delete(fx.id);else ui.open.add(fx.id); break
    case 'bypass': fx.params.bypass=1-fx.params.bypass; break
    case 'rename': t.name=prompt('Track name',t.name)?.trim().slice(0,24)||t.name; break
    case 'remove':
      if(!fx && list.length===1)return notify('Keep at least one instrument')
      list.splice(i,1)
      if(!fx) for(const row of p.tracks) row.fx=row.fx.filter(f=>f.source!==t.id)
      break
    case 'up':case 'down': {
      const current=p.tracks[ui.row]
      list.splice(i+(act==='up'?-1:1),0,list.splice(i,1)[0])
      ui.row=p.tracks.indexOf(current)
      break
    }
    case 'bar':
      if(t.clips.length>=64) return notify('Maximum 64 slots')
      for(const row of p.tracks)row.clips.push(-1)
      ui.slot=t.clips.length-1
      requestAnimationFrame(()=>$('.scroll').scrollLeft=$('.scroll').scrollWidth)
      break
    case 'shorten': if(t.clips.length>1)for(const row of p.tracks)row.clips.pop(); break
    case 'edit':
      if(t.clips[ui.slot]<0) return notify('Assign a pattern first')
      p.pattern=t.clips[ui.slot]; p.song=false; ui.view='sequencer'; break
    case 'rack': ui.row=r; if(fx)ui.open.add(fx.id); navigate('rack')
      return main.querySelector('[data-row="'+r+'"]').scrollIntoView({block:'center'})
    case 'mix': return navigate('mixer')
  }
  commit()
}

function setSlider(el) {
  const r=rowIndex(el), t=p.tracks[r], u=t?.fx[fxIndex(el)]||t
  const {param,mix}=el.dataset, value=Number(el.value)
  if(param) {
    const spec=modules.get(u.type).parameters[param]
    u.params[param]=value
    const module=el.closest('.module')
    const extra=module.querySelector('.params [data-param="'+param+'"]')
    if(extra) {
      extra.value=value
      if(extra.nextElementSibling)extra.nextElementSibling.textContent=format(value,spec)
    }
    refreshPanel(module,u)
  } else if(mix) {
    if(t) t[mix]=value
    else p.master=value
    el.nextElementSibling.textContent=mix==='gain'?value+' dB':Math.round(value*100)
  }
  audio.send({project:p})
}
main.oninput=e=>{ if(e.target.type==='range') setSlider(e.target) }
main.ondblclick=e=>{
  const el=e.target
  if(el.type!=='range') return
  const t=p.tracks[rowIndex(el)], u=t?.fx[fxIndex(el)]||t
  el.value=el.dataset.param ? modules.get(u.type).preset[el.dataset.param] : t?0:-3
  setSlider(el); commit(false)
}
main.onchange=e=>{
  const el=e.target, {prop,note,param,source}=el.dataset
  const val=Math.max(Number(el.min||0),Math.min(Number(el.max||Infinity),Math.round(Number(el.value))))
  if(prop) p[prop]=val
  if(note) p.tracks[ui.row].patterns[p.pattern][ui.step][note]=val
  if(source!==undefined) {
    p.tracks[rowIndex(el)].fx[fxIndex(el)].source=el.value
    commit(); return
  }
  if(param && el.tagName==='SELECT') setSlider(el)
  if(note || prop==='swing') el.value=val
  if(note) {
    const pad=main.querySelector('.pad.focus')
    const s=p.tracks[ui.row].patterns[p.pattern][ui.step]
    if(s.on) {
      pad.querySelector('i').style.width=s.velocity/127*78+'%'
      pad.querySelector('b')?.remove()
      if(s.probability<100||s.ratchet>1||s.accent) pad.append(document.createElement('b'))
    }
  }
  commit(prop==='length'||prop==='division')
}
document.addEventListener('keydown',e=>{
  if(dialog.open||['INPUT','SELECT'].includes(e.target.tagName)||e.repeat) return
  if(e.ctrlKey||e.metaKey) {
    if(e.key.toLowerCase()==='z') {e.preventDefault(); (e.shiftKey?$('#redo'):$('#undo')).click()}
    return
  }
  if(e.code==='Space'){e.preventDefault();togglePlay()}
  if(e.key==='Escape') transport(false,true)
  if(/^[1-9]$/.test(e.key)) tap(Number(e.key)-1)
})

function download(content,filename,type) {
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([content],{type}))
  a.download=filename
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
$('#download').onclick=()=>download(last,'MuzikMaker.json','application/json')
$('#load').onclick=()=>$('#file').click()
$('#file').onchange=async e=>{
  const file=e.target.files[0]
  if(!file) return
  try {
    if(file.size>2000000) throw Error()
    const next=validate(JSON.parse(await file.text()))
    transport(false,true)
    p=next; commit()
  } catch { notify('Unable to open this project · Check the JSON file') }
  e.target.value=''
}
$('#wav').onclick=()=>{
  const worker=new Worker(new URL('./export.js',import.meta.url),{type:'module'})
  const done=()=>{worker.terminate();$('#wav').disabled=false;$('#wav').textContent='Export WAV'}
  $('#wav').disabled=true;$('#wav').textContent='Rendering…'
  worker.onmessage=({data})=>{
    if(data.error) notify(data.error)
    else download(data,'MuzikMaker.wav','audio/wav')
    done()
  }
  worker.onerror=()=>{notify('WAV render failed');done()}
  worker.postMessage(p)
}
render()
if(badSave)notify('Local project unavailable · Demo loaded')
