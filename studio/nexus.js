import { algorithmPatch, algorithms, routeKeys, routeModes } from '../dsp/src/instruments/nexus-graph.js'
import { nexusLfoKeys, nexusOperatorKeys, nexusPresets, nexusRouteKeys } from '../dsp/src/instruments/nexus-parameters.js'
import { displayWave } from '../dsp/src/instruments/pulse-osc.js'
import { spectrumAnalyzer } from './spectral-field.js'
import { modules } from './project.js'

const spec=modules.get('nexus-f4')
const colors=['#829eff','#7aebc2','#e1e3ef','#ff7a9e']
const shapes=[0,3,1]
const operatorLabels=['01','02','03','04']
const positions=[[.79,.65],[.28,.65],[.57,.23],[.16,.22]]
const clamp=n=>Math.min(1,Math.max(0,n))
const keyLabel=k=>k.replace(/([a-z])([A-Z])/g,'$1 $2')
const presetParams=name=>{
  const preset=nexusPresets[name]
  return {...spec.preset,...algorithmPatch(preset.algorithm),...preset.patch}
}

export function applyNexusPreset(t,name) {
  if(t.type!=='nexus-f4'||!Object.hasOwn(nexusPresets,name))throw Error('Unknown Nexus F-4 preset')
  t.params=presetParams(name)
}

export function applyNexusAlgorithm(t,index) {
  if(t.type!=='nexus-f4'||!Number.isInteger(index))throw Error('Unknown Nexus algorithm')
  Object.assign(t.params,algorithmPatch(index),{schemaVersion:2})
}

function graphMatch(p) {
  return algorithms.findIndex((_,i)=>{
    const patch=algorithmPatch(i)
    return routeKeys.every(e=>p[e.mode]===patch[e.mode]&&(!p[e.mode]||p[e.delay]===patch[e.delay]))&&
      nexusOperatorKeys.every(k=>Boolean(p[k.Output])===Boolean(patch[k.Output]))
  })
}

export function nexusFace(t) {
  const p=t.params, algorithm=graphMatch(p)
  const presetName=Object.keys(nexusPresets).find(name=>Object.entries(presetParams(name)).every(([key,v])=>p[key]===v))
  const input=(key,title=keyLabel(key),dial=false)=>{
    const {min,max,step,labels}=spec.parameters[key]
    if(labels)return `<label class="nexus-select"><span>${title}</span><select data-param="${key}">${labels.map((v,i)=>
      `<option value="${i+min}" ${p[key]===i+min?'selected':''}>${v}</option>`).join('')}</select></label>`
    const range=`<input data-param="${key}" aria-label="${title}" type="range" min="${min}" max="${max}" step="${step||'any'}" value="${p[key]}">`
    return `<label class="nexus-control ${dial?'nexus-rotary':''}"><span>${title}</span>${dial?`<i class="nexus-dial">${range}</i>`:range}<output></output></label>`
  }
  const choices=(key)=>`<div class="nexus-switches">${spec.parameters[key].labels.map((title,i)=>
    `<button data-act="switch" data-key="${key}" data-value="${i}" aria-pressed="${p[key]===i}">${title}</button>`).join('')}</div>`
  const group=(...controls)=>`<div class="nexus-controls">${controls.join('')}</div>`
  const chart=(key,label,height=66)=>`<canvas width="360" height="${height}" data-nexus-chart="${key}" aria-label="${label}"></canvas>`
  const details=(title,html)=>`<details data-panel-details="${title}"><summary>${title}</summary>${html}</details>`
  const block=(title,tag,html,style='')=>`<section class="nexus-section ${style}"><h3>${title}<span>${tag}</span></h3>${html}</section>`
  const op=(k,i)=>block('OP '+operatorLabels[i],p[k.Output]?'Carrier':'Modulator',
    group(input(k.Ratio,'Ratio'),input(k.Mode,'Tuning'))+chart('op'+i,'Operator waveform')+choices(k.Shape)+
    group(input(k.Level,'Level',true),input(k.Phase,'Phase',true),input(k.Fine,'Fine',true))+
    details('OP '+operatorLabels[i]+' tuning',group(input(k.Hz,'Fixed Hz'),input(k.Reset,'Phase reset'))+
      group(input(k.Output,'Out'),input(k.Pan,'Pan'))),'nexus-op')
  const amp=details('Amp',group(...['attack','decay','sustain','release'].map(key=>input(key))))
  const envelopes=nexusOperatorKeys.map((k,i)=>details('OP '+operatorLabels[i],group(input(k.Attack,'Attack'),input(k.Hold,'Hold'),
    input(k.Decay,'Decay'),input(k.Sustain,'Sustain'),input(k.Release,'Release'))+group(input(k.Curve,'Curve'),input(k.Loop,'Loop'))))
  const matrix=`<div class="nexus-matrix" aria-label="FM and PM matrix">
    <span>↓ SRC</span>${operatorLabels.map(n=>`<span>${n}</span>`).join('')}
    ${operatorLabels.map((n,src)=>`<span style="color:${colors[src]}">${n}</span>${routeKeys.filter(e=>e.src===src).map(e=>
      `<button data-nexus-edge="${e.src*4+e.dst}" aria-label="Edit route operator ${src+1} to ${e.dst+1}"
        aria-pressed="false">${p[e.mode]?routeModes[p[e.mode]]+(p[e.delay]?' ↻':''):'·'}</button>`).join('')}`).join('')}
    <span>OUT</span>${nexusOperatorKeys.map((k,i)=>`<i style="--op-color:${colors[i]};opacity:${p[k.Output]?1:.16}"></i>`).join('')}
  </div>
  <div class="nexus-edge-editor">
    ${routeKeys.map((e,i)=>`<div data-nexus-route="${i}" hidden><strong>OP ${e.src+1} → OP ${e.dst+1}</strong>
      ${group(input(e.mode,'Type'),input(e.delay,'Delay'),input(e.hz,'FM unit'))}
      ${group(input(e.amount,'PM rad / FM index / RM mix'),input(e.frequency,'FM deviation'))}</div>`).join('')}
  </div>`
  const lfos=nexusLfoKeys.map((keys,i)=>details('LFO '+(i+1),
    group(input(keys[0],'Shape'),input(keys[1],'Rate'),input(keys[2],'Clock'),input(keys[3],'Division'))+
    group(input(keys[4],'Phase'),input(keys[5],'Smooth'),input(keys[6],'Retrigger'),input(keys[7],'Polarity'),input(keys[8],'Scope'))))
  const modMatrix=details('Mod matrix',`<div class="nexus-mod">${nexusRouteKeys.map(([source,target,amount,enabled],i)=>
    `<div><b>${i+1}</b>${input(source,'Source')}${input(target,'Target')}${input(amount,'Amount')}${input(enabled,'Route')}</div>`).join('')}</div>`)
  return `<div class="nexus-face">
    <header class="nexus-head"><div class="nexus-brand"><img src="logo.svg" alt=""><div><h2>Nexus</h2><small>F-4 / Harmonic Network</small></div></div>
      <label class="nexus-preset"><span>Preset</span><select data-nexus-preset aria-label="Nexus preset"><option value="">Custom</option>
      ${Object.keys(nexusPresets).map(n=>`<option ${n===presetName?'selected':''}>${n}</option>`).join('')}</select></label>
      <div class="nexus-readout"><small>Voices</small><output data-nexus-voices>00 / ${p.voiceCount}</output></div>
      <div class="nexus-readout"><output data-nexus-peak>−∞ dB</output><meter min="0" max="1" value="0" aria-label="Output level"></meter></div>
    </header>
    ${block('Operator Topology','Graph',
      `<label class="nexus-algorithm"><span>Algorithm</span><select data-nexus-algorithm aria-label="Nexus algorithm"><option value="">Custom</option>
      ${algorithms.map(([name],i)=>`<option value="${i}" ${i===algorithm?'selected':''}>${String(i+1).padStart(2,'0')} · ${name}</option>`).join('')}</select></label>`+
      chart('graph','Operator routing graph',135)+group(input('returnGain','Delayed feedback')))}
    ${block('Spectral Field','Live FFT',chart('spectrum','Spectrum waterfall',159)+
      '<div class="nexus-analysis"><span>20 Hz</span><span>20 kHz</span></div><div class="nexus-analysis"><output data-nexus-centroid>Centroid —</output><output data-nexus-brightness>Brightness —</output></div>','nexus-spectrum')}
    ${nexusOperatorKeys.map(op).join('')}
    ${block('Operator Envelopes','4 × AHDSR',chart('env','Selected envelope')+amp+envelopes.join(''))}
    ${block('FM / PM Matrix','Audio rate',matrix)}
    ${block('Motion / LFO','2 LFO / 8 routes',chart('lfo','LFO 1 shape preview')+lfos.join('')+modMatrix)}
    ${block('Spectral Shaper','Filter + Drive',chart('filter','Filter response preview')+choices('filterMode')+
      group(input('cutoffHz','Cutoff',true),input('resonanceQ','Res',true),input('drive','Drive',true))+
      group(input('filterEnvOct','Env amt'),input('wet','Wet')),'nexus-shaper')}
    ${block('Performance','Mono / poly',group(input('bright','Bright'),input('metal','Metal'),input('motion','Motion'),input('returnGain','Feedback'))+
      choices('voiceMode')+details('Voice and expression',group(input('voiceCount','Voices'),input('glide','Glide'),input('level','Master'))+
      group(input('velocityDepth','Velocity gain'),input('velocityIndex','Velocity index'),input('keyScale','Key scale'),input('modWheel','Mod wheel'))),'nexus-wide')}
  </div>`
}

const format=(v,s)=>{
  if(s.unit==='s')return v>=1?+v.toFixed(2)+' s':Math.round(v*1000)+' ms'
  if(s.unit==='Hz'&&v>=1000)return +(v/1000).toFixed(2)+' kHz'
  if(!s.unit&&s.min===0&&s.max===1)return Math.round(v*100)+'%'
  return +v.toFixed(3)+(s.unit?' '+s.unit:'')
}

export function wireNexus(panel,t) {
  const p=t.params, charts=new Map([...panel.querySelectorAll('canvas')].map(c=>[c.dataset.nexusChart,c]))
  const inputs=[...panel.querySelectorAll('[data-param]')]
  const matrix=[...panel.querySelectorAll('[data-nexus-edge]')]
  const editors=[...panel.querySelectorAll('[data-nexus-route]')]
  const voices=panel.querySelector('[data-nexus-voices]'),peak=panel.querySelector('[data-nexus-peak]')
  const meter=panel.querySelector('meter'),centroid=panel.querySelector('[data-nexus-centroid]')
  const brightness=panel.querySelector('[data-nexus-brightness]')
  const algorithm=panel.querySelector('[data-nexus-algorithm]')
  const picker=panel.querySelector('[data-nexus-preset]')
  const analyze=spectrumAnalyzer(), history=[]
  let active=routeKeys.findIndex(e=>p[e.mode]), envelope='Amp'
  if(active<0)active=0

  function selectEdge(i) {
    active=i
    matrix.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)))
    editors.forEach((el,j)=>el.hidden=j!==i)
  }
  matrix.forEach((b,i)=>b.onclick=e=>{e.stopPropagation();selectEdge(i)})
  selectEdge(active)

  function plot(key,fn,color) {
    const canvas=charts.get(key),ctx=canvas.getContext('2d'), {width:w,height:h}=canvas
    ctx.clearRect(0,0,w,h)
    ctx.beginPath()
    for(let i=0;i<w;i++){
      const y=h*(.5-.44*fn(i/(w-1)))
      if(i)ctx.lineTo(i,y);else ctx.moveTo(i,y)
    }
    ctx.lineWidth=1.5
    ctx.strokeStyle=color
    ctx.stroke()
  }

  function graph() {
    const canvas=charts.get('graph'),ctx=canvas.getContext('2d'),{width:w,height:h}=canvas
    ctx.clearRect(0,0,w,h)
    ctx.font='9px monospace'
    for(const e of routeKeys) {
      if(!p[e.mode])continue
      const [x,y]=positions[e.src], [a,b]=positions[e.dst]
      ctx.strokeStyle=colors[e.src]
      ctx.fillStyle=colors[e.src]
      ctx.lineWidth=1.2
      ctx.setLineDash(p[e.delay]?[4,3]:[])
      ctx.beginPath()
      if(e.src===e.dst)ctx.ellipse(x*w,y*h-8,20,16,0,0,Math.PI*2)
      else {
        const vx=(a-x)*w,vy=(b-y)*h,length=Math.hypot(vx,vy)
        const ex=a*w-14*vx/length,ey=b*h-14*vy/length
        const reverse=routeKeys[e.dst*4+e.src]
        const bow=p[e.delay]||p[reverse.mode]?22:0
        const cx=x*w+vx*.5-vy/length*bow,cy=y*h+vy*.5+vx/length*bow
        ctx.moveTo(x*w+14*vx/length,y*h+14*vy/length)
        ctx.quadraticCurveTo(cx,cy,ex,ey)
        ctx.stroke()
        const direction=Math.atan2(ey-cy,ex-cx)
        ctx.beginPath()
        ctx.moveTo(ex,ey)
        ctx.lineTo(ex-6*Math.cos(direction-.44),ey-6*Math.sin(direction-.44))
        ctx.lineTo(ex-6*Math.cos(direction+.44),ey-6*Math.sin(direction+.44))
        ctx.fill()
      }
      ctx.stroke()
    }
    ctx.setLineDash([])
    nexusOperatorKeys.forEach((k,i)=>{
      const [x,y]=positions[i].map((v,n)=>v*(n?h:w))
      ctx.strokeStyle=colors[i]
      if(p[k.Output]>0) {
        ctx.beginPath()
        ctx.moveTo(x,y+13);ctx.lineTo(x,h-9);ctx.lineTo(w-33,h-9)
        ctx.stroke()
      }
      ctx.fillStyle='#11151e'
      ctx.beginPath()
      for(let j=0;j<6;j++){
        const a=j*Math.PI/3
        ctx.lineTo(x+14*Math.cos(a),y+14*Math.sin(a))
      }
      ctx.closePath();ctx.fill();ctx.stroke()
      ctx.fillStyle=colors[i]
      ctx.fillText(operatorLabels[i],x-5,y+3)
    })
    ctx.fillStyle='#a8aabe'
    ctx.fillText('OUT',w-29,h-6)
  }

  function curve() {
    const match=/^OP 0([1-4])$/.exec(envelope)
    const k=match?nexusOperatorKeys[+match[1]-1]:null
    const a=k?p[k.Attack]:p.attack,h=k?p[k.Hold]:0,d=k?p[k.Decay]:p.decay,s=k?p[k.Sustain]:p.sustain,r=k?p[k.Release]:p.release
    const total=a+h+d+r+.21
    plot('env',x=>{
      const t=x*total
      const eased=n=>k&&p[k.Curve]?(1-Math.exp(-4*n))/.9816843611112658:n
      if(t<a)return 2*eased(t/a)-1
      if(t<a+h)return 1
      if(t<a+h+d)return 1-2*(1-s)*eased((t-a-h)/d)
      if(t<total-r)return 2*s-1
      return 2*s*(1-eased((t-(total-r))/r))-1
    },k?colors[+match[1]-1]:colors[2])
  }

  for(const item of panel.querySelectorAll('.nexus-section details')) {
    if(!['Amp',...operatorLabels.map(n=>'OP '+n)].includes(item.dataset.panelDetails))continue
    item.querySelector('summary').addEventListener('click',()=>{envelope=item.dataset.panelDetails;curve()})
  }

  function drawSpectrum(rate) {
    const canvas=charts.get('spectrum'),ctx=canvas.getContext('2d'),{width:w,height:h}=canvas
    ctx.clearRect(0,0,w,h)
    const nyquist=Math.min(rate*.5,20000)
    for(let n=0;n<history.length;n++) {
      const curve=history[n],off=history.length-1-n
      ctx.beginPath()
      for(let i=0;i<w;i++) {
        const hz=20*(nyquist/20)**(i/(w-1))
        const j=Math.min(curve.length-1,Math.round(hz*(curve.length-1)/(rate*.5)))
        const y=h-5-off*5-clamp((curve[j]+94)/94)*(h*.49)
        if(i)ctx.lineTo(i,y);else ctx.moveTo(i,y)
      }
      ctx.lineWidth=1
      ctx.strokeStyle=colors[Math.floor(off/4)%colors.length]
      ctx.globalAlpha=Math.max(.15,1-off*.047)
      ctx.stroke()
    }
    ctx.globalAlpha=1
  }

  panel.refresh=()=>{
    for(const el of inputs) {
      const key=el.dataset.param,s=spec.parameters[key],v=p[key]
      el.value=v
      if(el.type!=='range')continue
      const fraction=(v-s.min)/(s.max-s.min)
      el.style.setProperty('--nexus-fill',fraction*100+'%')
      el.parentElement.style.setProperty('--nexus-angle',(270*fraction-135)+'deg')
      el.closest('label').querySelector('output').value=format(v,s)
    }
    const match=graphMatch(p)
    algorithm.value=match<0?'':String(match)
    if(picker.value&&Object.entries(presetParams(picker.value)).some(([k,v])=>p[k]!==v))picker.value=''
    matrix.forEach((b,i)=>{
      const e=routeKeys[i]
      b.textContent=p[e.mode]?routeModes[p[e.mode]]+(p[e.delay]?' ↻':''):'·'
      b.classList.toggle('route-active',p[e.mode]>0)
    })
    panel.querySelectorAll('.nexus-matrix i').forEach((el,i)=>el.style.opacity=p[nexusOperatorKeys[i].Output]?1:.16)
    nexusOperatorKeys.forEach((k,i)=>plot('op'+i,x=>displayWave((3*x+p[k.Phase]/360)%1,shapes[p[k.Shape]]),colors[i]))
    plot('lfo',x=>{
      const phase=(x+p.lfo1Phase/360)%1
      if(p.lfo1Shape===4)return 0
      if(p.lfo1Shape===3)return phase<.5?1:-1
      if(p.lfo1Shape===2)return 2*phase-1
      if(p.lfo1Shape===1)return 1-4*Math.abs(phase-.5)
      return Math.sin(2*Math.PI*phase)
    },colors[0])
    plot('filter',x=>{
      const r=20*800**x/p.cutoffHz,q=p.resonanceQ,den=Math.hypot(1-r*r,r/q)
      const mode=p.filterMode
      const response=[1/den,r/(q*den),r*r/den,Math.abs(1-r*r)/den][mode]
      return clamp(.74+Math.log10(Math.max(.001,response))*.36)*2-1
    },colors[1])
    graph();curve()
  }

  panel.meter=(_,data)=>{
    if(!data)return
    if(data.spectrum?.length===1024) {
      const result=analyze(data.spectrum,data.rate)
      history.push(result.bins.slice())
      if(history.length>18)history.shift()
      drawSpectrum(data.rate)
      centroid.value=result.centroid?'Centroid '+Math.round(result.centroid)+' Hz':'Centroid —'
      brightness.value=result.centroid?'Brightness '+Math.round(result.brightness*100)+'%':'Brightness —'
    }
    voices.value=String(data.voices).padStart(2,'0')+' / '+(p.voiceMode?1:p.voiceCount)
    const value=data.peak??0
    peak.value=value>1e-5?(20*Math.log10(value)).toFixed(1)+' dB':'−∞ dB'
    meter.value=Math.min(value,1)
  }
  panel.refresh()
}
