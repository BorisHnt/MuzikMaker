import { clamp } from '../dsp/src/core.js'
import { chromaCutType, chromaFFTSizes, chromaFrequencies, chromaModes, chromaPresets, chromaRanges, chromaSlopes, chromaTrace, chromaTypes } from '../dsp/src/effects/chroma-v2.js'
import { spectrumAnalyzer } from './spectral-field.js'

const bandKeys=['type','freq','gain','q','slope']
const bandNum=b=>String(b).padStart(2,'0')
const hz=n=>n>=1000?+(n/1000).toFixed(2)+' kHz':Math.round(n)+' Hz'
const db=n=>(n>0?'+':'')+n.toFixed(1)+' dB'
const graph={x:34,y:10,w:709,h:222}
const logPosition=frequency=>Math.log10(frequency/20)/3
const frequencyAt=position=>20*1000**position
const gridFrequencies=[20,50,100,200,500,1000,2000,5000,10000,20000]
const xFor=frequency=>graph.x+logPosition(frequency)*graph.w
const yFor=(gain,range)=>graph.y+(1-clamp(gain/range,-1,1))*graph.h/2
const presetNames=Object.keys(chromaPresets)
const gainTypes=[0,1,2]
const icon='<svg viewBox="26 18 26 18" width="26" height="18" aria-hidden="true"><path fill="#ffb574" d="M26 28.53l4.88-2.99 1.62 2.99 4.88-2.99 1.62 2.99 4.88-2.99 1.62 2.99 1.04-.64v-8.46h1.25v7.7l.78-.48V18h1.25v7.88l.56-.34L52 28.53v7.15h-2.34v-5.07h-3.58v5.07h-2.33v-5.07h-3.58v5.07h-2.34v-5.07h-3.58v5.07h-2.34v-5.07h-3.57v5.07H26Z"/></svg>'

export function chromaFace(open) {
  const button=(key,title,label=title)=>`<button data-chroma="${key}" aria-label="${label}">${title}</button>`
  const menu=(key,label,options)=>`<select data-chroma="${key}" aria-label="${label}">${options.map((name,i)=>`<option value="${i}">${name}</option>`).join('')}</select>`
  const dial=(key,label)=>`<label class="chroma-dial"><span class="chroma-dial-ring"><input data-chroma-dial="${key}" type="range" min="0" max="1" step="any" aria-label="${label}"></span><span>${label}</span><button type="button" class="chroma-value" data-chroma-value="${key}" aria-label="Enter ${label} value"></button></label>`
  const header=`<div class="chroma-rail"><button class="chroma-title" data-act="fold" aria-expanded="${open}">${icon}<span><strong>CHROMA</strong><small>EQ / 16-BAND PARAMETRIC</small></span></button>
    ${open?`<div class="chroma-rail-controls">
      ${menu('preset','Chroma preset',[...presetNames,'Custom'])}
      ${menu('mode','EQ channel',chromaModes)}
      ${button('undo','Undo','Undo last project edit')}${button('compare','A / B','Compare settings A and B')}
      ${button('bypass','Bypass','Bypass Chroma V2')}${button('power','● Active','Chroma power')}
    </div>`:'<small class="chroma-closed">Open Chroma V2</small>'}</div>`
  if(!open)return header
  return `${header}
    <section class="chroma-analyzer" aria-label="Chroma spectrum and frequency response">
      <div class="chroma-analyzer-tools"><h3>Frequency response</h3>${menu('fft','Spectrum FFT size',chromaFFTSizes.map(n=>'FFT '+n))}<span>PRE / POST · dBFS</span>
        ${button('pre','Pre','Input spectrum')}${button('post','Post','Output spectrum')}
        ${menu('range','Response range',chromaRanges.map(n=>'± '+n+' dB'))}
      </div>
      <div class="chroma-chart">
        <svg viewBox="0 0 776 252" preserveAspectRatio="none" aria-hidden="true">
          <g class="chroma-grid">${Array.from({length:31},(_,i)=>`<path d="M${graph.x+graph.w*i/30} 10V232"/>`).join('')}
            ${[1,.5,0,-.5,-1].map((value,i)=>`<path class="${value===0?'zero':''}" d="M34 ${yFor(value,1)}H743"/><text data-chroma-gain-label="${value}" x="8" y="${13+i*55.5}"></text>`).join('')}
            ${gridFrequencies.map(f=>`<text x="${xFor(f)}" y="247" text-anchor="middle">${f>=1000?f/1000+'k':f}</text>`).join('')}
          </g>
          <path class="chroma-pre" data-chroma-spectrum="pre"/><path class="chroma-post" data-chroma-spectrum="post"/>
          ${chromaFrequencies.map((_,i)=>`<path class="chroma-band-line" data-chroma-curve="${i+1}"/>`).join('')}
          <path class="chroma-area"/><path class="chroma-sum"/>
        </svg>
        ${chromaFrequencies.map((_,i)=>`<button class="chroma-point" data-chroma-point="${i+1}" aria-label="Adjust band ${i+1}" hidden>${i+1}</button>`).join('')}
      </div>
    </section>
    <div class="chroma-edit">
      <div class="chroma-edit-band"><h3></h3><small></small>
        <div>${menu('type','Band filter type',chromaTypes.map(t=>t[1]))}${button('solo','Solo','Audition this band')}${button('reset','Reset','Reset this band')}</div>
      </div>
      ${dial('freq','Freq')}${dial('gain','Gain')}
      <div class="chroma-width">${dial('q','Q / Width')}<label class="chroma-slope" hidden>Slope ${menu('slope','Cut slope',chromaSlopes.map(s=>s+' dB/oct'))}</label></div>
      ${dial('output','Output')}
    </div>
    <div class="chroma-bank-head"><h3>Band bank</h3><span></span><small>Select band to edit</small></div>
    <div class="chroma-bank">${chromaFrequencies.map((_,i)=>`<div class="chroma-band" data-chroma-band="${i+1}">
      <button class="chroma-band-select" data-chroma-select="${i+1}" aria-label="Select band ${i+1}"><b>${bandNum(i+1)}</b><small></small><strong></strong><span></span></button>
      <button class="chroma-band-toggle" data-chroma-enable="${i+1}" aria-label="Enable band ${i+1}"></button>
    </div>`).join('')}</div>
    <div class="chroma-foot"><span>Minimum phase</span><span data-chroma-rate></span></div>`
}

const bandsOf = p => ({...Object.fromEntries(Object.keys(chromaPresets.Flat).map(key=>[key,p[key]])),mode:p.mode})
const presetValues = name => ({...chromaPresets.Flat,...chromaPresets[name]})
const pathOf = (points,y) => points.map((p,i)=>(i?'L':'M')+p[0].toFixed(2)+' '+y(p[1]).toFixed(2)).join('')

export function wireChroma(panel,u,state,actions) {
  const p=u.params,get=key=>panel.querySelector('[data-chroma="'+key+'"]')
  const bank=[...panel.querySelectorAll('.chroma-band')]
  const handles=[...panel.querySelectorAll('.chroma-point')]
  const curves=[...panel.querySelectorAll('.chroma-band-line')]
  const dials=[...panel.querySelectorAll('[data-chroma-dial]')]
  const chart=panel.querySelector('.chroma-chart'),sum=chart.querySelector('.chroma-sum'),area=chart.querySelector('.chroma-area')
  let fftSize=0,analyze
  const smoothSpectra=new Map()
  const spectrum=key=>chart.querySelector('[data-chroma-spectrum="'+key+'"]')
  let rate=48000,plotQueued=false
  const assign=(el,key)=>el.value=p[key]
  const pressed=(el,on)=>el.setAttribute('aria-pressed',!!on)
  const options={freq:[20,20000,true,hz],gain:[-24,24,false,db],q:[.1,30,true,n=>n.toFixed(2)],output:[-24,24,false,db]}
  const parameter=key=>key==='output'?key:key+state.band
  const valuesFor=(key,n)=>{
    const [min,max,log]=options[key]
    return log?min*(max/min)**n:min+(max-min)*n
  }
  const normalized=(key,n)=>{
    const [min,max,log]=options[key]
    return log?Math.log(n/min)/Math.log(max/min):(n-min)/(max-min)
  }
  const select=b=>{state.band=b;refresh()}

  function paint() {
    plotQueued=false
    if(!panel.isConnected)return
    const range=chromaRanges[p.range],response=chromaTrace(p,rate)
    const points=Array.from({length:513},(_,i)=>{
      const hz=frequencyAt(i/512)
      return [xFor(hz),response(Math.min(hz,rate*.499))]
    })
    for(const [i,curve] of curves.entries()) {
      curve.toggleAttribute('data-selected',i+1===state.band)
      curve.setAttribute('d',p['enabled'+(i+1)]?pathOf(points,n=>yFor(n.bands[i],range)):'')
      const handle=handles[i],b=i+1
      handle.hidden=!p['enabled'+b]
      handle.setAttribute('aria-pressed',b===state.band)
      handle.setAttribute('aria-label','Adjust band '+b+', '+hz(p['freq'+b]))
      const frequency=p['freq'+b],y=response(Math.min(frequency,rate*.499)).total
      handle.style.left=xFor(frequency)/776*100+'%'
      handle.style.top=yFor(y,range)/252*100+'%'
    }
    const combined=pathOf(points,n=>yFor(n.total,range))
    sum.setAttribute('d',combined)
    area.setAttribute('d',combined+'L743 121H34Z')
    for(const label of chart.querySelectorAll('[data-chroma-gain-label]')) {
      const gain=+label.dataset.chromaGainLabel*range
      label.textContent=(gain>0?'+':'')+gain
    }
  }

  function refresh() {
    const b=state.band, type=p['type'+b]
    for(const key of ['mode','range','fft'])assign(get(key),key)
    for(const key of ['bypass','power','pre','post'])pressed(get(key),p[key])
    get('power').textContent=p.power?'● Active':'○ Off'
    pressed(get('solo'),p.solo===b)
    get('type').value=type
    get('slope').value=p['slope'+b]
    get('slope').closest('.chroma-slope').hidden=!chromaCutType(type)
    panel.querySelector('.chroma-width .chroma-dial').hidden=chromaCutType(type)
    get('compare').textContent='A / B'
    const slot=u.chromaAB?.slot??'A'
    get('compare').title='Listening to '+slot
    pressed(get('compare'),slot==='B')
    get('compare').setAttribute('aria-label','A / B, listening to '+slot)
    get('undo').disabled=!actions.hasUndo()
    const presetIndex=presetNames.findIndex(name=>Object.entries(presetValues(name)).every(([key,v])=>v===p[key]))
    get('preset').value=presetIndex===-1?presetNames.length:presetIndex
    get('preset').lastElementChild.disabled=true
    const edit=panel.querySelector('.chroma-edit-band')
    edit.querySelector('h3').textContent=bandNum(b)+' / '+chromaTypes[type][1]
    edit.querySelector('small').textContent=chromaModes[p.mode]+' · '+(p['enabled'+b]?'Active':'Off')
    for(const dial of dials) {
      const key=dial.dataset.chromaDial,v=p[parameter(key)],n=normalized(key,v)
      dial.value=clamp(n,0,1)
      dial.disabled=key==='gain'&&!gainTypes.includes(type)
      dial.setAttribute('aria-valuetext',options[key][3](v))
      dial.closest('.chroma-dial').style.setProperty('--angle',-135+270*n+'deg')
      const button=panel.querySelector('[data-chroma-value="'+key+'"]')
      button.disabled=dial.disabled
      button.textContent=options[key][3](v)
    }
    for(const [i,card] of bank.entries()) {
      const band=i+1, on=p['enabled'+band],kind=p['type'+band]
      card.classList.toggle('selected',band===b)
      card.classList.toggle('active',on)
      pressed(card.firstElementChild,band===b)
      pressed(card.lastElementChild,on)
      card.querySelector('small').textContent=chromaTypes[kind][2]
      card.querySelector('strong').textContent=hz(p['freq'+band])
      card.querySelector('.chroma-band-select span').textContent=chromaCutType(kind)?chromaSlopes[p['slope'+band]]+' dB/oct':kind===5||kind===6?'Q '+p['q'+band].toFixed(2):db(p['gain'+band])
    }
    panel.querySelector('.chroma-bank-head span').textContent=bandNum(bank.filter((_,i)=>p['enabled'+(i+1)]).length)+' / 16 active'
    panel.querySelector('[data-chroma-rate]').textContent=rate/1000+' kHz  /  '+['L · R','L','R','M','S'][p.mode]
    for(const key of ['pre','post'])if(!p[key]) {
      spectrum(key).setAttribute('d','')
      smoothSpectra.delete(key)
    }
    if(!plotQueued) {
      plotQueued=true
      requestAnimationFrame(paint)
    }
  }

  function save() {
    actions.commit()
    refresh()
  }
  const onClick=(el,fn)=>{el.onclick=e=>{e.stopPropagation();fn()}}
  for(const key of ['bypass','power','pre','post'])onClick(get(key),()=>{p[key]=1-p[key];save()})
  for(const key of ['mode','range','fft','type','slope'])get(key).onchange=e=>{
    e.stopPropagation()
    p[key==='type'||key==='slope'?key+state.band:key]=+e.target.value
    save()
  }
  get('preset').onchange=e=>{
    e.stopPropagation()
    Object.assign(p,presetValues(presetNames[+e.target.value]))
    p.solo=0
    save()
  }
  onClick(get('undo'),actions.undo)
  onClick(get('compare'),()=>{
    const slot=u.chromaAB?.slot??'A'
    const next=u.chromaAB?.params??bandsOf(p)
    u.chromaAB={slot:slot==='A'?'B':'A',params:bandsOf(p)}
    Object.assign(p,next)
    save()
  })
  onClick(get('solo'),()=>{p.solo=p.solo===state.band?0:state.band;save()})
  function resetBand(b) {
    for(const key of bandKeys)p[key+b]=chromaPresets.Flat[key+b]
    save()
  }
  onClick(get('reset'),()=>resetBand(state.band))
  for(const [i,card] of bank.entries()) {
    const b=i+1
    onClick(card.firstElementChild,()=>select(b))
    onClick(card.lastElementChild,()=>{p['enabled'+b]=1-p['enabled'+b];state.band=b;save()})
  }
  for(const handle of handles) {
    const b=+handle.dataset.chromaPoint
    onClick(handle,()=>select(b))
    handle.ondblclick=e=>{e.stopPropagation();select(b);resetBand(b)}
    handle.onwheel=e=>{
      e.preventDefault()
      const type=p['type'+b]
      if(chromaCutType(type))p['slope'+b]=clamp(p['slope'+b]-Math.sign(e.deltaY),0,3)
      else p['q'+b]=clamp(p['q'+b]*Math.exp(-e.deltaY/(e.shiftKey?1800:350)),.1,30)
      select(b)
      save()
    }
    handle.onpointerdown=e=>{
      if(e.button!==0)return
      e.preventDefault()
      e.stopPropagation()
      select(b)
      handle.focus({preventScroll:true})
      const gesture=new AbortController()
      const options={signal:gesture.signal}
      const rect=chart.getBoundingClientRect(),initialFreq=p['freq'+b],initialGain=p['gain'+b]
      let moved=false
      window.addEventListener('pointermove',ev=>{
        if(ev.pointerId!==e.pointerId||!moved&&Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)<2)return
        moved=true
        const range=chromaRanges[p.range],factor=ev.shiftKey ? .14 : 1
        const dx=(ev.clientX-e.clientX)/rect.width*776/graph.w
        const dy=(e.clientY-ev.clientY)/rect.height*252/graph.h*2*range
        p['freq'+b]=frequencyAt(clamp(logPosition(initialFreq)+dx*factor,0,1))
        if(gainTypes.includes(p['type'+b]))p['gain'+b]=clamp(initialGain+dy*factor,-24,24)
        actions.preview()
        refresh()
      },options)
      const finish=ev=>{
        if(ev.pointerId!==undefined&&ev.pointerId!==e.pointerId)return
        gesture.abort()
        if(initialFreq!==p['freq'+b]||initialGain!==p['gain'+b])save()
      }
      window.addEventListener('pointerup',finish,options)
      window.addEventListener('pointercancel',finish,options)
      window.addEventListener('blur',finish,options)
    }
  }
  for(const dial of dials) {
    const key=dial.dataset.chromaDial
    dial.oninput=e=>{
      e.stopPropagation()
      p[parameter(key)]=valuesFor(key,+dial.value)
      actions.preview()
      refresh()
    }
    dial.onchange=e=>{e.stopPropagation();save()}
    dial.ondblclick=e=>{
      e.stopPropagation()
      p[parameter(key)]=chromaPresets.Flat[parameter(key)]
      save()
    }
  }

  for(const button of panel.querySelectorAll('[data-chroma-value]')) {
    onClick(button,()=>{})
    const editValue=e=>{
      e.stopPropagation()
      const key=button.dataset.chromaValue,param=parameter(key),[min,max]=options[key]
      const input=document.createElement('input')
      input.type='number'
      input.min=min
      input.max=max
      input.step='any'
      input.value=p[param]
      input.setAttribute('aria-label',button.getAttribute('aria-label'))
      button.hidden=true
      button.after(input)
      function finish(apply) {
        if(!input.isConnected)return
        const value=input.valueAsNumber
        input.onblur=null
        input.remove()
        button.hidden=false
        if(apply&&Number.isFinite(value)) {
          p[param]=clamp(value,min,max)
          save()
        }
      }
      input.onchange=e=>e.stopPropagation()
      input.onblur=()=>finish(true)
      input.onkeydown=e=>{
        if(e.key==='Escape'||e.key==='Enter') {
          e.preventDefault()
          e.stopPropagation()
          finish(e.key==='Enter')
          button.focus()
        }
      }
      input.focus()
      input.select()
    }
    button.ondblclick=editValue
    button.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();editValue(e)}}
  }

  function paintSpectrum(trace,key) {
    if(!trace||!p[key]){spectrum(key).setAttribute('d','');return}
    const left=analyze(trace[0],rate).bins.slice()
    const right=analyze(trace[1],rate).bins
    const points=Array.from({length:141},(_,i)=>{
      const hz=frequencyAt(i/140),at=hz*fftSize/rate,index=Math.floor(at),mix=at-index
      const peak=j=>Math.max(left[j]??-94,right[j]??-94)
      return [xFor(hz),peak(index)*(1-mix)+peak(index+1)*mix]
    })
    const previous=smoothSpectra.get(key)
    if(previous)for(const [i,point] of points.entries())point[1]=.35*point[1]+.65*previous[i][1]
    smoothSpectra.set(key,points)
    spectrum(key).setAttribute('d',pathOf(points,n=>graph.y+graph.h*(1-clamp((n+90)/90,0,1)))+'L743 232H34Z')
  }
  panel.meter=(_,stats)=>{
    if(!stats)return
    if(stats.clear) {
      for(const key of ['pre','post'])spectrum(key).setAttribute('d','')
      smoothSpectra.clear()
      return
    }
    if(stats.size!==fftSize) {
      fftSize=stats.size
      analyze=spectrumAnalyzer(fftSize)
      smoothSpectra.clear()
    }
    if(stats.rate!==rate){rate=stats.rate;refresh()}
    for(const key of ['pre','post'])paintSpectrum(stats[key],key)
  }
  panel.refresh=refresh
  refresh()
}
