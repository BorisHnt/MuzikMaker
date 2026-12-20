import { atlasMorphKeys, atlasPresets, atlasSceneKey, atlasScenes, atlasLfoKeys, atlasRouteKeys } from '../dsp/src/instruments/atlas-parameters.js'
import { displayWave } from '../dsp/src/instruments/pulse-osc.js'
import { modules } from './project.js'

const spec=modules.get('atlas-s2')
const baseLabels={
  orbitDepth:'Depth', orbitRate:'Rate', orbitDivision:'Division', orbitPhase:'Phase', orbitX:'X', orbitY:'Y',
  unisonDetune:'Detune ±',analogDrift:'Drift',velocityDepth:'Velocity',textureColor:'Color',
  filterMixA:'Mix',filterMixB:'Mix',envDepthA:'Env amt',envDepthB:'Env amt',keyTrackA:'Key track',keyTrackB:'Key track'
}
const captions=(k)=>baseLabels[k]??k.replace(/[AB]$/,'').replace(/([a-z])([A-Z])/g,'$1 $2')
const capitalize=s=>s[0].toUpperCase()+s.slice(1)
const clamp=n=>Math.min(1,Math.max(0,n))
const tone=['#c37ce7','#ff85b4','#fb7fa5','#c37ce7']
const shapes=[0,1,3,4]

export function applyAtlasPreset(t,name) {
  if(t.type!=='atlas-s2'||!Object.hasOwn(atlasPresets,name))throw Error('Unknown Atlas S-2 preset')
  t.params={...spec.preset,...atlasPresets[name]}
}

export function atlasScene(t,scene,action) {
  if(t.type!=='atlas-s2'||!Number.isInteger(scene)||scene<0||scene>3||
      (action!=='store'&&action!=='recall'))throw Error('Choose an Atlas scene')
  const p=t.params
  if(p.schemaVersion!==2)throw Error('Switch Atlas to V2 first')
  if(action==='store') {
    for(const key of atlasMorphKeys)p[atlasSceneKey(scene,key)]=p[key]
  } else {
    p.orbitX=scene%2
    p.orbitY=Number(scene>=2)
    p.orbitMode=0
    p.orbitEnabled=1
  }
}

export function atlasFace(t) {
  const p=t.params
  const presetName=Object.keys(atlasPresets).find(name=>
    Object.entries(spec.preset).every(([key,v])=>p[key]===(atlasPresets[name][key]??v)))
  const input=(key,title=captions(key),dial=false)=>{
    const {min,max,step,labels}=spec.parameters[key]
    if(labels)return `<label class="atlas-select"><span>${title}</span><select data-param="${key}">${labels.map((v,i)=>
      `<option value="${i+min}" ${p[key]===i+min?'selected':''}>${v}</option>`).join('')}</select></label>`
    const range=`<input data-param="${key}" aria-label="${title}" type="range" min="${min}" max="${max}" step="${step||'any'}" value="${p[key]}">`
    return `<label class="atlas-control ${dial?'atlas-rotary':''}"><span>${title}</span>${dial?`<i class="atlas-dial">${range}</i>`:range}<output></output></label>`
  }
  const choices=(key)=>`<div class="atlas-switches">${spec.parameters[key].labels.map((title,i)=>
    `<button data-act="switch" data-key="${key}" data-value="${i}" aria-pressed="${p[key]===i}">${title}</button>`).join('')}</div>`
  const group=(...controls)=>`<div class="atlas-controls">${controls.join('')}</div>`
  const chart=(key,label)=>`<canvas width="360" height="70" data-atlas-chart="${key}" aria-label="${label}"></canvas>`
  const details=(title,html)=>`<details data-panel-details="${title}"><summary>${title}</summary>${html}</details>`
  const block=(title,tag,html,style='')=>`<section class="atlas-section ${style}"><h3>${title}<span>${tag}</span></h3>${html}</section>`
  const osc=n=>block('OSC '+n,'Analog',chart(n,'Oscillator '+n+' waveform')+choices('shape'+n)+
    group(input('octave'+n),input('fine'+n,'Fine',true),input('level'+n,'Level',true))+
    details('OSC '+n+' tuning',group(input('semi'+n,'Semi'),input('pulseWidth'+n,'PW'))),'atlas-third')
  const filter=n=>block('Filter '+n,n==='A'?'Multimode':'Serial / Parallel / Split',
    `<div class="atlas-filter">${chart('filter'+n,'Filter '+n+' response')}${group(input('cutoff'+n,'Cutoff',true),input('resonance'+n,'Res',true),input('drive'+n,'Drive',true))}</div>`+
    choices('filterMode'+n)+(n==='B'?choices('filterRoute'):'')+
    details('Filter '+n+' modulation',group(input('filterMix'+n),input('envDepth'+n),input('keyTrack'+n))))
  const envelope=(prefix,label)=>details(label,group(...['attack','decay','sustain','release'].map(key=>input(prefix?prefix+capitalize(key):key,capitalize(key))))+
    group(input((prefix||'amp')+'Curve','Curve'),input((prefix||'amp')+'Loop','Loop attack / decay')))
  const lfo=(keys,i)=>details('LFO '+(i+1),group(input(keys[0],'Shape'),input(keys[1],'Rate'),input(keys[2],'Clock'),input(keys[3],'Division'))+
    group(input(keys[4],'Phase'),input(keys[5],'Smooth'),input(keys[6],'Retrigger'),input(keys[7],'Polarity'),input(keys[8],'Scope')))
  const scene=(label,i)=>details('Scene '+label,
    `<button data-act="atlasSceneStore" data-scene="${i}">Store base controls</button>`+
    group(...atlasMorphKeys.slice(0,5).map(key=>input(atlasSceneKey(i,key),key)))+
    group(...atlasMorphKeys.slice(5).map(key=>input(atlasSceneKey(i,key),key))))
  const pad=`<div class="atlas-pad" aria-label="Orbit XY pad">
    <i data-atlas-dot></i>
    <div class="atlas-pad-labels">${atlasScenes.map((label,i)=>
      `<button data-act="atlasSceneRecall" data-scene="${i}" style="--scene-tone:${tone[i]}">${'ABCD'[i]} / ${label}</button>`).join('')}</div>
  </div>`

  return `<div class="atlas-face">
    <header class="atlas-head"><div class="atlas-brand"><img src="logo.svg" alt=""><div><h2>Atlas</h2><small>S-2 / Orbital Poly</small></div></div>
      <label class="atlas-preset"><span>Preset</span><select data-atlas-preset aria-label="Atlas preset">
        <option value="">Custom</option>${Object.keys(atlasPresets).map(n=>`<option ${n===presetName?'selected':''}>${n}</option>`).join('')}
      </select></label>
      <div class="atlas-readout"><small>Voices</small><output data-atlas-voices>00 / ${p.voiceCount}</output></div>
      <div class="atlas-readout"><output data-atlas-peak>−∞ dB</output><meter min="0" max="1" value="0" aria-label="Output level"></meter></div>
    </header>
    ${block('Orbit / Morph','4 scenes',`<div class="atlas-orbit">${pad}<div>${choices('orbitMode')}
      ${group(input('orbitRate','Rate',true),input('orbitDepth','Depth',true))}
      ${group(input('orbitEnabled','Scene morph'),input('orbitDivision','Division'))}
      <small data-atlas-xy>X 50% / Y 50%</small>
      </div></div>`+details('Orbit controls',group(input('orbitX'),input('orbitY'),input('orbitPath','Path'),input('orbitSync','Clock'),input('orbitPhase')))+
      details('Edit scenes',atlasScenes.map(scene).join('')),'atlas-orbit-section')}
    ${block('Voice / Expression','Performance',choices('voiceMode')+
      group(input('unison','Unison'),input('spread','Spread',true),input('analogDrift','Drift',true))+
      group(input('glide','Glide'),input('velocityDepth','Velocity'))+
      details('Voice settings',group(input('voiceCount','Voices'),input('unisonDetune','Detune ±'),input('phaseReset','Phase'))),'atlas-voice')}
    ${osc('A')}${osc('B')}
    ${block('OSC C','Texture',chart('C','Texture oscillator')+choices('textureMode')+
      group(input('octaveC','Oct'),input('textureColor','Color',true),input('levelC','Level',true))+
      details('Texture settings',group(input('fineC','Fine'),input('noiseSeed','Noise seed'))),'atlas-third')}
    ${filter('A')}${filter('B')}
    ${block('Envelopes','3 ADSR / Loop',chart('envelope','Amplitude envelope')+
      envelope('','Amp envelope')+envelope('filter','Filter envelope')+envelope('mod','Mod envelope'))}
    ${block('Motion / Modulation','3 LFO / 12 routes',chart('lfo','LFO 1 shape')+
      atlasLfoKeys.map(lfo).join('')+details('Mod matrix',`<div class="atlas-routes">${atlasRouteKeys.map(([source,destination,amount,enabled,polarity],i)=>
        `<div><b>${i+1}</b>${input(source,'Source')}${input(destination,'Target')}${input(amount,'Amount')}${input(enabled,'Route')}${input(polarity,'Domain')}</div>`).join('')}</div>`))}
    ${block('Performance / Space','Macros',group(...['warmth','motion','air','width','chorus','space','level'].map(key=>
      input(key,key==='level'?'Master':capitalize(key),true)))+
      details('Chorus, room and expression',group(input('chorusRate'),input('chorusDepth'),input('spaceDecay'),input('spaceDamping'),input('spacePreDelay'),input('modWheel'))),'atlas-wide')}
  </div>`
}

const lfoShape=(phase,shape)=>shape===1?1-4*Math.abs(phase-.5):shape===2?2*phase-1:
  shape===3?(phase<.5?1:-1):shape===4?0:Math.sin(2*Math.PI*phase)
const format=(v,s)=>{
  if(s.unit==='s')return v>=1?+v.toFixed(2)+' s':Math.round(v*1000)+' ms'
  if(s.unit==='Hz'&&v>=1000)return +(v/1000).toFixed(2)+' kHz'
  if(!s.unit&&s.min===0&&s.max===1)return Math.round(v*100)+'%'
  return +v.toFixed(2)+(s.unit?' '+s.unit:'')
}

export function wireAtlas(panel,t) {
  const p=t.params, charts=new Map([...panel.querySelectorAll('canvas')].map(c=>[c.dataset.atlasChart,c]))
  const inputs=[...panel.querySelectorAll('[data-param]')]
  const pad=panel.querySelector('.atlas-pad'),dot=pad.querySelector('[data-atlas-dot]')
  const xy=panel.querySelector('[data-atlas-xy]'),picker=panel.querySelector('[data-atlas-preset]')
  const meter=panel.querySelector('meter'),peak=panel.querySelector('[data-atlas-peak]')
  const voices=panel.querySelector('[data-atlas-voices]')
  let dragging=false,live
  function place(x,y) {
    dot.style.left=x*100+'%'
    dot.style.top=y*100+'%'
    xy.textContent='X '+Math.round(x*100)+'% / Y '+Math.round(y*100)+'%'
  }
  function plot(key,fn) {
    const canvas=charts.get(key),context=canvas.getContext('2d')
    const {width:w,height:h}=canvas
    context.clearRect(0,0,w,h)
    context.beginPath()
    for(let i=0;i<w;i++){
      const y=h*(.5-.44*fn(i/(w-1)))
      if(i)context.lineTo(i,y);else context.moveTo(i,y)
    }
    context.lineWidth=1.6
    context.strokeStyle=key==='B'?'#ff8cab':'#ce86ff'
    context.stroke()
  }
  function filters(data) {
    for(const n of ['A','B'])plot('filter'+n,x=>{
      const r=20*800**x/(data?.['cutoff'+n]??p['cutoff'+n])
      const q=p['resonance'+n],d=Math.hypot(1-r*r,r/q)
      const mode=p['filterMode'+n], response=[1/(d*Math.hypot(1-r*r,r/.707)),1/d,r/(d*q),r*r/d,Math.abs(1-r*r)/d][mode]
      return clamp(.74+Math.log10(Math.max(.001,response))*.36)*2-1
    })
  }
  function dispatch(type,event) {
    const box=pad.getBoundingClientRect()
    const detail={x:clamp((event.clientX-box.left)/box.width),y:clamp((event.clientY-box.top)/box.height),commit:type==='end'}
    pad.dispatchEvent(new CustomEvent('atlas-orbit',{bubbles:true,detail}))
  }
  pad.addEventListener('pointerdown',e=>{
    if(e.button!==0||e.target.closest('button'))return
    pad.setPointerCapture(e.pointerId)
    dragging=true
    dispatch('move',e)
  })
  pad.addEventListener('pointermove',e=>{if(dragging&&pad.hasPointerCapture(e.pointerId))dispatch('move',e)})
  pad.addEventListener('pointerup',e=>{if(dragging){dragging=false;dispatch('end',e)}})
  pad.addEventListener('lostpointercapture',()=>{
    if(!dragging)return
    dragging=false
    pad.dispatchEvent(new CustomEvent('atlas-orbit',{bubbles:true,detail:{x:p.orbitX,y:p.orbitY,commit:true}}))
  })

  panel.refresh=()=>{
    for(const el of inputs) {
      const key=el.dataset.param,s=spec.parameters[key],v=p[key]
      el.value=v
      if(el.type!=='range')continue
      const fraction=(v-s.min)/(s.max-s.min)
      el.style.setProperty('--atlas-fill',fraction*100+'%')
      el.parentElement.style.setProperty('--atlas-angle',(270*fraction-135)+'deg')
      el.closest('label').querySelector('output').value=format(v,s)
    }
    if(picker.value&&Object.entries(spec.preset).some(([k,v])=>p[k]!==(atlasPresets[picker.value][k]??v)))picker.value=''
    for(const n of ['A','B'])plot(n,x=>displayWave(3*x%1,shapes[p['shape'+n]],p['pulseWidth'+n]))
    plot('C',x=>p.textureMode===2?0:p.textureMode===1?.6*Math.sin(6*Math.PI*x)+.23*Math.sin(24*Math.PI*x):Math.sin(6*Math.PI*x))
    plot('envelope',x=>{
      const total=p.attack+p.decay+p.release+.3, time=x*total
      if(time<p.attack)return 2*time/p.attack-1
      if(time<p.attack+p.decay)return 1-2*(1-p.sustain)*(time-p.attack)/p.decay
      if(time<total-p.release)return 2*p.sustain-1
      return 2*p.sustain*(total-time)/p.release-1
    })
    plot('lfo',x=>lfoShape((x+p.lfo1Phase/360)%1,p.lfo1Shape))
    if(dragging||!live)place(p.orbitX,p.orbitY)
    filters(live)
  }
  panel.meter=(_,data)=>{
    live=data
    if(!data)return
    if(!dragging)place(data.x,data.y)
    filters(data)
    if(data.motion)plot('lfo',x=>data.motion[Math.min(data.motion.length-1,Math.floor(x*data.motion.length))])
    voices.value=String(data.voices).padStart(2,'0')+' / '+(p.voiceMode?1:Math.min(p.voiceCount,64/[1,2,4,8][p.unison]))
    const value=data.peak??0
    peak.value=value>1e-5?(20*Math.log10(value)).toFixed(1)+' dB':'−∞ dB'
    meter.value=Math.min(value,1)
  }
  panel.refresh()
}
