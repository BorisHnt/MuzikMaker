import { Biquad, TAU, clamp } from '../dsp/src/core.js'
import { setRelayFilters } from '../dsp/src/effects/relay-dl4.js'
import { relayAliases, relayBpm, relayCross, relayLfoShape, relayParameters as specs, relayPresetPatch,
  relayPresets, relaySeconds } from '../dsp/src/effects/relay-parameters.js'
import { chromaResponse } from '../dsp/src/effects/chroma-v2.js'
import { relaySnapshot } from './relay.js'

const ns='http://www.w3.org/2000/svg'
const ink='#243b39',mint='#9ce0c8',amber='#d9a15f',teal='#408c83',cream='#e6e7df'
const divisions=[.125,.25,.5,1,2],labels=['1/32','1/16','1/8','1/4','1/2']
const pct=n=>Math.round(n*100)+'%'
const time=n=>(1000*n).toFixed(1)+' ms'
const signed=(n,d=0)=>(n>=0?'+':'')+n.toFixed(d)
const hz=n=>n>=1000?(n/1000).toFixed(2)+' kHz':Math.round(n)+' Hz'
const beat=n=>labels[divisions.indexOf(n)]??(+n.toFixed(3))+' bt'
const setting=(key,v)=>clamp(specs[key].step?Math.round(v):v,specs[key].min,specs[key].max)

const presets=Object.keys(relayPresets).map(name=>[name,Object.entries(relayPresetPatch(name))
  .filter(([key])=>!Object.hasOwn(relayAliases,key))])

function shape(tag,attributes) {
  const node=document.createElementNS(ns,tag)
  for(const [key,value] of Object.entries(attributes))node.setAttribute(key,value)
  return node
}

function pathString(steps,point) {
  return Array.from({length:steps+1},(_,i)=>(i?'L':'M')+point(i/steps).map(n=>n.toFixed(2)).join(' ')).join('')
}

export function relayFolded(panel,artwork) {
  panel.innerHTML='<div class="relay-folded"><button type="button" data-act="fold">RELAY <span>DL–4 / V2</span></button></div>'
  const template=document.createElement('template')
  template.innerHTML=artwork
  const logo=shape('svg',{viewBox:'18 20 29 20',width:29,height:20,'aria-hidden':true})
  logo.append(template.content.querySelector('[data-relay-art="2"]'))
  panel.querySelector('button').prepend(logo)
}

export function mountRelayFace(panel,unit,artwork,actions) {
  const p=unit.params
  const face=document.createElement('div')
  face.className='relay-face'
  face.innerHTML=artwork.replaceAll('relay-art-',unit.id+'-relay-art-')
  panel.append(face)
  const svg=face.firstElementChild
  svg.setAttribute('aria-hidden','true')
  const art=new Map([...svg.querySelectorAll('[data-relay-art]')].map(e=>[+e.dataset.relayArt,e]))
  const box=i=>art.get(i).dataset.box.split(',').map(Number)
  const update=[]
  let editor,editorAnchor,lastTap=0,tapIntervals=[]
  const inkLayer=i=>art.get(i).querySelector('text')
  function text(i,value) {
    const node=inkLayer(i)
    if(node.textContent===value)return
    node.removeAttribute('textLength')
    node.textContent=value
  }
  function at(node,index,rect=box(index)) {
    const [x,y,w,h]=rect
    Object.assign(node.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'})
    node.classList.add('relay-hit')
    face.append(node)
    return node
  }
  function button(label,index,action,rect) {
    const el=document.createElement('button')
    el.type='button'
    el.setAttribute('aria-label',label)
    el.title=label
    el.onclick=e=>{e.stopPropagation();action(el)}
    return at(el,index,rect)
  }
  function choose(label,index,active,action,{dark=false,disable=()=>false}={}) {
    const el=button(label,index,action)
    const rect=art.get(index).querySelector('.fills rect')
    const stroke=art.get(index).querySelector('defs rect')
    update.push(()=>{
      const on=!!active()
      el.disabled=disable()
      el.setAttribute('aria-pressed',String(on))
      rect.style.fill=on?teal:dark?'#1d3734':cream
      if(stroke)stroke.style.stroke=on?teal:dark?'#42605a':'#a5b0a7'
      inkLayer(index+1).style.fill=on?'#eef3e7':dark?mint:ink
      art.get(index).style.opacity=art.get(index+1).style.opacity=el.disabled?'.56':'1'
    })
    return el
  }
  function commit() {
    actions.commit()
    refresh()
  }
  function change(patch) {
    Object.assign(p,patch)
    commit()
  }
  function closeEditor() {
    editor?.remove()
    editorAnchor?.focus({preventScroll:true})
    editor=editorAnchor=null
  }
  function openEditor(anchor,title) {
    editor?.remove()
    editorAnchor=anchor
    editor=document.createElement('section')
    editor.className='relay-editor'
    editor.setAttribute('aria-label',title)
    const header=document.createElement('header')
    header.textContent=title
    const close=document.createElement('button')
    close.type='button'
    close.setAttribute('aria-label','Close settings')
    close.textContent='×'
    close.onclick=closeEditor
    header.append(close)
    editor.append(header)
    face.append(editor)
    editor.style.left=Math.min(anchor.offsetLeft,546)+'px'
    editor.style.top=Math.min(anchor.offsetTop+anchor.offsetHeight+6,462)+'px'
    editor.onclick=e=>e.stopPropagation()
    editor.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();closeEditor()}}
    return editor
  }
  function field(parent,name,key,{items,scale=1,unit=''}={}) {
    const label=document.createElement('label')
    label.textContent=name+(unit?' ('+unit+')':'')
    const choices=items??specs[key].labels?.map((v,i)=>[i,v])
    const el=document.createElement(choices?'select':'input')
    if(choices)for(const [v,label] of choices)el.add(new Option(label,v))
    else {
      el.type='number'
      el.step='any'
      el.min=specs[key].min*scale
      el.max=specs[key].max*scale
    }
    el.value=p[key]*scale
    el.onchange=()=>{
      if(el.value!=='')change({[key]:setting(key,+el.value/scale)})
      el.value=p[key]*scale
    }
    el.ondblclick=()=>{
      change({[key]:specs[key].default})
      el.value=p[key]*scale
    }
    label.append(el)
    parent.append(label)
    return el
  }
  function range(label,index,getKey,format,{rect,log=false,edit}={}) {
    const el=document.createElement('input')
    el.type='range'
    el.setAttribute('aria-label',label)
    const receive=value=>{
      const key=getKey(),{min,max}=specs[key]
      const raw=log?min*(max/min)**value:min+(max-min)*value
      p[key]=setting(key,raw)
      actions.preview()
      refresh()
    }
    el.min=0;el.max=1;el.step=.001
    el.oninput=e=>{e.stopPropagation();receive(+el.value)}
    el.onchange=e=>{e.stopPropagation();commit()}
    el.onpointerdown=e=>{
      if(e.button!==0||el.disabled)return
      e.preventDefault()
      el.focus({preventScroll:true})
      el.setPointerCapture(e.pointerId)
      const initial=+el.value
      let moved=false
      el.onpointermove=ev=>{
        const offset=ev.clientX-e.clientX+e.clientY-ev.clientY
        if(!moved&&Math.abs(offset)<2)return
        moved=true
        receive(clamp(initial+offset/(ev.shiftKey?1600:200),0,1))
      }
      el.onlostpointercapture=()=>{
        el.onpointermove=null
        if(moved)commit()
      }
    }
    el.ondblclick=()=>{
      const k=getKey()
      if(k)change({[k]:specs[k].default})
    }
    el.onkeydown=e=>{
      if(e.key==='Enter'&&edit){e.stopPropagation();edit(el)}
    }
    update.push(()=>{
      const key=getKey()
      el.disabled=!key
      if(!key)return
      const {min,max}=specs[key],v=p[key]
      el.value=log?Math.log(v/min)/Math.log(max/min):(v-min)/(max-min)
      el.setAttribute('aria-valuetext',format(v,key))
      el.title=label+' · '+format(v,key)+(edit?' · Enter to edit':'')
    })
    return at(el,index,rect)
  }
  function knob(label,index,key,format,normalize,keyLog=false) {
    const el=range(label,index,key,format,{log:keyLog,edit:anchor=>{
      const parameter=key()
      field(openEditor(anchor,label),label,parameter,{unit:specs[parameter].unit}).focus()
    }})
    const hand=art.get(index).querySelector('[data-relay-hand] path')
    const arc=art.get(index).querySelector('[data-relay-arc] path')
    const [x,y,w,h]=box(index),cx=x+w/2,cy=y+h/2-1
    const tint=[72,139].includes(index)?'#bc723f':teal
    arc.style.fill='none';arc.style.stroke=tint;arc.style.strokeWidth=3
    hand.style.fill='none';hand.style.stroke=ink;hand.style.strokeWidth=2;hand.style.strokeLinecap='round'
    update.push(()=>{
      const value=p[key()]
      const frac=clamp(normalize(value,key()),0,1)
      const polar=(t,r,dy=0)=>{
        const angle=(-225+270*t)*Math.PI/180
        return [cx+Math.cos(angle)*r,cy+dy+Math.sin(angle)*r].map(n=>n.toFixed(2)).join(' ')
      }
      arc.setAttribute('d','M'+polar(0,19,1)+'A19 19 0 '+(frac>2/3?1:0)+' 1 '+polar(frac,19,1))
      hand.setAttribute('d','M'+cx+' '+cy+'L'+polar(frac,10))
      text(index+2,format(value,key()))
    })
    return el
  }

  button('Relay presets',6,anchor=>{
    const window=openEditor(anchor,'Relay presets')
    const list=document.createElement('select')
    list.setAttribute('aria-label','Relay preset')
    list.add(new Option('Custom',''))
    for(const [name] of presets)list.add(new Option(name,name))
    list.value=activePreset()??''
    list.onchange=()=>{if(list.value)change(relayPresetPatch(list.value));closeEditor()}
    window.append(list)
    list.focus()
  })
  const compare=button('Compare A/B',8,()=>{
    const active=unit.relayAB
    const next=relaySnapshot(p)
    if(active)Object.assign(p,active.params)
    unit.relayAB={slot:active?.slot==='B'?'A':'B',params:next}
    commit()
  })
  choose('Freeze delay',10,()=>p.freeze,()=>change({freeze:1-p.freeze}))
  choose('Relay active',12,()=>!p.bypass,()=>change({bypass:1-p.bypass}))
  for(const [i,side] of ['L','R'].entries()) {
    const k=24*i,isLinked=()=>i===1&&!!p.link
    const selected=key=>p[key+(isLinked()?'L':side)]
    const disable=()=>isLinked()||!p['sync'+side]
    for(const [id,value,label] of [[18,1,'Sync'],[20,0,'Milliseconds']]){
      choose(label+' '+side,id+k,()=>selected('sync')===value,()=>change({['sync'+side]:value}),{disable:isLinked})
    }
    for(const [j,value] of divisions.entries()) {
      choose(side+' '+labels[j],25+k+2*j,()=>selected('sync')&&selected('division')===value,
        ()=>change({['division'+side]:value}),{disable})
    }
    for(const [id,value,label] of [[35,1,'Dotted'],[37,2,'Triplet']]){
      choose(label+' '+side,id+k,()=>selected('sync')&&selected('rhythm')===value,
        ()=>change({['rhythm'+side]:p['rhythm'+side]===value?0:value}),{disable})
    }
    const key=()=>p['sync'+side]?'division'+side:'time'+side
    range(side+' delay time',22+k,()=>isLinked()?null:key(),(v,key)=>key.startsWith('time')?time(v):beat(v),
      {log:true,edit:anchor=>{
        const name=key(),free=name.startsWith('time')
        field(openEditor(anchor,side+' delay time'),free?'Delay':'Division',name,
          {scale:free?1000:1,unit:free?'ms':'beats'}).focus()
      }})
    range(side+' offset',40+k,()=>isLinked()?null:'offset'+side,v=>signed(v)+'%',
      {rect:[121+266*i,193,131,25],edit:anchor=>field(openEditor(anchor,side+' offset'),'Offset','offset'+side,{unit:'%'}).focus()})
    update.push(()=>{
      const sync=selected('sync')
      text(23+k,sync?beat(selected('division'))+['',' D',' T'][selected('rhythm')]:'MS')
      text(24+k,time(relaySeconds(p,i,relayBpm(p,actions.bpm()))))
      text(40+k,signed(selected('offset'))+'%')
    })
  }
  knob('Feedback',66,()=>'feedback',pct,n=>n)
  knob('Dry/wet',69,()=>'mix',pct,n=>n)
  knob('Output gain',72,()=>'outputDb',v=>signed(v,1)+' dB',v=>.5+v/(v<0?48:24))
  choose('Link left and right',76,()=>p.link,()=>change({link:1-p.link}))
  button('Tap BPM settings',78,anchor=>{
    const window=openEditor(anchor,'Tap BPM')
    const source=field(window,'Tempo source','bpmSource')
    const bpm=field(window,'Local tempo','bpm',{unit:'BPM'})
    const tap=document.createElement('button')
    tap.type='button'
    tap.textContent='Tap tempo'
    window.append(tap)
    const enableTap=()=>{
      bpm.disabled=tap.disabled=!p.bpmSource
    }
    source.addEventListener('change',enableTap)
    enableTap()
    tap.onclick=()=>{
      const now=performance.now(),dt=now-lastTap
      lastTap=now
      if(dt<200||dt>2000){tapIntervals=[];return}
      tapIntervals.push(dt)
      if(tapIntervals.length>4)tapIntervals.shift()
      const mean=tapIntervals.reduce((sum,n)=>sum+n,0)/tapIntervals.length
      change({bpm:setting('bpm',Math.round(600000/mean)/10)})
      bpm.value=p.bpm
    }
    source.focus()
  })
  const routing=['Stereo','Ping Pong','Cross']
  for(const [value,index] of [83,85,87].entries()) {
    choose(routing[value],index,()=>p.routing===value,anchor=>{
      if(value===2&&p.routing===2)field(openEditor(anchor,'Cross feedback'),'Cross','cross').focus()
      else change({routing:value})
    },{dark:true})
  }
  for(const [value,index] of [100,102,104].entries()) {
    choose(specs.transition.labels[value],index,()=>p.transition===value,()=>change({transition:value}),{dark:true})
  }
  button('Tail bypass settings',106,anchor=>field(openEditor(anchor,'Delay tails'),'Keep tails on bypass','tails').focus(),
    [544,400,146,25])
  choose('Feedback filter',111,()=>p.filterEnabled,()=>change({filterEnabled:1-p.filterEnabled}))
  button('Filter configuration',110,anchor=>{
    const window=openEditor(anchor,'Feedback filter')
    field(window,'Filter enabled','filterEnabled')
    field(window,'Legacy OnePole','legacyFilter')
    field(window,'Q','filterQ')
    window.querySelector('select').focus()
  })
  for(const [key,index,label,format] of [
    ['hpHz',115,'High-pass frequency',hz],['lpHz',117,'Low-pass frequency',hz],['filterQ',119,'Filter Q',v=>v.toFixed(2)]
  ]){
    const legacyControl=key!=='lpHz'
    range(label,index,()=>p.filterEnabled&&!(p.legacyFilter&&legacyControl)?key:null,format,
      {rect:[box(index)[0],559,98,33],log:key!=='filterQ',
        edit:anchor=>field(openEditor(anchor,label),label,key,{unit:specs[key].unit}).focus()})
    update.push(()=>text(index,p.legacyFilter&&legacyControl?'—':format(p[key])))
  }
  choose('Sync LFO to tempo',122,()=>p.lfoSync,()=>change({lfoSync:1-p.lfoSync}))
  button('LFO waveform',124,anchor=>field(openEditor(anchor,'LFO waveform'),'Shape','lfoShape').focus())
  knob('LFO rate',126,()=>p.lfoSync?'lfoDivision':'lfoRateHz',(v,k)=>k==='lfoDivision'?beat(v):v.toFixed(2)+' Hz',
    (v,k)=>k==='lfoDivision'?clamp(.5+Math.log2(v/2)/10,0,1):Math.log(v/.01)/Math.log(2000),true)
  knob('Time modulation',129,()=>'lfoTimeDepth',v=>pct(v/50),v=>v/50)
  knob('Filter modulation',132,()=>'lfoFilterDepth',v=>pct(v/4),v=>v/4)
  knob('Stereo width',136,()=>'width',pct,v=>v/2)
  knob('Ducking',139,()=>'duck',pct,v=>v)
  range('Ducking release',143,()=>'duckReleaseMs',v=>Math.round(v)+' ms',
    {rect:[632,569,83,37],log:true,edit:anchor=>field(openEditor(anchor,'Ducking release'),'Release','duckReleaseMs',{unit:'ms'}).focus()})
  choose('HQ interpolation',144,()=>p.hq,()=>change({hq:1-p.hq}))
  button('Mix law',70,anchor=>field(openEditor(anchor,'Dry/wet mix'),'Mix law','mixLaw').focus())

  const plots=mountRelayPlots(art,p,actions.bpm,text)
  function activePreset() {
    return presets.find(([,values])=>values.every(([key,value])=>p[key]===value))?.[0]
  }
  function refresh() {
    for(const paint of update)paint()
    const preset=activePreset()
    text(7,(preset==='Tape / Crossed Signal'?'TAPE / Crossed Signal':preset??'Custom')+'  ▾')
    text(9,unit.relayAB?'A / B · '+unit.relayAB.slot:'A / B')
    compare.setAttribute('aria-pressed',String(unit.relayAB?.slot==='B'))
    text(13,p.bypass?'○ BYPASS':'● ACTIVE')
    text(77,p.link?'LINKED':'UNLINK')
    text(79,'TAP '+Math.round(relayBpm(p,actions.bpm())))
    text(112,p.filterEnabled?'● ON':'○ OFF')
    text(123,p.lfoSync?'SYNC':'FREE')
    text(143,Math.round(p.duckReleaseMs)+' ms')
    plots.refresh()
  }
  panel.refresh=refresh
  panel.meter=(_,stats)=>plots.meter(stats)
  refresh()
}

function mountRelayPlots(art,p,bpm,text) {
  const echoes=shape('g',{'data-relay-plot':'echoes'})
  const wet=shape('g',{'data-relay-plot':'wet'})
  const filter=shape('path',{fill:'none',stroke:mint,'stroke-width':1.65,'data-relay-plot':'filter'})
  const shade=shape('path',{fill:mint,opacity:.08})
  const waveform=shape('path',{fill:'none',stroke:mint,'stroke-width':1.5,'data-relay-plot':'lfo'})
  const phase=shape('circle',{r:2.5,fill:amber,visibility:'hidden'})
  const points=[0,1].map(()=>shape('circle',{r:4,fill:'#203c37',stroke:amber,'stroke-width':1.8}))
  art.get(89).append(echoes,wet)
  art.get(113).append(shade,filter,...points)
  art.get(125).append(waveform,phase)
  const hp=new Biquad(),lp=new Biquad()
  let horizon=3,rate=48000,history=[]
  const origin=67,width=704,baselines=[333,374],peaks=[mint,amber]
  const xAt=t=>origin+width*t/horizon
  const filterX=frequency=>25+294*Math.log(clamp(frequency,20,20000)/20)/Math.log(1000)
  function echoPlot() {
    const tempo=relayBpm(p,bpm())
    const delays=[relaySeconds(p,0,tempo),relaySeconds(p,1,tempo)]
    horizon=Math.max(3,Math.ceil(Math.max(...delays)*2))
    text(82,'0–'+horizon.toFixed(1)+' s / predicted repeats')
    text(106,'TAIL / '+horizon.toFixed(1)+' s VIEW')
    for(let i=0;i<7;i++)text(92+i,(horizon*i/6).toFixed(1))
    const cross=relayCross(p),gain=p.freeze?.998:p.feedback,shown=[new Map(),new Map()]
    let taps=delays.map((t,ch)=>({t,ch,amp:1}))
    // The preview uses the same delay lengths and crossfeed matrix as the loop.
    for(let repeat=0;repeat<12&&taps.length;repeat++) {
      const next=new Map()
      for(const {t,ch,amp} of taps) {
        if(t>horizon||amp<.018)continue
        const x=Math.round(xAt(t)*2)/2
        shown[ch].set(x,Math.min(1,(shown[ch].get(x)??0)+amp))
        for(let side=0;side<2;side++) {
          const time=t+delays[side],value=amp*gain*(side===ch?1-cross:cross)
          if(time>horizon||value<.018)continue
          const key=Math.round(time*10000)*2+side
          if(next.has(key))next.get(key).amp+=value
          else next.set(key,{t:time,ch:side,amp:value})
        }
      }
      taps=Array.from(next.values())
    }
    const envelope=pathString(48,k=>[origin+width*k,baselines[0]-38*gain**(horizon*k/Math.max(...delays))])
    echoes.replaceChildren(shape('path',{d:envelope,fill:'none',stroke:mint,'stroke-width':1,
      'stroke-dasharray':'3 4',opacity:.63}))
    for(const [ch,marks] of shown.entries()) {
      // The reference originates at the input, with the delayed taps offset to their actual times.
      for(const [x,amp] of [[origin,1],...marks]) {
        const y=baselines[ch]-36*amp,color=peaks[ch]
        echoes.append(shape('line',{x1:x,x2:x,y1:y,y2:baselines[ch],stroke:color,'stroke-width':2.4}),
          shape('circle',{cx:x,cy:y,r:1.9,fill:color}))
      }
    }
  }
  function filterPlot(highpass=p.hpHz,lowpass=p.lpHz) {
    const low=clamp(lowpass,20.2,Math.min(20000,rate*.45))
    const high=clamp(highpass,20,low/1.01)
    setRelayFilters(hp,lp,rate,highpass,lowpass,p.filterQ)
    const response=t=>{
      if(!p.filterEnabled)return 0
      const w=TAU*(20*1000**t)/rate,cos=Math.cos(w),sin=Math.sin(w)
      if(!p.legacyFilter)return chromaResponse(hp,cos,sin)+chromaResponse(lp,cos,sin)
      const pole=Math.exp(-TAU*low/rate)
      return 20*Math.log10((1-pole)/Math.hypot(1-pole*cos,pole*sin))
    }
    const curve=pathString(96,t=>[25+294*t,clamp(492-2.25*response(t),480,542)])
    filter.setAttribute('d',curve)
    shade.setAttribute('d',curve+'L319 550L25 550Z')
    for(const [i,frequency] of [high,low].entries()) {
      const e=points[i],x=filterX(frequency)
      e.setAttribute('cx',x)
      e.setAttribute('cy',clamp(492-2.25*response((x-25)/294),480,542))
      e.setAttribute('visibility',p.filterEnabled&&!(p.legacyFilter&&i===0)?'visible':'hidden')
    }
    text(115,p.legacyFilter?'—':hz(high)+(high!==highpass?' *':''))
    text(117,hz(low)+(low!==lowpass?' *':''))
  }
  function lfoPlot(hold=0) {
    waveform.setAttribute('d',pathString(120,t=>[356+240*t,498.5-14*relayLfoShape(p.lfoShape,(2*t)%1,hold)]))
  }
  function refresh() {
    echoPlot()
    filterPlot()
    lfoPlot()
  }
  function meter(stats) {
    if(!stats) {
      if(history.length) {
        wet.replaceChildren()
        history=[]
        phase.setAttribute('visibility','hidden')
        refresh()
      }
      return
    }
    const {wetL,wetR,hpHz,lpHz,lfo,rate:sampleRate}=stats
    rate=sampleRate
    history.push([wetL,wetR])
    const frames=Math.round(horizon*40)
    if(history.length>frames)history.splice(0,history.length-frames)
    text(82,'0–'+horizon.toFixed(1)+' s / predicted + wet')
    wet.replaceChildren(...baselines.map((y,i)=>shape('path',{
      d:history.map((point,j)=>(j?'L':'M')+
        (origin+width*(frames-history.length+j)/frames).toFixed(2)+' '+(y-32*clamp(point[i],0,1)).toFixed(2)).join(''),
      fill:'none',stroke:i?'#ffcd91':'#effaf2','stroke-width':1.15,opacity:.82
    })))
    filterPlot(hpHz,lpHz)
    if(p.lfoShape===3)lfoPlot(lfo)
    phase.setAttribute('cx',356+120*stats.phase)
    phase.setAttribute('cy',498.5-14*lfo)
    phase.setAttribute('visibility','visible')
  }
  return {refresh,meter}
}
