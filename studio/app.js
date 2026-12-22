import { applyNexusAlgorithm, applyNexusPreset } from './nexus.js'
import { compileNexusGraph, graphKeys } from '../dsp/src/instruments/nexus-graph.js'
import { applyAtlasPreset, atlasScene } from './atlas.js'
import { replaceInstrument } from './replace-instrument.js'
import { applyPulsePreset } from './pulse.js'
import { harmonicKeys } from '../dsp/src/instruments/pulse-parameters.js'
import { connectMCP } from './mcp-client.js'
import { editProject as remoteEdit, projectInfo, catalogInfo, readAutomation, revision } from './mcp-commands.js'
import { bindTimeline } from './arrange-controls.js'
import { byId, endOf, localStep, MAX_MIDI_NOTES, MAX_PATTERNS, midiPeriod, patternCount, patternName, patternSpan, upgrade } from './timeline.js'
import { editing, selectPattern, demo, validate, instruments, isSynth, synths, track, modules, makeModule, emptyStep, uid, MAX_PROJECT_TITLE, MAX_TRACKS } from './project.js'
import { views, format } from './views.js'
import { keys, root, newNote, putNote, editRoll, mountNoteCut, quantize, unlinkRollGlide } from './piano.js'
import { defaultChordGlide, glideSources, isPolyphonic, millisPerStep, newChordGlide, removeNote, renewNoteIds, replaceGlideSources, setGlideLink } from './voice-leading.js'
import { currentGenome, genetics, loadGenome, saveGenome, applyPad } from './genome.js'
import { targets } from './automation.js'
import { changeLane, drawLane, laneAction, lanePosition } from './lanes.js'
import { bindEffectOrder, moveEffect } from './fx-order.js'
import { PerformanceLog, performanceSnapshot } from './performance-log.js'
import { AudioMonitor } from './audio-monitor.js'
import { Audio } from './audio.js'
import { readAudioSettings, saveAudioSettings, latencyMs, validLatencyMs, validBufferMs, performanceOptions } from './settings.js'
import { setMidiCycle } from './clips.js'
import { mountPianoViewport, revealPianoPitch, savePianoScroll } from './piano-viewport.js'
import { captureNotes, deleteSelectedNotes, noteCursor, pasteNotes, selectedNotes, selectNotes,
  setNoteCursor, splitNotes } from './piano-selection.js'
import { mountRack, refreshPanel, meterRack } from './panels.js'

const $ = s=>document.querySelector(s)
const main = $('main'), dialog = $('dialog'), titleInput = $('#project-title')
const key = 'muzikmaker.v1'
const viewKey = 'muzikmaker.view'
let audioStorage
try {audioStorage=window.localStorage}catch{}
const initialAudioSettings=readAudioSettings(window.location.search,audioStorage)
const audio = new Audio(latencyMs(initialAudioSettings))
const audioMonitor=new AudioMonitor(audio)
let audioReconfiguring=false
let p = upgrade(demo()), playing=false, armed=false, position=0, elapsed=0, timer
p.arrangement.sections=['Intro','Groove','Break','Drop'].map((name,i)=>({name,start:i*p.division}))
const ui = {audioSettings:initialAudioSettings,audioDraft:{...initialAudioSettings},view:restoreStudioView(),row:1,step:12,open:new Set(),tool:'draw',octaves:{},folded:new Set(),lane:'velocity',scale:'all',snap:null}
const editProject=()=>editing(p,ui)
const undo=[], redo=[]
let pendingSeek
const timeline=bindTimeline(main,ui,()=>p,commit,notify,at=>{
  if(!p.song){p.song=true;armed=false;$('#record').setAttribute('aria-pressed',false)}
  position=elapsed=at
  commit(false)
  if(playing)audio.send({seek:at})
  else pendingSeek=at
  showPosition()
},()=>position)
const cancelEffectDrag=bindEffectOrder(main,()=>p,commit)
let last, badSave=false
try {
  const saved = localStorage.getItem(key)
  if(saved) p=upgrade(validate(JSON.parse(saved)))
} catch { badSave=true }
for(const t of p.tracks) for(const fx of t.fx) {
  if(['ferrum','dither-bx8'].includes(fx.type)) ui.open.add(fx.id)
}
last=JSON.stringify(p)
titleInput.maxLength=MAX_PROJECT_TITLE
titleInput.value=p.title??''

function notify(message) {
  clearTimeout(timer)
  $('#notice').textContent=message
  $('#notice').hidden=false
  timer=setTimeout(()=>$('#notice').hidden=true,3500)
}

function commit(redraw=true,remember=true,{updateAudio=true}={}) {
  if(!p.song)pendingSeek=undefined
  else if(pendingSeek>=p.arrangement.length)position=elapsed=pendingSeek=0
  const next=JSON.stringify(p)
  if(next!==last) {
    if(remember) {
      undo.push(last)
      if(undo.length>60) undo.shift()
      redo.length=0
    }
    last=next
    if(updateAudio)audio.send({project:p})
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

function saveProjectTitle() {
  if(titleInput.value===(p.title??''))return
  const title=titleInput.value.replace(/[\u0000-\u001f\u007f]/g,'').trim()
  titleInput.value=title
  if(title===(p.title??''))return
  if(title)p.title=title
  else delete p.title
  commit(false,true,{updateAudio:false})
}
titleInput.addEventListener('change',saveProjectTitle)
window.addEventListener('pagehide',saveProjectTitle)

function history(from,to) {
  if(!from.length) return
  stopChord()
  to.push(last)
  p=JSON.parse(from.pop())
  titleInput.value=p.title??''
  commit(true,false)
}

function restoreStudioView() {
  try {
    const view=sessionStorage.getItem(viewKey)
    if(Object.hasOwn(views,view))return view
  } catch {}
  return 'sequencer'
}

function setStudioView(view) {
  ui.view=view
  try { sessionStorage.setItem(viewKey,view) } catch {}
  audio.send({rackMeters:view==='rack'})
}

function navigate(view) {
  stopChord()
  setStudioView(view)
  if(view==='arranger'&&!p.song) {
    armed=false
    $('#record').setAttribute('aria-pressed',false)
    p.song=true
    commit(false,false)
  }
  render()
  window.scrollTo(0,0)
}

const panelDetails=new Set()
let chromaObserver,visibleChroma=[]
function observeChroma() {
  chromaObserver?.disconnect()
  const panels=[...main.querySelectorAll('.panel[data-type="chroma-v2"][data-open="true"]')]
  const send=ids=>{
    visibleChroma=ids
    audio.send({chromaAnalyzer:ids})
  }
  if(!panels.length){if(visibleChroma.length)send([]);return}
  const visible=new Set()
  chromaObserver=new IntersectionObserver(entries=>{
    for(const entry of entries) {
      const id=entry.target.dataset.unit
      if(entry.isIntersecting&&entry.target.isConnected)visible.add(id)
      else visible.delete(id)
    }
    send([...visible])
  })
  for(const panel of panels)chromaObserver.observe(panel)
}
function render() {
  cancelEffectDrag()
  ui.row=Math.min(p.tracks.length-1,ui.row)
  timeline.beforeRender()
  $('#studio').classList.toggle('expanded',ui.view==='arranger'&&ui.wide)
  ui.step=Math.min(editProject().length-1,ui.step)
  $('#bpm').value=p.bpm.toFixed(1)
  $('#undo').disabled=!undo.length
  $('#redo').disabled=!redo.length
  $('nav').innerHTML=Object.keys(views).map(view=>`<button data-view="${view}" aria-current="${view===ui.view}">${view}</button>`).join('')
  savePianoScroll(main,ui)
  const scrolls=[...main.querySelectorAll('.scroll:not(.roll)')].map(el=>[el.scrollLeft,el.scrollTop])
  highlighted=null
  main.innerHTML=views[ui.view](p,ui)
  lightKeys()
  main.querySelectorAll('.scroll:not(.roll)').forEach((el,i)=>{
    if(scrolls[i]) [el.scrollLeft,el.scrollTop]=scrolls[i]
  })
  timeline.mount()
  mountPianoViewport(main,ui)
  mountNoteCut(main,editProject(),ui)
  for(const box of main.querySelectorAll('.automation'))box.specs=targets(p)
  if(ui.view==='rack')mountRack(main,p,panelDetails,{
    commit:()=>commit(false),preview:()=>audio.send({project:p}),
    undo:()=>history(undo,redo),hasUndo:()=>undo.length>0,bpm:()=>p.bpm,notify
  }).catch(e=>{console.error(e);notify('Could not load rack artwork')})
  observeChroma()
  if(ui.view==='settings')refreshSettings()
  showPosition()
}

let highlighted
function showPosition() {
  const beat = p.division/4, index=Math.floor(position)
  const bar=String(Math.floor(index/(4*beat))+1).padStart(2,'0')
  $('#clock').value=bar+'.'+(Math.floor(index/beat)%4+1)+'.'+(index%beat+1)
  const score=editProject()
  const active=p.song&&p.tracks[ui.row].clips.find(c=>c.start<=index&&endOf(c)>index)
  const clipPlaying=!p.song||active?.pattern===score.pattern
  const local=active?localStep(active,position):position%score.length
  if(ui.view==='arranger')timeline.cursor(p.song?position:ui.at,playing&&p.song)
  for(const box of main.querySelectorAll('.automation')) {
    const song=box.dataset.scope==='song'
    lanePosition(box,score,song?position:local,playing&&(song?p.song:clipPlaying))
  }
  const cursor=$('#cursor')
  if(cursor) {
    cursor.hidden=!playing||!clipPlaying
    cursor.style.left=local*100/score.length+'%'
  }
  const selector=clipPlaying?'[data-col="'+Math.floor(local)+'"]':''
  if(playing && highlighted===selector)return
  main.querySelectorAll('.playing').forEach(el=>el.classList.remove('playing'))
  if(playing && selector)main.querySelectorAll(selector).forEach(el=>el.classList.add('playing'))
  highlighted=playing?selector:null
}

let lastMeter, lastMeterAt=0, lastAudioDiagnostics=0, lastPerformance=null, lastPerformanceAt=0
const performanceLog=new PerformanceLog()
function capturePerformance(){
  let heap
  try{heap=globalThis.performance?.memory}catch{}
  return performanceSnapshot({audio:audio.diagnostics(),active:audio.context?.state==='running',
    playing,position,settings:ui.audioSettings,performance:lastPerformance,performanceAt:lastPerformanceAt,heap})
}
setInterval(()=>performanceLog.append(capturePerformance()),1000)
function showAudioDiagnostics() {
  const d=audio.diagnostics()
  if(ui.view==='settings')refreshSettings()
  if(!d)return
  const ms=n=>n===null?'unavailable':n.toFixed(1)+' ms'
  $('#audio').title='Audio · requested '+ms(d.requestedMs)+' · engine '+ms(d.baseMs)+
    ' · output '+ms(d.outputMs)+' · '+d.sampleRate+' Hz · underruns: '+(d.underruns??'unavailable')
}
function meter(data) {
  if(data.performance){lastPerformance=data.performance;lastPerformanceAt=Date.now()}
  if(data.performanceOnly){if(ui.view==='settings')refreshSettings();return}
  lastMeter={levels:data.levels,master:data.master}
  lastMeterAt=Date.now()
  if(lastMeterAt-lastAudioDiagnostics>=1000) {
    lastAudioDiagnostics=lastMeterAt
    showAudioDiagnostics()
  }
  if(ui.view==='rack') meterRack(main,data)
  if(playing) { position=data.position; elapsed=data.elapsed; showPosition() }
  if(ui.view==='arranger')for(const el of main.querySelectorAll('[data-level]'))
    el.style.transform='scaleX('+Math.min(1,data.levels[el.dataset.level]||0)+')'
  if(ui.view==='mixer') {
    for(const el of main.querySelectorAll('meter')) {
      el.value=Math.max(el.value*.86,el.id==='m-master'?data.master:data.levels[el.id.slice(2)]||0)
    }
  }
}

async function activate(restart=false) {
  if(audioReconfiguring&&!restart)return false
  try {
    const starting=audio.start(p,meter,notify)
    if(ui.view==='settings')refreshSettings()
    await starting
    if(audioReconfiguring&&!restart)return false
    audio.configurePerformance(performanceOptions(ui.audioSettings))
    audio.send({rackMeters:ui.view==='rack',chromaAnalyzer:visibleChroma})
    $('#audio span').textContent='Audio on'
    $('#audio').classList.add('ready')
    showAudioDiagnostics()
    return true
  } catch(e) {
    $('#audio span').textContent='Audio off'
    $('#audio').classList.remove('ready')
    notify('Audio unavailable · '+e.message); return false
  }
  finally {if(ui.view==='settings')refreshSettings()}
}
function refreshSettings() {
  const form=$('#audio-settings')
  if(!form)return
  const d=audio.diagnostics()
  const text=(key,value)=>{
    const el=main.querySelector('[data-setting-metric="'+key+'"]')
    if(el)el.textContent=value
  }
  const ms=n=>Number.isFinite(n)?n.toFixed(1)+' ms':'Unavailable'
  text('state',audioReconfiguring?'Restarting':audio.context?.state==='running'?'Audio on':'Audio off')
  text('requested',ms(d?.requestedMs??latencyMs(ui.audioSettings)))
  text('base',ms(d?.baseMs))
  text('output',ms(d?.outputMs))
  text('sampleRate',Number.isFinite(d?.sampleRate)?d.sampleRate.toLocaleString('en-US')+' Hz':'Unavailable')
  text('underruns',d?.underruns??'Unavailable')
  text('underrunMs',ms(d?.underrunMs))
  const custom=form.elements.customLatency
  custom.disabled=form.elements.latencyProfile.value!=='custom'
  const ring=form.elements.bufferMs
  ring.disabled=!form.elements.rolling.checked
  const changed=JSON.stringify(ui.audioDraft)!==JSON.stringify(ui.audioSettings)||new URLSearchParams(window.location.search).has('audioLatency')
  const busy=audioReconfiguring||!!audio.starting
  const valid=(custom.disabled||validLatencyMs(custom.valueAsNumber))&&(ring.disabled||validBufferMs(ring.valueAsNumber))
  form.querySelector('button[type=submit]').disabled=busy||playing||armed||!valid||!changed
  const status=$('#settings-status')
  status.textContent=busy?'Restarting audio…':playing||armed?'Pause playback and disarm recording to apply.':!valid?'Enter a valid whole number for latency or rolling buffer.':changed?'Apply the profile. The audio engine will restart if active.':'Profile applied.'
  main.querySelector('[data-settings-active]').textContent=latencyMs(ui.audioSettings)+' ms requested'
  text('monitor',audio.monitorEnabled?'Capturing locally':'Off')
  const monitorToggle=$('#audio-monitor-toggle')
  if(monitorToggle){monitorToggle.textContent=audio.monitorEnabled?'Stop & clear':'Enable';monitorToggle.disabled=audio.context?.state!=='running'}
  const perf=lastPerformance,profile=perf?.profile
  text('mode',perf?.mode??(ui.audioSettings.rolling?'Rolling ready':'Direct'))
  text('ringFill',ms(perf?.fillMs));text('ringTarget',ms(perf?.targetMs))
  text('ringUnderruns',perf?.underruns??'—');text('ringGap',ms(perf?.underrunMs))
  text('dspLoad',Number.isFinite(profile?.load)?profile.load.toFixed(1)+'%':'Unavailable')
  text('dspPeak',ms(profile?.peakMs));text('overBudget',profile?.overBudget??'—')
  text('sleeping',perf?.sleeping??'—')
  const fill=main.querySelector('.settings-fill')
  const percent=perf?.targetMs?Math.round(Math.min(1,perf.fillMs/perf.targetMs)*100):0
  fill.setAttribute('aria-valuenow',percent)
  fill.firstElementChild.style.width=percent+'%'
  const rows=$('#dsp-profile-rows')
  rows.replaceChildren()
  if(profile?.units?.length) {
    const totals=new Map()
    for(const unit of profile.units)if(unit.track!=='master'){
      const total=totals.get(unit.track)??{id:'total:'+unit.track,track:unit.track,type:'track total',ms:0,load:0}
      total.ms+=unit.ms;total.load+=unit.load;totals.set(unit.track,total)
    }
    for(const unit of [...totals.values(),...profile.units].sort((a,b)=>b.load-a.load)){
      const tr=document.createElement('tr')
      const track=p.tracks.find(t=>t.id===unit.track)
      const title=unit.id==='master'?'Master / '+unit.type:(track?.name??unit.track)+' / '+unit.type
      for(const value of [title,unit.ms.toFixed(3)+' ms',unit.load.toFixed(1)+'%']){
        const td=document.createElement('td');td.textContent=value;tr.append(td)
      }
      rows.append(tr)
    }
  }else{
    const tr=document.createElement('tr'),td=document.createElement('td')
    td.colSpan=3;td.textContent=profile?.available===false?'Direct worklet timer unavailable; rolling worker profiling is supported.':'Enable the profiler and play audio.'
    tr.append(td);rows.append(tr)
  }
}

function readSettingsDraft() {
  const form=$('#audio-settings')
  if(!form)return
  const custom=form.elements.customLatency
  ui.audioDraft={profile:form.elements.latencyProfile.value,
    customMs:validLatencyMs(custom.valueAsNumber)?custom.valueAsNumber:ui.audioDraft.customMs,
    rolling:form.elements.rolling.checked,
    bufferMs:validBufferMs(form.elements.bufferMs.valueAsNumber)?form.elements.bufferMs.valueAsNumber:ui.audioDraft.bufferMs,
    profileCpu:form.elements.profileCpu.checked,sleep:form.elements.sleep.checked}
  refreshSettings()
}

async function setAudioMonitor(action){
  const value=await audioMonitor.monitor({action})
  if(action!=='status'){notify(value.enabled?'Audio monitor · Capturing Master locally':'Audio monitor · Stopped and cleared');if(ui.view==='settings')refreshSettings()}
  return value
}
main.addEventListener('click',async e=>{
  if(e.target.id!=='audio-monitor-toggle')return
  const button=e.target;button.disabled=true
  try{await setAudioMonitor(audio.monitorEnabled?'stop':'start')}
  catch(error){notify(error.message);refreshSettings()}
})
main.addEventListener('input',e=>{
  if(e.target.closest('#audio-settings'))readSettingsDraft()
})
main.addEventListener('change',e=>{
  if(e.target.closest('#audio-settings'))readSettingsDraft()
})
main.addEventListener('submit',async e=>{
  if(e.target.id!=='audio-settings')return
  e.preventDefault()
  if(playing||armed||audioReconfiguring||audio.starting)return
  readSettingsDraft()
  const form=e.target
  if(!form.reportValidity()||!form.elements.customLatency.disabled&&!validLatencyMs(form.elements.customLatency.valueAsNumber)||!form.elements.bufferMs.disabled&&!validBufferMs(form.elements.bufferMs.valueAsNumber))return
  const next={...ui.audioDraft}, previous=ui.audioSettings
  const restart=latencyMs(next)!==audio.preferredMs
  const wasActive=audio.context?.state==='running'
  audioReconfiguring=true
  refreshSettings()
  try {
    if(restart) {
      stopAudition()
      releaseKeys()
      lastMeter=null
      // Restarting clears voices and tails; restore playback at the previous step.
      if(audio.context)pendingSeek=Math.floor(position)
      await audio.setLatency(latencyMs(next))
      $('#audio span').textContent='Audio off'
      $('#audio').classList.remove('ready')
      $('#audio').title='Activate audio'
    }
    ui.audioSettings=next
    lastPerformance=null
    if(!restart)audio.configurePerformance(performanceOptions(next))
    const saved=saveAudioSettings(audioStorage,next)
    // An explicit choice replaces the old shareable URL override.
    const url=new URL(window.location.href)
    if(url.searchParams.has('audioLatency')) {
      url.searchParams.delete('audioLatency')
      try {window.history.replaceState(window.history.state,'',url)}catch{}
    }
    if(restart&&wasActive&&!await activate(true))notify('Latency applied · Click Audio on to retry activation')
    else notify(saved?'Audio settings applied · '+latencyMs(next)+' ms':'Audio settings applied for this session · Storage unavailable')
  }catch(error) {
    ui.audioSettings=previous
    if(!audio.context||audio.context.state!=='running') {
      $('#audio span').textContent='Audio off'
      $('#audio').classList.remove('ready')
    }
    notify('Could not apply audio settings · '+error.message)
  } finally {
    audioReconfiguring=false
    refreshSettings()
  }
})
function transport(play,reset=false) {
  if(play&&audioReconfiguring)return
  if(play)stopAudition()
  playing=play
  if(reset) {
    stopAudition();releaseKeys();lastMeter=null;position=elapsed=0; pendingSeek=undefined; armed=false
    main.querySelectorAll('[data-level]').forEach(el=>el.style.transform='scaleX(0)')
    meterRack(main,{levels:{}})
    main.querySelectorAll('meter').forEach(el=>el.value=0)
  }
  audio.send({play,reset,seek:play?pendingSeek:undefined,buffered:!armed})
  if(play)pendingSeek=undefined
  $('#play').classList.toggle('running',play)
  $('#play').setAttribute('aria-label',play?'Pause':'Play')
  $('#record').setAttribute('aria-pressed',armed)
  showPosition()
  if(ui.view==='settings')refreshSettings()
}
async function togglePlay() {
  if(playing) transport(false)
  else if(await activate()) transport(true)
}

const held=new Map()
function lightKeys() {
  main.querySelectorAll('[data-pitch]').forEach(el=>{
    const t=p.tracks[rowIndex(el)]
    el.classList.toggle('held',[...held.values()].some(v=>v.track===t.id && v.note===+el.dataset.pitch))
  })
}
function recordTarget(t) {
  if(!p.song) {
    const period=midiPeriod(p,t)
    return {start:Math.round(position)%period,pattern:p.pattern,period,elapsed}
  }
  const c=t.clips.find(c=>c.start<=position&&position<endOf(c))
  if(!c){notify('Create a clip here before recording');return}
  const at=Math.min(endOf(c)-1,Math.round(position))
  return {start:localStep(c,at),pattern:c.pattern,period:c.period,elapsed}
}
async function press(t,note,key,record=true) {
  if(held.has(key))return
  const voice={track:t.id,note,id:uid()}
  held.set(key,voice)
  lightKeys()
  if(record && armed && playing) {
    voice.record=recordTarget(t)
  }
  if(!await activate()) {held.delete(key);lightKeys();return}
  if(held.get(key)!==voice)return
  audio.send({live:{track:t.id,event:{type:'noteOn',note,id:voice.id,velocity:.8}}})
}
function release(key) {
  const voice=held.get(key)
  if(!voice)return
  held.delete(key)
  audio.send({live:{track:voice.track,event:{type:'noteOff',id:voice.id}}})
  lightKeys()
  const t=p.tracks.find(t=>t.id===voice.track)
  if(voice.record && t && isSynth(t) && t.patterns[voice.record.pattern]) {
    const {start,period}=voice.record
    const length=Math.max(1,Math.min(period,Math.round(elapsed-voice.record.elapsed)))
    const note=newNote(start,voice.note,length)
    if(!putNote(t.patterns[voice.record.pattern],note))return notify(`Maximum ${MAX_MIDI_NOTES} notes`)
    ui.note=note.id
    commit()
  }
}
const chord=[0,7,10,15,26]
function stopChord() {
  if(!ui.chord)return
  ui.chord=null
  chord.forEach(n=>release('chord'+n))
  main.querySelectorAll('[data-act=chord]').forEach(el=>el.setAttribute('aria-pressed','false'))
}
function releaseKeys() {stopChord();for(const k of held.keys())release(k)}
function preview(t,note) {
  const key=uid()
  press(t,note,key,false)
  setTimeout(()=>release(key),t.genomes?1600:300)
}
window.addEventListener('blur',releaseKeys)
window.addEventListener('keyup',e=>release(e.code))
async function tap(r) {
  const t=p.tracks[r]
  if(!t)return
  if(isSynth(t)){
    if(ui.view!=='arranger')ui.row=r
    preview(t,root(t,ui))
    return
  }
  if(!await activate())return
  audio.send({tap:t.id})
  if(armed && playing) {
    const target=recordTarget(t)
    if(!target)return
    if(ui.view!=='arranger')ui.row=r
    if(ui.row===r)ui.step=target.start
    t.patterns[target.pattern][target.start].on=true
    commit()
  }
  main.querySelector('[data-row="'+r+'"] [data-act=tap]')?.animate([{background:instruments[t.type][1],color:'#121617'},{}],180)
}
$('#audio').onclick=()=>activate()
$('#play').onclick=togglePlay
$('#stop').onclick=()=>transport(false,true)
$('#record').onclick=async()=>{
  if(!armed && !await activate()) return
  armed=!armed
  if(armed&&ui.view==='arranger'&&p.song) {
    const c=byId(p.tracks[ui.row],ui.clip)
    if(!playing&&c&&(position<c.start||position>=endOf(c))) {
      if(c.start>=p.arrangement.loop.end)p.arrangement.loop.enabled=false
      position=elapsed=pendingSeek=c.start
      commit()
    }
    notify('Recording into clips under the playhead · Play keys or tap drums')
  }else if(armed) {
    selectPattern(p,editProject().pattern)
    p.song=false
    commit()
    notify('Recording pattern '+patternName(p.pattern)+' · Play keys or tap drums')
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
main.addEventListener('atlas-orbit',e=>{
  const t=p.tracks[rowIndex(e.target)]
  if(t?.type!=='atlas-s2'||t.params.schemaVersion!==2)return
  const {x,y,commit:done}=e.detail
  Object.assign(t.params,{orbitX:x,orbitY:y,orbitMode:0,orbitEnabled:1})
  const panel=e.target.closest('.panel')
  panel.querySelector('[data-key=orbitMode][data-value="0"]').setAttribute('aria-pressed','true')
  panel.querySelector('[data-key=orbitMode][data-value="1"]').setAttribute('aria-pressed','false')
  panel.refresh()
  if(done)commit(false)
  else audio.send({project:p})
})
function selectStep(el,toggle) {
  ui.row=rowIndex(el)
  ui.step=Number(el.dataset.step)
  const t=p.tracks[ui.row], s=t.patterns[editProject().pattern][ui.step]
  if(toggle) {
    s.on=!s.on
    if(s.on && !playing) tap(ui.row)
  }
  commit()
  main.querySelector('[data-row="'+ui.row+'"] [data-step="'+ui.step+'"]').focus({preventScroll:true})
}
main.oncontextmenu=e=>{
  if(unlinkRollGlide(e,editProject(),ui,commit))return
  const point=e.target.closest('[data-point]')
  if(point) {
    e.preventDefault()
    const l=p.lanes.find(l=>l.id===point.closest('[data-lane]').dataset.lane)
    if(l.points.length>1)l.points.splice(+point.dataset.point,1)
    ui.laneId=l.id;ui.point=0;commit();return
  }
  const note=e.target.closest('[data-event]')
  if(note){
    e.preventDefault()
    const score=editProject()
    const notes=p.tracks[ui.row].patterns[score.pattern]
    const index=notes.findIndex(n=>n.id===note.dataset.event)
    if(index>=0) {
      const selection=selectedNotes(notes,ui,score.length).filter(n=>n!==notes[index])
      removeNote(notes,index)
      selectNotes(ui,selection)
    }
    commit();return
  }
  const module=e.target.closest('.module')
  if(module) {e.preventDefault();module.querySelector('.more').click();return}
  const pad=e.target.closest('[data-step]')
  if(pad) {e.preventDefault(); selectStep(pad,false)}
}
main.onpointerdown=e=>{
  if(ui.view==='settings')return
  if(e.button!==0||e.target.closest('[data-fx]'))return
  if(ui.view==='arranger'&&timeline.pointer(e))return
  if(e.target.closest('.plot'))return drawLane(e,p,ui,commit,notify)
  const r=rowIndex(e.target),t=p.tracks[r]
  if(!t || !isSynth(t))return
  if(ui.view==='rack')ui.row=r
  const key=e.target.closest('[data-pitch]')
  if(key) {
    e.preventDefault()
    const id=uid()
    press(t,+key.dataset.pitch,id)
    const end=ev=>{
      if(ev.pointerId!==e.pointerId)return
      window.removeEventListener('pointerup',end)
      window.removeEventListener('pointercancel',end)
      release(id)
    }
    window.addEventListener('pointerup',end)
    window.addEventListener('pointercancel',end)
  } else editRoll(e,editProject(),ui,(t,note)=>{if(!playing)preview(t,note)},commit,notify)
}

function notesEnd(notes) {
  return Math.ceil(Math.max(...notes.map(n=>n.start+n.duration))*64)/64
}

function noteAction(action) {
  if(!main.querySelector('.roll'))return
  const score=editProject()
  const list=score.tracks[ui.row].patterns[score.pattern]
  const notes=selectedNotes(list,ui,score.length)
  if(action==='all') {
    selectNotes(ui,list.filter(n=>n.start<score.length))
    commit()
  }else if(action==='copy') {
    if(!notes.length)return
    ui.noteClipboard=captureNotes(notes)
    ui.tool='select'
    setNoteCursor(score,ui,notesEnd(notes))
    commit()
    notify(`Copied ${notes.length} ${notes.length===1?'note':'notes'} · Click the grid to place the paste position`)
  }else if(action==='split') {
    const at=noteCursor(score,ui)
    if(at===null)return notify('Place the insertion line inside the notes to split')
    try {
      selectNotes(ui,splitNotes(list,notes,at,score.length))
      commit()
    }catch(error){notify(error.message)}
  }else if(action==='paste'||action==='duplicate') {
    const duplicate=action==='duplicate'
    const clipboard=duplicate?(notes.length?captureNotes(notes):null):ui.noteClipboard
    if(!clipboard?.length)return
    const at=duplicate?notesEnd(notes):noteCursor(score,ui)??0
    try {
      const pasted=pasteNotes(list,clipboard,at,score.length)
      selectNotes(ui,pasted)
      setNoteCursor(score,ui,notesEnd(pasted))
      commit()
    }catch(error){notify(error.message)}
  }
}

main.onclick=e=>{
  if(ui.view==='settings')return
  const el=e.target.closest('button')
  if(!el) return
  if(el.dataset.autoAct) {
    laneAction(el,p,ui,choose,notify,editProject().length)
    commit();return
  }
  const {act,step}=el.dataset
  const r=rowIndex(el), index=fxIndex(el)
  if(ui.view==='arranger'&&timeline.click(el,r))return
  const t=p.tracks[r], fx=t?.fx[index]
  const list=fx?t.fx:p.tracks, i=fx?index:r
  const listNotes=t?.patterns[editProject().pattern]
  const selected=listNotes?.find(s=>s.id===ui.note)
  const s=listNotes?.[ui.step]
  if(el.hasAttribute('data-pitch'))return
  if(step!==undefined) return selectStep(el,!e.shiftKey)
  switch(act) {
    case 'piano': ui.row=r; return navigate('sequencer')
    case 'drums': ui.row=p.tracks.findIndex(t=>!isSynth(t)); break
    case 'lower': case 'higher':
      ui.octaves[t.id]=root(t,ui)+(act==='lower'?-12:12)
      commit()
      revealPianoPitch(main,ui.octaves[t.id])
      return
    case 'select': case 'draw': case 'splitNote': case 'glide': ui.tool=act;break
    case 'copyNotes': return noteAction('copy')
    case 'pasteNotes': return noteAction('paste')
    case 'delete': {
      const notes=selectedNotes(listNotes,ui,editProject().length)
      if(notes.length)deleteSelectedNotes(listNotes,notes)
      selectNotes(ui,[])
      break
    }
    case 'duplicate': {
      if(selectedNotes(listNotes,ui,editProject().length).length>1)return noteAction('duplicate')
      if(!selected)return
      let start=selected.start+selected.duration
      while(start<editProject().length && listNotes.some(s=>s.start===start && s.note===selected.note))start++
      if(start>editProject().length-1/64)return notify('No space after this note')
      const copy={...selected,id:uid(),start}
      if(glideSources(copy).length)replaceGlideSources(copy,[])
      if(!putNote(listNotes,copy))return notify(`Maximum ${MAX_MIDI_NOTES} notes`)
      selectNotes(ui,[copy]);break
    }
    case 'quantize': if(!quantize(editProject(),ui))return notify('Quantize would overlap identical pitches');break
    case 'noteSlide': selected.slide=!selected.slide;selected.glide??=newChordGlide;ui.lane='pitch';break
    case 'hearPitch':
      if(selected)hearPitch(t,selected,el.dataset.glidePreview)
      return
    case 'chordGlide': {
      if(!selected||!isPolyphonic(t))return
      const chord=listNotes.filter(n=>n.start===selected.start)
      const enabled=!chord.every(n=>n.slide)
      for(const n of chord){n.slide=enabled;n.glide??=newChordGlide}
      ui.lane='pitch'
      break
    }
    case 'chordGlideTiming': {
      if(!selected||!isPolyphonic(t))return
      for(const n of listNotes)if(n.start===selected.start&&n.slide&&!glideSources(n).length) {
        n.glide=selected.glide??defaultChordGlide
        n.curve=selected.curve??1
      }
      break
    }
    case 'noteAccent': selected.accent=!selected.accent;break
    case 'clearRow': t.patterns[editProject().pattern]=isSynth(t)?[]:Array.from({length:32},emptyStep);break
    case 'drumLane': ui.drumAuto=el.dataset.show!=='steps';break
    case 'lane': ui.lane=el.dataset.laneView;break
    case 'chord': {
      const wasPlaying=ui.chord===t.id
      stopChord()
      if(!wasPlaying) {
        ui.chord=t.id
        chord.forEach(n=>press(t,n+Math.min(root(t,ui),84),'chord'+n,false))
        el.setAttribute('aria-pressed','true')
      }
      return
    }
    case 'lab': ui.lab=ui.lab===t.id?null:t.id;break
    case 'engine': {
      ui.levels??=new Map()
      const k=el.dataset.key
      const key=t.id+':'+k
      if(t.params[k]) {
        ui.levels.set(key,t.params[k])
        t.params[k]=0
      } else t.params[k]=ui.levels.get(key)||modules.get(t.type).preset[k]||.35
      break
    }
    case 'parentA': case 'parentB': case 'cross': case 'mutate': case 'generate': case 'keepA': case 'keepB': case 'child':
      genetics(t,act)
      if(t.preview)ui.lab=t.id
      break
    case 'saveGenome': return download(saveGenome(t),'Morphogen-'+currentGenome(t).seed+'.json','application/json')
    case 'loadGenome': {
      const input=document.createElement('input')
      input.type='file';input.accept='.json'
      input.onchange=async()=>{
        try {
          const file=input.files[0]
          if(file.size>50000)throw Error()
          loadGenome(t,JSON.parse(await file.text()))
          commit()
        }catch{notify('Invalid Morphogen patch')}
      }
      input.click();return
    }
    case 'atlasSceneStore':
      atlasScene(t,+el.dataset.scene,'store')
      notify('Stored Atlas scene')
      break
    case 'atlasSceneRecall':
      atlasScene(t,+el.dataset.scene,'recall')
      break
    case 'instrumentVersion':
      t.params.schemaVersion=t.params.schemaVersion===1?2:1
      break
    case 'pulseHarmonics':
      harmonicKeys.forEach((key,i)=>t.params[key]=i===0?1:0)
      break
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
    case 'newPattern':
      if(patternCount(p)>=MAX_PATTERNS)return notify('Maximum 1,024 patterns')
      selectPattern(p,patternCount(p));p.song=false;ui.note=null;break
    case 'mode': selectPattern(p,editProject().pattern);p.song=!p.song; if(p.song) {armed=false;transport(playing)} break
    case 'clear':
      for(const row of p.tracks)row.patterns[p.pattern]=isSynth(row)?[]:Array.from({length:32},emptyStep)
      if(p.lanes)p.lanes=p.lanes.filter(l=>l.scope!==p.pattern)
      break
    case 'copy': return choose('Copy pattern to',Array.from({length:patternCount(p)},(_,i)=>[i,'Pattern '+patternName(i)]).filter(([i])=>i!==p.pattern),i=>{
      if(p.lanes) {
        const keep=p.lanes.filter(l=>l.scope!==i)
        const copies=p.lanes.filter(l=>l.scope===p.pattern).map(l=>({...structuredClone(l),scope:i,id:uid()}))
        if(keep.length+copies.length>128)return notify('Maximum 128 lanes')
        p.lanes=keep.concat(copies)
      }
      for(const row of p.tracks) {
        while(row.patterns.length<=i)row.patterns.push(null)
        row.patterns[i]=structuredClone(row.patterns[p.pattern])
        if(isSynth(row)) {
          renewNoteIds(row.patterns[i])
          if(row.midiPeriods?.[p.pattern]!==undefined)row.midiPeriods[i]=row.midiPeriods[p.pattern]
          else if(row.midiPeriods)delete row.midiPeriods[i]
        }
      }
      p.pattern=i
    })
    case 'add':
      if(p.tracks.length>=MAX_TRACKS) return notify(`Maximum ${MAX_TRACKS} tracks`)
      return choose('Add instrument',Object.keys(instruments).map(id=>[id,(synths[id]?'Synth':'Drum')+' / '+modules.get(id).name]),id=>{
        if(p.tracks.length>=MAX_TRACKS) return notify(`Maximum ${MAX_TRACKS} tracks`)
        p.tracks.push(track(id,0))
        selectPattern(p,p.pattern)
        ui.selected.clear();ui.clip=null;ui.editor=null
        ui.row=p.tracks.length-1
        requestAnimationFrame(()=>main.querySelector('[data-row="'+ui.row+'"]')?.scrollIntoView({block:'nearest'}))
      })
    case 'replaceInstrument': {
      const synth=isSynth(t)
      const candidates=Object.keys(instruments).filter(type=>type!==t.type)
      candidates.sort((a,b)=>Number(Object.hasOwn(synths,a)!==synth)-Number(Object.hasOwn(synths,b)!==synth))
      const choices=candidates.map(type=>{
        const isMelodic=Object.hasOwn(synths,type)
        const conversion=synth===isMelodic?'':isMelodic?' · Convert hits to notes':' · Convert notes to hits'
        return [type,(isMelodic?'Synth / ':'Drum / ')+modules.get(type).name+conversion]
      })
      return choose('Replace '+t.name,choices,type=>{
        try {
          const index=p.tracks.findIndex(track=>track.id===t.id)
          if(index<0)throw Error('Track no longer exists')
          if(p.tracks[index].type!==t.type)throw Error('Instrument changed · Open Replace again')
          if(ui.chord===t.id)stopChord()
          for(const [key,voice] of held)if(voice.track===t.id)release(key)
          replaceInstrument(p,t.id,type,{convert:true})
          if(ui.row===index){ui.note=null;ui.laneId=null}
          notify('Instrument replaced · Undo to restore')
        } catch(error) {notify(error.message)}
      })
    }
    case 'fx':
      if(t.fx.length>=8) return notify('Maximum 8 effects per track')
      return choose('Add effect',[...modules.values()].filter(m=>m.kind==='effect'&&m.id!=='chroma-eq5'&&(p.tracks.length>1||m.id!=='pulse-sc1')).map(m=>[m.id,m.name]),id=>{
        const f=makeModule(id)
        if(id==='pulse-sc1') f.source=p.tracks.find(x=>x!==t).id
        t.fx.push(f); ui.open.add(f.id)
      })
    case 'fold': if(ui.open.has(fx.id))ui.open.delete(fx.id);else ui.open.add(fx.id); break
    case 'bypass': fx.params.bypass=1-fx.params.bypass; break
    case 'rename': t.name=prompt('Track name',t.name)?.trim().slice(0,24)||t.name; break
    case 'remove': {
      if(!fx && list.length===1)return notify('Keep at least one instrument')
      if(!fx && ui.chord===t.id)stopChord()
      const current=p.tracks[ui.row]
      list.splice(i,1)
      if(!fx) {
        for(const row of p.tracks)row.fx=row.fx.filter(f=>f.source!==t.id)
        ui.row=current===t?Math.min(r,p.tracks.length-1):p.tracks.indexOf(current)
        if(current===t) {
          ui.note=null
          ui.laneId=null
        }
      }
      if(p.lanes) {
        const remaining=targets(p)
        p.lanes=p.lanes.filter(l=>remaining.has(l.target))
      }
      break
    }
    case 'up':case 'down': {
      const target=i+(act==='up'?-1:1)
      if(fx){moveEffect(t,i,target);break}
      const current=p.tracks[ui.row]
      list.splice(target,0,list.splice(i,1)[0])
      ui.row=p.tracks.indexOf(current)
      break
    }
    case 'rack': ui.row=r; if(fx)ui.open.add(fx.id); navigate('rack')
      return main.querySelector('[data-row="'+r+'"]'+(fx?' [data-fx="'+index+'"]':'')).scrollIntoView({block:'center'})
    case 'mix': return navigate('mixer')
  }
  commit()
}

function setSlider(el) {
  const r=rowIndex(el), t=p.tracks[r], u=t?.fx[fxIndex(el)]||t
  const {param,mix}=el.dataset, value=Number(el.value)
  if(param) {
    if(param==='morph' && u.preview)u.preview=false
    const spec=modules.get(u.type).parameters[param]
    if(u.type==='nexus-f4'&&graphKeys.has(param)) {
      try {compileNexusGraph({...u.params,[param]:value})}
      catch(error) {el.value=u.params[param];notify(error.message);return}
    }
    u.params[param]=value
    const module=el.closest('.module')
    for(const extra of module.querySelectorAll('.params [data-param="'+param+'"],.genes [data-param="'+param+'"]')) {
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
main.oninput=e=>{
  if(ui.view==='settings')return
  const el=e.target
  if(el.type!=='range')return
  const t=p.tracks[rowIndex(el)]
  const {velocity,partial,gene}=el.dataset
  if(velocity) {
    t.patterns[editProject().pattern].find(n=>n.id===velocity)[el.dataset.attribute]=+el.value
    ui.note=velocity
    el.style.setProperty('--v',100*(el.value-el.min)/(el.max-el.min)+'%')
  } else if(partial!==undefined || gene) {
    const genome=currentGenome(t)
    if(gene){
      genome[gene]=+el.value
      el.nextElementSibling.textContent=(+el.value).toFixed(2)
    }else{
      genome.spectrum[+partial]=+el.value
      el.style.setProperty('--v',100*el.value+'%')
    }
    refreshPanel(el.closest('.module'))
    audio.send({project:p})
  } else setSlider(el)
}
main.ondblclick=e=>{
  const el=e.target
  if(el.type!=='range'||!el.matches('[data-mix],[data-param]')) return
  const t=p.tracks[rowIndex(el)], u=t?.fx[fxIndex(el)]||t
  el.value=el.dataset.param ? modules.get(u.type).preset[el.dataset.param] : t?0:-3
  setSlider(el); commit(false)
}
main.onchange=e=>{
  if(ui.view==='settings')return
  const el=e.target, {prop,note,param,source}=el.dataset
  const val=Math.max(Number(el.min||0),Math.min(Number(el.max||Infinity),Math.round(Number(el.value))))
  const t=p.tracks[rowIndex(el)]
  if(el.dataset.arrField){timeline.change(el);return}
  if(prop==='pattern'){selectPattern(p,val);p.song=false;ui.note=null;commit();return}
  if(el.dataset.auto) {changeLane(el,p,ui);commit();return}
  if(el.dataset.piano) {ui[el.dataset.piano]=el.dataset.piano==='snap'?+el.value:el.value;commit();return}
  if(el.hasAttribute('data-midi-jump')) {
    const roll=main.querySelector('.roll'),score=roll.querySelector('.score')
    roll.scrollLeft=(val-1)*p.division*score.offsetWidth/editProject().length
    return
  }
  if(el.matches('[data-midi-bars],[data-midi-steps]')&&el.value) {
    const pattern=editProject().pattern,clip=ui.view==='arranger'&&ui.editor==='clip'?byId(t,ui.clip):null
    const length=el.hasAttribute('data-midi-bars')?val*p.division:val
    try {
      if(clip)setMidiCycle(p,t,clip,length)
      else (t.midiPeriods??={})[pattern]=length
    }catch(error){commit();return notify(error.message)}
    commit()
    return
  }
  if(el.hasAttribute('data-glide-source')) {
    const notes=t.patterns[editProject().pattern]
    const n=notes.find(n=>n.id===ui.note), from=notes.find(n=>n.id===el.value)
    if(n) {
      if(from)setGlideLink(from,n)
      else if(el.value==='auto')replaceGlideSources(n,[])
      commit()
    }
    return
  }
  if(el.hasAttribute('data-nexus-algorithm')) {
    if(el.value!==''){applyNexusAlgorithm(t,+el.value);commit()}
    return
  }
  if(el.hasAttribute('data-nexus-preset')) {
    if(el.value){applyNexusPreset(t,el.value);commit()}
    return
  }
  if(el.hasAttribute('data-atlas-preset')) {
    if(el.value){applyAtlasPreset(t,el.value);commit()}
    return
  }
  if(el.hasAttribute('data-pulse-preset')) {
    if(el.value) {applyPulsePreset(t,el.value);commit()}
    return
  }
  if(el.hasAttribute('data-morphogen-mode')) {t.mode=el.value;commit();return}
  if(el.hasAttribute('data-pad')) {
    if(el.value!=='')applyPad(t,+el.value)
    commit();return
  }
  if(el.hasAttribute('data-seed')) {t.seed=val;commit();return}
  if(el.dataset.field) {
    const notes=t.patterns[editProject().pattern],s=notes.find(n=>n.id===ui.note)
    if(!s)return
    const field=el.dataset.field
    const v=Math.max(+el.min,Math.min(+el.max,+el.value))
    if(field==='note') {
      const pitch=Math.round(v)
      if(notes.some(n=>n!==s&&n.start===s.start&&n.note===pitch)) {
        el.value=s.note
        return notify('A note already has this pitch at the same step')
      }
      s.note=pitch
      if(!playing)preview(t,pitch+s.detune)
    }else s[field]=['duration','glide'].includes(field)?Math.round(v*64)/64:field==='velocity'?Math.round(v):v
    commit()
    if(field==='note')revealPianoPitch(main,s.note)
    return
  }
  if(el.dataset.velocity || param==='morph'){commit();return}
  if(el.dataset.gene || el.hasAttribute('data-partial')) {commit(false);return}
  if(prop) p[prop]=val
  if(note) p.tracks[ui.row].patterns[editProject().pattern][ui.step][note]=val
  if(source!==undefined) {
    p.tracks[rowIndex(el)].fx[fxIndex(el)].source=el.value
    commit(); return
  }
  if(param && el.tagName==='SELECT') setSlider(el)
  if(note || prop==='swing') el.value=val
  if(note) {
    const pad=main.querySelector('.pad.focus')
    const s=p.tracks[ui.row].patterns[editProject().pattern][ui.step]
    if(s.on) {
      pad.querySelector('i').style.width=s.velocity/127*78+'%'
      pad.querySelector('b')?.remove()
      if(s.probability<100||s.ratchet>1||s.accent) pad.append(document.createElement('b'))
    }
  }
  commit(prop==='length'||prop==='division')
}
document.addEventListener('keydown',e=>{
  if(dialog.open||$('#mcp-pair').open||e.repeat)return
  if(ui.view==='settings'&&e.target.closest('#audio-settings'))return
  if(e.target.matches('input:not([type=range]),select')) {
    if(e.key==='Enter'||e.key==='Escape')e.target.blur()
    return
  }
  const rollFocused=main.querySelector('.roll')&&(ui.view!=='arranger'||!ui.arrFocus)
  if(rollFocused&&(e.ctrlKey||e.metaKey)) {
    const action={a:'all',c:'copy',v:'paste',d:'duplicate',e:'split'}[e.key.toLowerCase()]
    if(action){e.preventDefault();noteAction(action);return}
  }
  if(rollFocused&&e.key==='Escape'&&ui.tool==='splitNote'){ui.tool='select';commit();return}
  if(ui.view==='arranger'&&timeline.keydown(e)){e.preventDefault();return}
  if(e.key==='Escape'){transport(false,true);return}
  if(e.ctrlKey||e.metaKey) {
    if(e.key.toLowerCase()==='z') {e.preventDefault(); (e.shiftKey?$('#redo'):$('#undo')).click()}
    return
  }
  const t=p.tracks[ui.row]
  const keyIndex=keys.indexOf(e.key.toLowerCase()) // Follow the letters printed on AZERTY and QWERTY keyboards.
  if(isSynth(t)&&(['sequencer','rack'].includes(ui.view)||ui.view==='arranger'&&ui.editor==='clip')&&keyIndex>=0 && root(t,ui)+keyIndex<=119 && !e.altKey) {
    e.preventDefault()
    press(t,root(t,ui)+keyIndex,e.code)
    return
  }
  if(e.key==='Delete' && $('.note-details [data-act=delete]'))$('.note-details [data-act=delete]').click()
  if(e.code==='Space'){e.preventDefault();togglePlay()}
  if(ui.view!=='settings'&&/^[1-9]$/.test(e.key)) tap(Number(e.key)-1)
})

function download(content,filename,type) {
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([content],{type}))
  a.download=filename
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
$('#download').onclick=()=>{
  saveProjectTitle()
  const stem=(p.title??'').replace(/[<>:"/\\|?*]+/g,'-').replace(/^[.\s-]+|[.\s-]+$/g,'')
  const name=[...stem].slice(0,56).join('').trimEnd()
  download(last,(name?name+' - MuzikMaker':'MuzikMaker')+'.json','application/json')
}
$('#load').onclick=()=>$('#file').click()
$('#file').onchange=async e=>{
  const file=e.target.files[0]
  if(!file) return
  try {
    if(file.size>64000000) throw Error()
    const next=validate(JSON.parse(await file.text()))
    transport(false,true)
    p=upgrade(next)
    titleInput.value=p.title??''
    if(ui.view==='arranger')p.song=true
    ui.selected.clear();ui.at=0;ui.editor=null;ui.note=null;ui.barWidth=undefined
    commit()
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
// Refresh device statistics even if the AudioWorklet has gone idle.
setInterval(()=>{if(ui.view==='settings'&&audio.context)showAudioDiagnostics()},1000)
if(badSave)notify('Local project unavailable · Demo loaded')

let auditionNotes=[], auditionTimer, auditionDelays=[]
function stopAudition() {
  clearTimeout(auditionTimer)
  for(const timer of auditionDelays)clearTimeout(timer)
  auditionDelays=[]
  for(const {track,id} of auditionNotes)audio.send({live:{track,event:{type:'noteOff',id}}})
  auditionNotes=[]
}
async function hearPitch(t,note,preview) {
  if(playing)return notify('Pause playback to hear the selected pitch')
  if(!await activate()||playing)return
  stopAudition()
  const clip=ui.view==='arranger'&&ui.editor==='clip'?byId(t,ui.clip):null
  const transpose=clip?.transpose??0
  const pitch=n=>Math.min(127,Math.max(0,n+transpose))
  const velocity=Math.min(1,note.velocity/127*(note.velocityScale??1)*(clip?.velocity??100)/100)
  const stepMs=millisPerStep(p)
  const directed=glideSources(note).length>0
  const voices=preview?preview.split(',').map(pair=>{
    const [source,steps]=pair.split(':').map(Number)
    return {source,steps,id:uid()}
  }):[{steps:note.glide??defaultChordGlide}]
  const play=event=>audio.send({live:{track:t.id,event}})
  const longest=Math.max(...voices.map(voice=>voice.steps))
  const attack=Math.max(220,Math.min(1200,t.params.attack*1000||0))
  const timers=[]
  const finish=({id,steps},delay=0)=>{
    const start=()=>{
      if(playing){stopAudition();return}
      const next=uid(),lead=directed&&id?steps:0
      play({type:id?'noteTransition':'noteOn',id:next,fromId:id,note:pitch(note.note+note.detune),velocity,
        glideSteps:steps,duration:note.bend?lead+note.duration:steps,articulationDelaySteps:lead,bend:note.bend,curve:note.curve})
      auditionNotes=auditionNotes.filter(voice=>voice.id!==id).concat({track:t.id,id:next})
    }
    if(delay)timers.push(setTimeout(start,delay))
    else start()
  }
  for(const voice of voices) {
    if(preview) {
      play({type:'noteOn',id:voice.id,note:pitch(voice.source),velocity})
      auditionNotes.push({track:t.id,id:voice.id})
    }
    finish(voice,preview?attack+(directed?longest-voice.steps:0)*stepMs:0)
  }
  auditionDelays=timers
  auditionTimer=setTimeout(stopAudition,(preview?attack:0)+Math.max(450,(longest+(note.bend?note.duration:0))*stepMs+180))
}
function requireAudio() {
  if(!audio.node||audio.context?.state!=='running')throw Error('Click Audio on in MuzikMaker first')
}
function audition(args) {
  requireAudio()
  const t=p.tracks.find(row=>row.id===args.track)
  if(!t)throw Error('Unknown track')
  const velocity=args.velocity??100, duration=args.duration_ms??400
  if(!Number.isInteger(velocity)||velocity<1||velocity>127||
    !Number.isInteger(duration)||duration<40||duration>3000)throw Error('Invalid velocity or duration')
  if(!isSynth(t)) {
    if(args.notes!==undefined)throw Error('Omit notes for a drum audition')
    stopAudition()
    audio.send({tap:t.id,velocity:velocity/127})
    return {track:t.id,triggered:true}
  }
  const notes=args.notes
  if(!Array.isArray(notes)||notes.length<1||notes.length>8||new Set(notes).size!==notes.length||
    notes.some(n=>!Number.isInteger(n)||n<12||n>119))throw Error('Choose 1–8 distinct MIDI notes from 12 to 119')
  stopAudition()
  auditionNotes=notes.map(note=>{
    const id=uid()
    audio.send({live:{track:t.id,event:{type:'noteOn',id,note,velocity:velocity/127}}})
    return {track:t.id,id}
  })
  auditionTimer=setTimeout(stopAudition,duration)
  return {track:t.id,notes,duration_ms:duration}
}

function focusStudio(args) {
  if(!Object.hasOwn(views,args.view))throw Error('Unknown studio view')
  let row=args.track===undefined?ui.row:p.tracks.findIndex(t=>t.id===args.track)
  if(row<0)throw Error('Unknown track')
  let clip
  if(args.clip!==undefined) {
    if(args.view!=='arranger')throw Error('Choose the arranger to focus a clip')
    if(args.track===undefined)row=p.tracks.findIndex(t=>byId(t,args.clip))
    clip=row>=0?byId(p.tracks[row],args.clip):null
    if(!clip)throw Error('Unknown clip')
  }
  ui.row=row
  ui.clip=clip?.id??null
  ui.selected=new Set(clip?[clip.id]:[])
  ui.editor=clip?'clip':null
  ui.note=null
  ui.laneId=null
  if(clip)ui.at=clip.start
  setStudioView(args.view)
  render()
  if(clip)main.querySelector('[data-clip="'+clip.id+'"]')?.scrollIntoView({block:'nearest',inline:'center'})
  else window.scrollTo(0,0)
  return {view:ui.view,track:p.tracks[ui.row]?.id??null,clip:ui.clip}
}

function seekFromMcp(step) {
  const limit=p.song?p.arrangement.length:patternSpan(p)
  if(!Number.isInteger(step)||step<0||step>=limit)throw Error('Invalid seek step')
  if(p.song&&p.arrangement.loop.enabled&&step>=p.arrangement.loop.end)throw Error('Disable the loop to seek beyond its end')
  stopAudition()
  releaseKeys()
  position=elapsed=step
  if(playing)audio.send({seek:step})
  else pendingSeek=step
  showPosition()
}

// MCP uses the same validated project state and undo/AudioWorklet path as the GUI.
connectMCP(async (name,args)=>{
  if(name==='list_modules')return catalogInfo(args)
  if(name==='get_project')return projectInfo(structuredClone(p),args)
  if(name==='get_automation')return readAutomation(p,args)
  if(name==='audio_monitor')return setAudioMonitor(args.action)
  if(['capture_audio','analyze_mix','analyze_spectrum'].includes(name))return audioMonitor.capture(name,args)
  if(name==='render_audio')return audioMonitor.render(args,p,playing)
  if(name==='get_performance')return performanceLog.read(capturePerformance(),args)
  if(name==='session_info') {
    const meter=Date.now()-lastMeterAt<750?lastMeter:null
    return {playing,armed,position,view:ui.view,track:p.tracks[ui.row]?.id??null,clip:ui.clip??null,
      audio_on:!!audio.node&&audio.context?.state==='running',undo:undo.length>0,redo:redo.length>0,
      peaks:meter?.levels??{},masterPeak:meter?.master??0,performance:performanceLog.read(capturePerformance(),{limit:1,include_modules:false}).latest}
  }
  if(name==='audition')return audition(args)
  if(name==='focus')return focusStudio(args)
  if(name==='history') {
    const snapshot=JSON.stringify(p)
    const current=await revision(p)
    if(args.revision!==current||JSON.stringify(p)!==snapshot)throw Error('Project changed; reread before undo or redo')
    if(args.action==='undo'&&undo.length)history(undo,redo)
    else if(args.action==='redo'&&redo.length)history(redo,undo)
    else throw Error('Nothing to undo or redo')
    return {revision:await revision(p),undo:undo.length>0,redo:redo.length>0}
  }
  if(name==='edit_project'){
    const original=p, before=JSON.stringify(p)
    const selected=p.tracks[ui.row]?.id
    const next=await remoteEdit(p,args)
    if(p!==original||JSON.stringify(p)!==before)throw Error('Project changed during edit; reread it')
    if(args.operations.some(a=>a.op==='set_play_mode')){armed=false;transport(playing)}
    p=next.project
    const index=p.tracks.findIndex(t=>t.id===selected)
    if(index>=0)ui.row=index
    ui.note=null
    commit()
    notify('MCP · Project updated')
    return {revision:next.revision,applied:args.operations.length,created:next.results}
  }
  if(name==='transport'){
    if(args.action==='stop')transport(false,true)
    else if(args.action==='pause')transport(false)
    else if(args.action==='seek')seekFromMcp(args.step)
    else if(args.action==='play') {
      requireAudio()
      if(args.step!==undefined)seekFromMcp(args.step)
      transport(true)
    }else throw Error('Invalid transport action')
    return {playing,position}
  }
  throw Error('Unsupported MCP tool')
})
