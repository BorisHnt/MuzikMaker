import { harmonicKeys, pulsePresets, routeKeys } from '../dsp/src/instruments/pulse-parameters.js'
import { displayWave } from '../dsp/src/instruments/pulse-osc.js'
import { modules } from './project.js'

const spec=modules.get('pulse-b1')
const labels={
  octave:'Oct',semi:'Semi',fine:'Fine',pulseWidth:'PW',level:'Level',modDepth:'Depth',modRatio:'Ratio',
  bAudible:'B audible',ratioB:'B tuning',phaseReset:'Phase reset',additiveA:'Additive A',
  cutoffHz:'Cutoff',resonanceQ:'Res',filterEnvOct:'Env amt',keyTrack:'Key track',formantMorph:'Formant',
  formantQ:'Formant Q',formantMix:'Growl mix',growlDrive:'Growl drive',reeseDetune:'Detune ±',
  reeseWidth:'Width',reeseMix:'Reese mix',subLevelDb:'Sub level',subCutHz:'Sub cut',subOctave:'Sub octave',
  subOn:'Sub',subLock:'Sub lock',driveComp:'Drive comp',outputDb:'Output',modWheel:'Mod wheel'
}

export function applyPulsePreset(track,name) {
  if(track.type!=='pulse-b1'||!Object.hasOwn(pulsePresets,name))throw Error('Unknown Pulse B-1 preset')
  track.params={...spec.preset,...pulsePresets[name]}
}

export function pulseFace(t,bpm) {
  const p=t.params
  const presetName=Object.keys(pulsePresets).find(name=>{
    const values=pulsePresets[name]
    return Object.entries(spec.preset).every(([key,v])=>p[key]===(values[key]??v))
  })
  const label=(key,title)=>title||labels[key]||key
  const toggle=(key,title)=>`<button data-act="switch" data-key="${key}" aria-pressed="${!!p[key]}">${label(key,title)}</button>`
  const choices=(key,values=spec.parameters[key].labels)=>values.map((title,i)=>
    `<button data-act="switch" data-key="${key}" data-value="${i+spec.parameters[key].min}" aria-pressed="${p[key]===i+spec.parameters[key].min}">${title}</button>`).join('')
  const knob=(key,title,dial=false)=>{
    const {min,max,step}=spec.parameters[key]
    const input=`<input data-param="${key}" type="range" min="${min}" max="${max}" step="${step||'any'}" value="${p[key]}">`
    return `<label class="pulse-control ${dial?'pulse-rotary':''}"><span>${label(key,title)}</span>${dial?`<i class="pulse-dial">${input}</i>`:input}<output></output></label>`
  }
  const select=(key,title,values=spec.parameters[key].labels)=>{
    const min=spec.parameters[key].min
    return `<label class="pulse-select"><span>${label(key,title)}</span><select data-param="${key}">${values.map((v,i)=>
      `<option value="${i+min}" ${p[key]===i+min?'selected':''}>${v}</option>`).join('')}</select></label>`
  }
  const grid=(...controls)=>`<div class="pulse-controls">${controls.join('')}</div>`
  const switches=(html)=>`<div class="pulse-switches">${html}</div>`
  const chart=(key,label)=>`<canvas width="360" height="70" data-pulse-chart="${key}" aria-label="${label}"></canvas>`
  const block=(title,tag,html)=>`<section class="pulse-section"><h3>${title}<span>${tag}</span></h3>${html}</section>`
  const details=(title,html)=>`<details data-pulse-details="${title}"><summary>${title}</summary>${html}</details>`
  const osc=(n,tag)=>block('OSC '+n,tag,chart(n,'Oscillator '+n+' waveform')+
    switches(choices('shape'+n))+grid(...['octave','semi','fine','pulseWidth','level'].map(key=>
      knob(key+n,labels[key],true))))
  const env=(prefix)=>grid(...['Attack','Decay','Sustain','Release'].map(k=>knob(prefix?prefix+k:k.toLowerCase(),k)))
  const lfo=n=>grid(select('lfo'+n+'Shape','Shape'),knob('lfo'+n+'Rate','Rate'),select('lfo'+n+'Division','Beat'),
    knob('lfo'+n+'Phase','Phase'),knob('lfo'+n+'Smooth','Smooth'),select('lfo'+n+'Polarity','Polarity'))+
    switches(toggle('lfo'+n+'Sync','Sync')+toggle('lfo'+n+'Retrigger','Retrigger'))
  return `<div class="pulse-face">
    <header class="pulse-head"><div class="pulse-brand"><img src="logo.svg" alt=""><div><h2>Pulse</h2><small>B‑1 / Dual Osc Bass</small></div></div>
      <label class="pulse-preset"><span>Preset</span><select data-pulse-preset aria-label="Pulse preset"><option value="">Custom</option>${Object.keys(pulsePresets).map(n=>`<option ${n===presetName?'selected':''}>${n}</option>`).join('')}</select></label>
      <div class="pulse-voice">${toggle('legato',p.legato?'Mono / Legato':'Mono / Retrigger')}<small>${bpm} BPM</small></div>
      <div class="pulse-meter"><output data-pulse-peak>−∞ dB</output><meter min="0" max="1" value="0" aria-label="Output level"></meter></div>
    </header>
    ${osc('A','Carrier')}
    ${osc('B','Modulator / carrier')}
    ${block('OSC Interaction','B → A',switches(choices('interactionMode'))+chart('out','Live signal')+
      grid(knob('modDepth'),knob('modRatio'),knob('bAudible'),select('ratioB','B tuning',['Free','Ratio']))+switches(toggle('phaseReset')))}
    ${block('Additive Harmonics','OSC A / 8 partials',`<div class="pulse-harmonics">${harmonicKeys.map((key,i)=>knob(key,String(i+1))).join('')}</div>`+
      switches(choices('hMode')+toggle('additiveA')+'<button data-act="pulseHarmonics">Reset</button>'))}
    ${block('Subtractive Filter','LP / BP / HP',chart('filter','Filter response')+
      switches(choices('filterMode'))+grid(knob('cutoffHz'),knob('resonanceQ'),knob('filterEnvOct'),knob('keyTrack')))}
    ${block('Growl / Reese','Bass shaper',chart('formant','Formant frequencies')+
      grid(knob('formantMorph'),knob('reeseDetune'),knob('reeseWidth'))+
      switches(toggle('growlOn','Growl')+toggle('reeseOn','Reese'))+
      details('Shaper controls',grid(knob('formantQ'),knob('formantMix'),knob('growlDrive'),knob('reeseMix'))))}
    ${block('Envelopes','AMP / FILTER / MOD',chart('env','Amplitude envelope')+
      details('Amp envelope',env(''))+details('Filter envelope',env('filter'))+details('Mod envelope',env('mod')))}
    ${block('Motion / Mod Matrix','2 LFO / 8 routes',chart('lfo','LFO 1 shape')+
      details('LFO 1',lfo(1))+details('LFO 2',lfo(2))+
      details('Mod matrix',`<div class="pulse-routes">${routeKeys.map(([source,destination,amount,enabled,polarity],i)=>
        `<div><b>${i+1}</b>${select(source,'Source')}${select(destination,'Target')}${knob(amount,'Amount')}${toggle(enabled,'On')}${select(polarity,'Domain')}</div>`).join('')}</div>`))}
    ${block('Performance / Sub','Mono bass',grid(knob('subLevelDb'),knob('glide'),knob('accent'),knob('drive'),knob('outputDb'))+
      details('Sub routing / output',switches(toggle('subOn')+toggle('subLock'))+
        grid(select('subOctave'),knob('subCutHz'),knob('driveComp'),knob('level','Track trim'),knob('modWheel'))))}
    </div>`
}

const lfoShape=(phase,shape)=>shape===1?1-4*Math.abs(phase-.5):shape===2?2*phase-1:
  shape===3?(phase<.5?1:-1):shape===4?0:Math.sin(2*Math.PI*phase)
const vowels=[[700,1200,2600],[400,800,2600],[300,2200,3000]]

export function wirePulse(panel,t) {
  const p=t.params
  const charts=new Map([...panel.querySelectorAll('canvas')].map(c=>[c.dataset.pulseChart,c]))
  const inputs=[...panel.querySelectorAll('input[data-param]')]
  const meter=panel.querySelector('meter'), peak=panel.querySelector('[data-pulse-peak]')
  let live
  function plot(key,fn) {
    const canvas=charts.get(key), ctx=canvas.getContext('2d')
    const {width:w,height:h}=canvas
    ctx.clearRect(0,0,w,h)
    ctx.beginPath()
    for(let i=0;i<w;i++) {
      const x=i/(w-1),y=h*(.5-.44*fn(x))
      if(i)ctx.lineTo(i,y);else ctx.moveTo(i,y)
    }
    ctx.lineWidth=1.6
    ctx.strokeStyle='#55e4d1'
    ctx.stroke()
  }
  function filter() {
    const cutoff=live?.cutoff??p.cutoffHz, q=live?.resonance??p.resonanceQ
    const mode=live?.filterMode??p.filterMode
    plot('filter',x=>{
      const r=20*800**x/cutoff, d=Math.hypot(1-r*r,r/q)
      const magnitude=[1/(d*Math.hypot(1-r*r,r/.707)),r/(d*q),r*r/d,Math.abs(1-r*r)/d][mode]
      return Math.max(-1,Math.min(1,Math.log10(Math.max(.001,magnitude))*.66+.5))
    })
  }
  function formants() {
    const m=live?.formant??p.formantMorph,i=m<.5?0:1, blend=m*2-i
    const f=vowels[i].map((x,n)=>x*(vowels[i+1][n]/x)**blend)
    plot('formant',x=>Math.max(...f.map(hz=>Math.exp(-((Math.log((180*24**x)/hz))**2)*p.formantQ*5)))*1.5-1)
  }
  panel.refresh=()=>{
    for(const input of inputs) {
      const k=input.dataset.param,{min,max,unit}=spec.parameters[k],output=input.closest('label').querySelector('output')
      input.value=p[k]
      const percent=(p[k]-min)/(max-min)
      input.style.setProperty('--pulse-fill',percent*100+'%')
      input.parentElement.style.setProperty('--pulse-angle',(-135+percent*270)+'deg')
      output.value=spec.parameters[k].labels?spec.parameters[k].labels[p[k]-min]:unit==='s'?+(p[k]*1000).toFixed(1)+' ms':
        !unit&&min===0&&max===1?Math.round(p[k]*100)+'%':+p[k].toFixed(2)+(unit?' '+unit:'')
    }
    for(const n of ['A','B'])plot(n,x=>{
      const phase=(3*x)%1
      if(n==='A'&&p.additiveA){
        let sum=0,total=0
        harmonicKeys.forEach((key,i)=>{
          const k=i+1
          if(p.hMode===1&&k%2===0||p.hMode===2&&k%2===1)return
          sum+=p[key]*Math.sin(2*Math.PI*k*phase)
          total+=p[key]
        })
        return sum/Math.max(1,total)
      }
      return displayWave(phase,p['shape'+n],p['pulseWidth'+n])
    })
    plot('env',x=>{
      const duration=p.attack+p.decay+p.release+.3
      const t=x*duration
      if(t<p.attack)return 2*t/p.attack-1
      if(t<p.attack+p.decay)return 1-2*(1-p.sustain)*(t-p.attack)/p.decay
      if(t<duration-p.release)return 2*p.sustain-1
      return 2*p.sustain*(duration-t)/p.release-1
    })
    plot('lfo',x=>lfoShape((x+p.lfo1Phase/360)%1,p.lfo1Shape))
    const picker=panel.querySelector('[data-pulse-preset]')
    if(picker.value&&Object.entries(spec.preset).some(([k,v])=>p[k]!==(pulsePresets[picker.value][k]??v)))picker.value=''
    if(!live)plot('out',()=>0)
    filter()
    formants()
  }
  panel.meter=(_,data)=>{
    live=data
    const n=data?.peak??0
    meter.value=Math.min(1,n)
    peak.value=n>1e-5?(20*Math.log10(n)).toFixed(1)+' dB':'−∞ dB'
    if(data?.wave)plot('out',x=>data.wave[Math.min(data.wave.length-1,Math.floor(x*data.wave.length))])
    if(data?.motion)plot('lfo',x=>data.motion[Math.min(data.motion.length-1,Math.floor(x*data.motion.length))])
    filter()
    formants()
  }
  panel.refresh()
}
