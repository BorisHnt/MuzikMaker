import { instruments, isSynth, modules } from './project.js'
import { byId, endOf, MAX_MIDI_BARS, MAX_STEPS, patternName } from './timeline.js'

const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const color=t=>instruments[t.type][1]
const label=(s,p)=>[1+Math.floor(s/p.division),1+Math.floor(s%(p.division)/(p.division/4)),1+s%(p.division/4)].join('.')
const button=(id,text,title,pressed)=>`<button data-arr="${id}" title="${title}" ${pressed===undefined?'':'aria-pressed="'+pressed+'"'}>${text}</button>`
const range=(start,length)=>`left:calc(var(--px) * ${start});width:calc(var(--px) * ${length})`

export function dimensions(p,ui) {
  const width=ui.wide?Math.max(590,innerWidth-265):590
  const bar=ui.barWidth??Math.min(192,width/Math.min(16,Math.max(4,p.arrangement.length/p.division)))
  const px=bar/p.division
  const steps=Math.min(MAX_STEPS,Math.max(Math.ceil(width/px),p.arrangement.length+4*p.division))
  return {px,steps,bar}
}

function thumbnail(t,c) {
  const notes=t.patterns[c.pattern],synth=isSynth(t)
  const low=Math.min(...notes.map(s=>s.note)),high=Math.max(...notes.map(s=>s.note))
  const id='score-'+c.id
  // Tile the source rather than expanding long loops into thousands of DOM nodes.
  const events=notes.map((s,i)=>{
    const x=synth?s.start:i
    if(x>=c.period||(!synth&&!s.on))return ''
    const h=synth?3:Math.max(2,s.velocity/127*17)
    const y=synth?(high-s.note)*15/Math.max(1,high-low):18-h
    return `<rect x="${x}" y="${y}" width="${synth?Math.max(.15,s.duration-.06):.58}" height="${h}"/>`
  }).join('')
  return `<svg viewBox="${c.offset} 0 ${c.length} 18" preserveAspectRatio="none" aria-hidden="true">
    <defs><pattern id="${id}" width="${c.period}" height="18" patternUnits="userSpaceOnUse">
      ${events}<path d="M0 0V18" stroke="currentColor" stroke-opacity=".5" stroke-dasharray="2 2" vector-effect="non-scaling-stroke"/>
    </pattern></defs><rect x="${c.offset}" width="${c.length}" height="18" fill="url(#${id})"/></svg>`
}

function trackRow(t,r,p,ui) {
  const links=new Map()
  for(const c of t.clips)links.set(c.pattern,(links.get(c.pattern)||0)+1)
  return `<div class="arr-row ${r===ui.row?'chosen':''}" data-row="${r}" style="--c:${color(t)}">
    <div class="arr-label">
      <button data-arr="track" title="Select track · Right-click to rename">${esc(t.name)}<small>${modules.get(t.type).name}</small></button>
      <div><button data-act="mute" aria-label="Mute ${esc(t.name)}" aria-pressed="${t.mute}">M</button>
      <button data-act="solo" aria-label="Solo ${esc(t.name)}" aria-pressed="${t.solo}">S</button>
      <button data-act="tap" title="Audition ${esc(t.name)}">▶</button>
      <i><b data-level="${t.id}"></b></i>
      <button data-act="replaceInstrument" title="Replace instrument" aria-label="Replace instrument on ${esc(t.name)}">↔</button>
      <button data-act="remove" aria-label="Delete track ${esc(t.name)}"
        title="${p.tracks.length===1?'Keep at least one track':'Delete track and its clips'}"
        ${p.tracks.length===1?'disabled':''}>×</button></div>
    </div>
    <div class="arr-lane" data-lane-row="${r}">${t.clips.map(c=>
      `<button class="clip ${ui.selected.has(c.id)?'focus':''}" data-clip="${c.id}" style="${range(c.start,c.length)}"
        title="${esc(c.name)} · ${label(c.start,p)} → ${label(endOf(c),p)} · Drag to move · Ctrl-drag to copy">
        <span>${links.get(c.pattern)>1?'↗ ':''}${esc(c.name)}</span>${thumbnail(t,c)}
        <i data-edge="left" title="Trim start"></i><i data-edge="right" title="Trim or loop"></i>
      </button>`).join('')}</div></div>`
}

function inspector(p,ui) {
  const t=p.tracks[ui.row],c=byId(t,ui.clip),many=ui.selected.size>1
  const close=button('close','×','Close editor')
  const split=button('split','Split','Split selected clips at playhead · Ctrl + E')
  const merge=many&&isSynth(t)&&t.clips.filter(c=>ui.selected.has(c.id)).length===ui.selected.size
  const actions=(merge?button('merge','Merge MIDI','Merge selected MIDI clips · Ctrl + J'):'')+
    button('duplicate','Duplicate','Ctrl + D')+button('delete','Delete','Delete selected clips')
  if(!c||many)return `<div class="arr-empty" style="--c:${color(t)}">
    <strong>${many?ui.selected.size+' clips':esc(t.name)+' · '+label(ui.at,p)}</strong>
    ${many?split+actions:`${button('create','+ Clip','Create a new independent clip at the insertion point')}
    <select data-arr-field="insert" aria-label="Insert existing pattern"><option value="">+ Pattern…</option>
      ${t.patterns.map((a,i)=>a?`<option value="${i}">Pattern ${patternName(i)}</option>`:'').join('')}</select>`}
    ${ui.editor?close:''}</div>`
  const links=t.clips.filter(x=>x.pattern===c.pattern).length
  const field=(k,title,min,max,unit='')=>`<label>${title}<span><input title="${k==='length'?'Clip length in steps':k==='period'?'Source loop in steps':k==='start'?'First step in the song':title}" type="number" data-arr-field="${k}" min="${min}" max="${max}" value="${k==='start'?c.start+1:c[k]}">${unit}</span></label>`
  return `<div class="clip-inspector" style="--c:${color(t)}">
    <div><input aria-label="Clip name" data-arr-field="name" maxlength="32" value="${esc(c.name)}">
      <small>${isSynth(t)?'MIDI':'DRUM'} · ${label(c.start,p)} → ${label(endOf(c),p)}</small>
      ${links>1?button('unlink',links+' linked · Unlink','Make this pattern independent'):'<small>Pattern '+patternName(c.pattern)+'</small>'}
    </div>
    ${field('start','Start',1,MAX_STEPS)}${field('length','Steps',1,MAX_STEPS)}
    ${field('period','Cycle',1,isSynth(t)?Math.max(c.period,MAX_MIDI_BARS*p.division):32)}
    ${isSynth(t)?field('transpose','Pitch',-48,48,'st'):''}
    ${field('velocity','Velocity',0,200,'%')}
    <div class="arr-actions">${button('edit',ui.editor==='clip'?'Close editor ↑':'Open editor ↓','Toggle clip editor')}
      ${split}${actions}</div>
  </div>`
}

export function timelineView(p,ui) {
  const a=p.arrangement,{px,steps,bar}=dimensions(p,ui),{loop}=a
  const stride=2**Math.max(0,Math.ceil(Math.log2(25/bar)))
  const ticks=Array.from({length:Math.ceil(steps/p.division/stride)},(_,i)=>
    `<b style="left:${i*stride*bar}px">${String(i*stride+1).padStart(2,'0')}</b>`).join('')
  const sections=a.sections.map((s,i)=>`<button data-section="${i}" style="${range(s.start,(a.sections[i+1]?.start??a.length)-s.start)}" title="Jump to ${esc(s.name)} · Right-click to rename or remove">${esc(s.name)}</button>`).join('')
  const mini=p.tracks.map((t,r)=>t.clips.map(c=>`<rect x="${c.start}" y="${r}" width="${c.length}" height=".72" fill="${color(t)}"/>`).join('')).join('')
  return `<div class="arr-heading"><div><h2>Arranger</h2><small>${Math.ceil(a.length/p.division)} bars · ${p.tracks.length} tracks</small></div>
    <select data-arr-field="snap" aria-label="Timeline snap">${[1,2,4,8,16,32].filter(v=>v<=p.division).map(v=>
      `<option value="${v}" ${v===ui.grid?'selected':''}>Snap 1/${v}</option>`).join('')}</select>
    ${p.song?'':'<button data-act="mode">Play song</button>'}
    ${button('loop','Loop ↻','Drag across the ruler to set the playback loop · Ctrl + L loops the selection',loop.enabled)}
    ${button('follow','Follow','Keep playhead in view',ui.follow)}
    ${button('cutTool','Cut clips','Click a clip to cut at the grid · Alt cuts at one-step resolution · Esc exits',ui.cutClips)}
    <div class="zoom-tools">${button('out','−','Zoom out')}${button('fit','Fit','Fit song')}${button('in','+','Zoom in')}</div>
    ${button('wide','⛶','Expand workspace',ui.wide)}
    <button data-act="add">+ Instrument</button></div>
    <div class="overview"><div>Song overview<small></small></div>
      <div class="map" title="Drag to navigate"><svg viewBox="0 0 ${steps} ${p.tracks.length}" preserveAspectRatio="none">${mini}</svg><i></i><b></b></div></div>
    <div class="scroll arrangement ${ui.cutClips?'cutting-clips ':''}${ui.editor?'docked':''}"><div class="timeline" style="--px:${px}px;--bar:${bar}px;--size:${steps*px}px;--end:${a.length*px}px;--fine:${px>=7?px:bar/4}px">
      <div class="arr-row time-head"><div class="arr-label">Tracks <small>M　 S　 ▶　 LEVEL</small></div>
        <div class="time-scale"><div class="sections">${sections||'<button data-arr="section">+ Add section at playhead</button>'}</div>
        <div class="time-ruler" title="Click to seek · Drag to loop">${ticks}
        <i class="loop-range ${loop.enabled?'enabled':''}" style="${range(loop.start,loop.end-loop.start)}"></i></div></div></div>
      ${p.tracks.map((t,r)=>trackRow(t,r,p,ui)).join('')}
      <div class="play-line"></div><i class="clip-cut-line" hidden></i>
    </div></div>
    <div class="arr-tools">${button('section','+ Section','Add a named marker at the playhead')}
      ${button('automation','Automations','Edit song curves',ui.editor==='automation')}
      ${button('bars','+ 4 bars','Extend song')}${button('crop','Trim end','Remove empty bars after the last clip')}
      <small>${ui.cutClips?'Click a clip to cut it · Alt for one-step cuts · Esc to exit':'Double-click or drag to create · Ctrl + drag to copy'}</small></div>
    ${inspector(p,ui)}`
}
