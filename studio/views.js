import { editing, instruments, isSynth, modules, patterns } from './project.js'
import { laboratory, pads } from './genome.js'
import { keyboard, piano } from './piano.js'
import { automationView } from './lanes.js'

const seq = (n,fn) => Array.from({length:n},(_,i)=>fn(i)).join('')
const esc = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const name = t => esc(t.name)
const model = u => modules.get(u.type).name
const color = t => '--c:'+instruments[t.type][1]
const options = (values,current,labels=values) => values.map((v,i)=>
  `<option value="${v}" ${v===current?'selected':''}>${esc(String(labels[i]))}</option>`).join('')
const ms = t => `<button data-act="mute" aria-label="Mute ${name(t)}" aria-pressed="${t.mute}">M</button>
  <button data-act="solo" aria-label="Solo ${name(t)}" aria-pressed="${t.solo}">S</button>`
const label = (t,i) => `<div class="track-label">
  <button data-act="tap" title="Play ${name(t)}${i<9?' ('+(i+1)+')':''}">${name(t)}<small>${model(t)}</small></button>${ms(t)}</div>`
const add = '<button data-act="add">+ Instrument</button>'
const mode = p => `<button class="mode" data-act="mode" title="Switch playback between pattern and song">${p.song?'Song':'Pattern'} ↻</button>`
const heading = (title,sub,buttons) => `<div class="heading"><div><h2>${title}</h2><small>${sub}</small></div>${buttons}</div>`
export function inspector(p,ui) {
  const t = p.tracks[ui.row], s = t.patterns[p.pattern][ui.step]
  const number = (key,title,min,max,suffix='')=>`<label>${title}<span><input aria-label="${title}" type="number" data-note="${key}" min="${min}" max="${max}" value="${s[key]}">${suffix}</span></label>`
  return `<div class="inspector" style="${color(t)}">
    <div><h3>${name(t)} / Step ${ui.step+1}</h3><small>${model(t)}</small>
    <button data-act="toggle">Step ${s.on?'on ✓':'off'}</button></div>
    ${number('velocity','Velocity',1,127)}
    ${number('probability','Probability',0,100,'%')}
    ${number('timing','Microtiming',-30,30,'ms')}
    <div>${number('ratchet','Ratchet',1,4,'×')}<button data-act="accent" aria-pressed="${s.accent}">Accent</button></div>
  </div>`
}

function sequencer(p,ui,inline=false) {
  const track=p.tracks[ui.row]
  const group = p.division/4
  const synth=isSynth(track)
  const selector=p.tracks.some(isSynth)?`<div class="tracks">
    ${p.tracks.some(t=>!isSynth(t))?`<button data-act="drums" aria-pressed="${!synth}">Drums</button>`:''}
    ${p.tracks.map((t,r)=>isSynth(t)?`<button data-row="${r}" data-act="piano" style="${color(t)}" aria-pressed="${r===ui.row}">${name(t)}</button>`:'').join('')}
    <button data-act="add">+ Instrument</button></div>`:''
  const bank=`<div class="bank">${mode(p)}${patterns.map((a,i)=>`<button data-pattern="${i}" aria-pressed="${p.pattern===i}">${a}</button>`).join('')}
    <button data-act="copy">Copy to…</button><button data-act="clear" title="Clear all tracks in pattern">Clear all</button>
    <small>${synth?'Drag notes or resize at right edge · Right-click deletes':'1–9 Play drums　·　Space Play / pause'}</small>
  </div>`
  if(synth)return (inline?'':selector)+piano(p,ui,name(track),model(track))+(inline?'':bank)
  const header = heading('Drum sequencer',`Pattern ${patterns[p.pattern]}　/　${p.length} steps`,
    `<select data-prop="division" aria-label="Subdivision">${options([8,16,32],p.division,['1/8','1/16','1/32'])}</select>
    <label>Length <input type="number" aria-label="Length" min="1" max="32" data-prop="length" value="${p.length}"></label>
    <label>Swing <input type="number" aria-label="Swing" min="0" max="60" data-prop="swing" value="${p.swing}">%</label>${selector?'':add}`)
  const top=inline?heading('Drum sequencer',name(track)+' / '+model(track),
    '<button data-act="clearRow">Clear track</button>'):selector+header
  return top + `<div class="scroll"><div class="grid" style="--steps:${p.length};--w:${Math.max(1,p.length)*36}px">
    <div class="ruler"><div>Instrument<br>M　S</div>
      ${seq(p.length,(i)=>`<div data-col="${i}">${i%group===0?`<b style="--span:${Math.min(group,p.length-i)}">Beat ${Math.floor(i/group)+1}</b>`:''}${String(i+1).padStart(2,'0')}</div>`)}
    </div>
    ${p.tracks.map((t,r)=>isSynth(t)||inline&&r!==ui.row?'':`<div data-row="${r}" class="line ${r===ui.row?'chosen':''}" style="${color(t)}">
      ${label(t,r)}
      ${seq(p.length,i=>{
        const s=t.patterns[p.pattern][i]
        return `<button data-step="${i}" data-col="${i}" aria-label="${name(t)} step ${i+1}" aria-pressed="${s.on}"
         class="pad ${i%group===0?'down':''} ${r===ui.row&&ui.step===i?'focus':''}"
         title="Click to toggle · Right-click or Shift-click to inspect">
          ${s.on?`<i style="width:${s.velocity/127*78}%"></i>${s.probability<100||s.ratchet>1||s.accent?'<b></b>':''}`:''}</button>`
      })}</div>`).join('')}
  </div></div>
  <section id="detail">${inspector(p,ui)}</section>
  <div class="lane-tabs"><button data-act="drumLane" data-show="steps" aria-pressed="${!ui.drumAuto}">Steps</button>
    <button data-act="drumLane" aria-pressed="${!!ui.drumAuto}">Automation</button></div>
  ${ui.drumAuto?automationView(p,ui,p.pattern):''}`+(inline?'':bank)
}

function controls(u) {
  return Object.entries(modules.get(u.type).parameters).map(([k,s])=>{
    if(k==='bypass'||k==='bpm') return ''
    const v=u.params[k], title=k.replace(/([A-Z])/g,' $1')
    const step = s.step || Math.pow(10,Math.floor(Math.log10(s.max-s.min))-2)
    const control = s.labels ? `<select data-param="${k}">${options(s.labels.map((_,i)=>s.min+i),v,s.labels)}</select>` :
      `<input type="range" min="${s.min}" max="${s.max}" step="${step}" data-param="${k}" value="${v}">
      <output>${format(v,s)}</output>`
    return `<label title="Double-click slider to reset">${title}${control}</label>`
  }).join('')
}

export function format(v,s) {
  if(s.unit==='s') return +(v*1000).toFixed(2)+' ms'
  if(!s.unit && s.min===0 && s.max===1) return +(v*100).toFixed(1)+'%'
  return +v.toFixed(5)+' '+s.unit
}

function moves(i,count) {
  return `<button data-act="up" aria-label="Move up" ${!i?'disabled':''}>↑</button>
    <button data-act="down" aria-label="Move down" ${i===count-1?'disabled':''}>↓</button>
    <button data-act="remove" aria-label="Remove">×</button>`
}

function rack(p,ui) {
  function panel(t,r,i) {
    const fx=i!==undefined
    const u=fx?t.fx[i]:t
    const expanded=!fx||ui.open.has(u.id)
    const tools=ui.tools===u.id
    return `<section class="module ${fx?'fx':'instrument'}" ${fx?'data-fx="'+i+'"':''}>
      ${fx&&t.fx.length>1?'<span class="fx-grip" title="Drag to reorder effects" aria-hidden="true"></span>':''}
      <div class="panel" data-unit="${u.id}" data-type="${u.type}" data-open="${expanded}" aria-label="${model(u)}"></div>
      <button class="more" data-act="tools" title="Settings · Right-click panel" aria-expanded="${tools}" aria-label="Settings for ${model(u)}">⋮</button>
      ${!fx&&isSynth(t)?`<div class="keys-bar">
        <button data-act="piano">Piano roll ↗</button>
        ${t.genomes?`<select data-pad aria-label="Pad preset"><option value="">Pad presets</option>${pads.map(([n],i)=>`<option value="${i}">${n}</option>`).join('')}</select>
        <button data-act="lab" aria-pressed="${ui.lab===t.id}">Genome</button>
        <button data-act="chord" title="Toggle a sustained minor ninth chord" aria-pressed="${ui.chord===t.id}">Hold Cm9</button>`:''}
        ${keyboard(t,ui)}
        </div>${ui.lab===t.id?laboratory(t):''}`:''}
      ${tools?`<div class="rack-tools"><div class="strip">
        ${fx?`<strong>${model(u)}</strong><button data-act="fold">${expanded?'Collapse':'Expand'}</button>`:
        `<button data-act="rename" title="Rename track">${name(t)} ✎</button>${ms(t)}<button data-act="fx">+ Effect</button>`}
        ${moves(fx?i:r,fx?t.fx.length:p.tracks.length)}
        <button data-act="tools">Done</button>
      </div><div class="params">${controls(u)}</div></div>`:''}
    </section>`
  }
  const total=p.tracks.reduce((n,t)=>n+t.fx.length,0)
  return `<div class="rack-title"><h2>${p.tracks.some(isSynth)?'Instrument':'Drum'} rack</h2><small>${p.tracks.length} instruments · ${total} FX</small></div>`+
    p.tracks.map((t,r)=>`<article data-row="${r}" style="${color(t)}">${panel(t,r)}
      ${t.fx.map((_,i)=>panel(t,r,i)).join('')}
      <button class="addfx" data-act="fx" title="Add effect to ${name(t)}">+ FX</button>
    </article>`).join('')+
    '<button class="add-drum" data-act="add">+　Add instrument</button><small class="rack-help">Drag FX headers to reorder　·　Right-click for settings　·　Double-click a control to reset</small>'
}

function miniature(t,c,length) {
  if(c<0)return '+'
  const pattern=t.patterns[c]
  if(!isSynth(t))return patterns[c]+'<div>'+seq(length,j=>
    `<i style="height:${pattern[j].on?pattern[j].velocity/1.27:0}%"></i>`)+'</div>'
  const notes=pattern.filter(s=>s.start<length)
  const low=Math.min(...notes.map(s=>s.note)),high=Math.max(...notes.map(s=>s.note))
  return patterns[c]+' · MIDI<svg viewBox="0 0 100 16" preserveAspectRatio="none">'+notes.map(s=>
    `<rect x="${100*s.start/length}" y="${(high-s.note)*13/Math.max(1,high-low)}" width="${Math.max(1,100*s.duration/length-.6)}" height="2.5"/>`).join('')+'</svg>'
}

function arranger(p,ui) {
  const t=p.tracks[ui.row],count=t.clips.length,c=t.clips[ui.slot]
  const clip=ui.editor==='clip'&&c>=0,auto=ui.editor==='automation'
  const links=t.clips.filter(v=>v===c).length
  const tools=mode(p)+`<button data-act="automation" aria-pressed="${auto}">Automations</button>
    <button data-act="bar">+ Slot</button><button data-act="shorten">− Slot</button>`+add
  return heading('Arranger',count+' slots / '+p.length+' steps',tools)+
    `<div class="scroll arrangement ${clip||auto?'docked':''}"><div class="timeline" style="--steps:${count};--w:${count*94}px">
    <div class="line"><strong>Tracks</strong>${seq(count,i=>`<button data-act="slot" data-slot="${i}" aria-pressed="${i===ui.slot}">${String(i+1).padStart(2,'0')}</button>`)}</div>
    ${p.tracks.map((row,r)=>`<div class="line" data-row="${r}" style="${color(row)}">${label(row,r)}
      ${row.clips.map((value,i)=>`<button class="clip ${r===ui.row&&i===ui.slot?'focus':''}" data-slot="${i}" data-clip="${i}"
        title="${name(row)} · ${value<0?'Assign pattern':patterns[value]} · Open ${isSynth(row)?'piano roll':'drum sequencer'}">${miniature(row,value,p.length)}</button>`).join('')}</div>`).join('')}
    </div></div><div class="bank clip-bank" style="${color(t)}"><strong>${name(t)} / Slot ${ui.slot+1}</strong>
    ${patterns.map((a,i)=>`<button data-assign="${i}" aria-pressed="${c===i}">${a}</button>`).join('')}
    <button data-assign="-1">Clear</button>${clip&&links>1?`<small>${links} linked clips</small><button data-act="unlink" title="Copy to an empty pattern on this track">Unlink</button>`:''}
    ${clip||auto?'<button data-act="closeEditor">Close ×</button>':`<button data-act="edit" ${c<0?'disabled':''}>Open editor ↓</button>`}</div>
    ${clip||auto?`<section class="dock" style="${color(t)}">${clip?sequencer(editing(p,ui),ui,true):automationView(p,ui,'song')}</section>`:''}`
}

function mixer(p) {
  return heading('Mixer','Stereo / post FX',mode(p)) + `<div class="mixer">${[...p.tracks,null].map((t,r)=>
    `<div class="mix" data-row="${r}" style="${t?color(t):'--c:var(--mint)'}">
      ${t?label(t,r):'<strong>Master</strong>'}
      <div><meter id="m-${t?.id??'master'}" min="0" max="1" high=".94" optimum=".4" value="0"></meter>
      <label>Gain<input aria-label="Gain ${t?name(t):'Master'}" type="range" min="-60" max="6" step=".1" data-mix="gain" value="${t?t.gain:p.master}"><output>${t?t.gain:p.master} dB</output></label></div>
      ${t?`<label>Pan<input aria-label="Pan ${name(t)}" type="range" min="-1" max="1" step=".01" data-mix="pan" value="${t.pan}"><output>${Math.round(t.pan*100)}</output></label>`:'<small>Vector LD-1　/　−1 dB</small>'}
    </div>`).join('')}</div>`
}

function routing(p) {
  return heading('Routing','Drag effects to reorder · Click to open in rack · Alt + arrows to move',mode(p)) + p.tracks.map((t,r)=>
    `<div class="route ${t.fx.length>1?'reorderable':''}" data-row="${r}" style="${color(t)}"><button data-act="rack">${name(t)}</button>
    ${t.fx.map((f,i)=>`<button data-fx="${i}" data-act="rack" title="${t.fx.length>1?'Drag to reorder · ':''}Open ${model(f)} in rack" class="${f.params.bypass?'off':''}">${model(f)}${f.source?' ← '+name(p.tracks.find(x=>x.id===f.source)):''}</button>`).join('')}
    <button data-act="mix">Channel ${r+1}</button></div>`).join('')+
    '<div class="route">All channels → Master → Vector LD-1 → Stereo out</div>'
}

export const views = {rack,sequencer,arranger,mixer,routing}
