import { algorithmPatch, algorithms, compileNexusGraph, routeKeys, routeModes } from '../dsp/src/instruments/nexus-graph.js'
import { DCBlock, db } from '../dsp/src/core.js'
import { SVF } from '../dsp/src/svf.js'
import { nexusBeats, nexusLfoKeys, nexusOperatorKeys, nexusPresetGroups, nexusPresets, nexusRouteKeys } from '../dsp/src/instruments/nexus-parameters.js'
import { displayWave } from '../dsp/src/instruments/pulse-osc.js'
import { spectrumAnalyzer } from './spectral-field.js'
import { activeNexusPreset, nexusPresetParams } from './nexus.js'
import { modules } from './project.js'

const spec=modules.get('nexus-f4').parameters
const colors=['#7694ff','#74e9b3','#dadceb','#ff6a91']
const oscillatorShapes=[0,3,1]
const names=['01','02','03','04']
const positions=[[296,249],[126,249],[200,187],[76,187]]
const presets=Object.values(nexusPresetGroups).flat()
const svgNamespace='http://www.w3.org/2000/svg'
const selectedFill='#252a3b',inactiveFill='#0d1017',inactiveStroke='#2a2e3c'
const clamp=(v,min=0,max=1)=>Math.min(max,Math.max(min,v))
const percentage=value=>Math.round(value*100)+'%'
const time=value=>value<1?Math.round(value*1000)+' ms':value.toFixed(2)+' s'
const padded=value=>String(value).padStart(2,'0')
const number=value=>+value.toFixed(2)
const op=i=>nexusOperatorKeys[i]

function graphMatch(p) {
  return algorithms.findIndex((_,i)=>{
    const patch=algorithmPatch(i)
    return routeKeys.every(e=>p[e.mode]===patch[e.mode]&&(!p[e.mode]||p[e.delay]===patch[e.delay]))&&
      nexusOperatorKeys.every(k=>Boolean(p[k.Output])===Boolean(patch[k.Output]))
  })
}

function svg(tag,attributes) {
  const shape=document.createElementNS(svgNamespace,tag)
  for(const [key,value] of Object.entries(attributes))shape.setAttribute(key,value)
  return shape
}

function trace(points) {
  return points.map(([x,y],i)=>(i?'L':'M')+x.toFixed(2)+' '+y.toFixed(2)).join('')
}

function mountArt(root,source,id) {
  root.insertAdjacentHTML('beforeend',source.replaceAll('nexus-id-',id+'-'))
}

export function mountNexusFace(panel,t,core,library,actions) {
  const p=t.params
  const face=document.createElement('section')
  face.className='nexus-face'
  face.setAttribute('aria-label','Nexus F-4 V2 Harmonic Network')
  panel.append(face)
  mountArt(face,core,'nx-core-'+t.id)
  const scene=face.firstElementChild
  const art=new Map([...scene.querySelectorAll('[data-nexus-art]')].map(el=>[+el.dataset.nexusArt,el]))
  const texts=new Map()
  const controls=[],toggles=[],needles=new Map()
  const spectrum=spectrumAnalyzer()
  const history=[], lfoHistory=[[],[]]
  let envelope=1,lfo=0,currentRate=48000,activeEditor,activeLibrary,focusReturn,paintQueued=false
  const plot=key=>scene.querySelector('[data-nexus-plot="'+key+'"]')
  function text(index,value,color) {
    if(!texts.has(index))texts.set(index,art.get(index).querySelector('text'))
    const el=texts.get(index)
    if(el.textContent!==String(value)){
      el.textContent=value
      el.removeAttribute('textLength')
      el.removeAttribute('lengthAdjust')
    }
    if(color)el.style.fill=color
  }
  function fill(index,value) {
    const rect=art.get(index).querySelector('.fills rect')
    if(rect)rect.style.fill=value
  }
  function highlight(index,on,color=colors[0]) {
    fill(index,on?selectedFill:inactiveFill)
    const stroke=art.get(index).querySelector('.strokes use')
    if(stroke)stroke.style.stroke=on?color:inactiveStroke
  }
  function zone(el,x,y,width,height) {
    Object.assign(el.style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px'})
    face.append(el)
    return el
  }
  function button(label,rect,action) {
    const el=document.createElement('button')
    el.type='button'
    el.className='nexus-touch'
    el.setAttribute('aria-label',label)
    el.title=label
    el.onclick=e=>{e.stopPropagation();action(el)}
    return zone(el,...rect)
  }
  function toggle(label,rect,on,action,index,color) {
    const el=button(label,rect,()=>action(el))
    toggles.push(()=>{
      const active=!!on()
      el.setAttribute('aria-pressed',active)
      if(index!==undefined)highlight(index,active,color)
    })
    return el
  }
  function change(values) {
    try {
      if(Object.keys(values).some(key=>/^edge\d\d(?:Mode|Delay)$/.test(key)))compileNexusGraph({...p,...values})
      Object.assign(p,values)
      actions.commit()
      refresh()
    } catch(error) {
      actions.notify(error.message)
      refresh()
    }
  }
  function knob(label,rect,parameter,render,axis='dial') {
    const el=document.createElement('input')
    el.type='range'
    el.className='nexus-touch nexus-touch-range'
    el.setAttribute('aria-label',label)
    zone(el,...rect)
    const key=()=>typeof parameter==='function'?parameter():parameter
    const update=()=>{
      const k=key()
      el.disabled=!k
      if(!k)return
      const {min,max,step}=spec[k]
      el.min=min;el.max=max;el.step=step||'any'
      el.value=p[k]
      el.setAttribute('aria-valuetext',render(p[k],k))
    }
    function preview(next) {
      const k=key()
      if(!k)return
      const {min,max,step}=spec[k]
      p[k]=clamp(step?Math.round(next/step)*step:next,min,max)
      actions.preview()
      refresh()
    }
    el.oninput=e=>{e.stopPropagation();preview(+el.value)}
    el.onchange=e=>{e.stopPropagation();actions.commit()}
    el.onpointerdown=e=>{
      if(e.button!==0||el.disabled)return
      e.preventDefault()
      e.stopPropagation()
      el.focus({preventScroll:true})
      const {min,max}=spec[key()],initial=+el.value,bounds=el.getBoundingClientRect()
      const listener=new AbortController(), options={signal:listener.signal}
      let moved=false
      const move=ev=>{
        if(ev.pointerId!==e.pointerId)return
        const dx=ev.clientX-e.clientX,dy=e.clientY-ev.clientY
        if(!moved&&Math.hypot(dx,dy)<2)return
        moved=true
        const v=axis==='x'&&!ev.shiftKey?min+(max-min)*clamp((ev.clientX-bounds.left)/bounds.width):
          initial+(max-min)*(dx+dy)/(ev.shiftKey?1600:220)
        preview(v)
      }
      window.addEventListener('pointermove',move,options)
      const finish=ev=>{
        if(ev.pointerId!==undefined&&ev.pointerId!==e.pointerId)return
        listener.abort()
        if(moved)actions.commit()
      }
      window.addEventListener('pointerup',finish,options)
      window.addEventListener('pointercancel',finish,options)
      window.addEventListener('blur',finish,options)
      if(axis==='x'&&!e.shiftKey){moved=true;move(e)}
    }
    el.ondblclick=e=>{
      e.stopPropagation()
      const k=key()
      if(k)change({[k]:spec[k].default})
    }
    controls.push(update)
    if(axis==='dial')el.classList.add('nexus-touch-dial')
    return el
  }

  function closeEditor() {
    activeEditor?.remove()
    activeEditor=null
  }

  function formField(label,key) {
    const s=spec[key],value=p[key]
    return s.labels?`<label>${label}<select data-nexus-parameter="${key}">${s.labels.map((v,i)=>
      `<option value="${s.min+i}" ${value===s.min+i?'selected':''}>${v}</option>`).join('')}</select></label>`:
      `<label>${label}<input type="number" min="${s.min}" max="${s.max}" step="${s.step||'any'}" value="${value}" data-nexus-parameter="${key}"></label>`
  }

  function editor(anchor,title,fields) {
    closeEditor()
    const el=document.createElement('section')
    el.className='nexus-editor'
    el.setAttribute('aria-label',title)
    el.innerHTML=`<div class="nexus-editor-title"><strong>${title}</strong><button type="button" aria-label="Close editor">×</button></div><div class="nexus-editor-fields">${fields}</div>`
    face.append(el)
    activeEditor=el
    const x=Math.min(anchor.offsetLeft,800-el.offsetWidth-12)
    const y=anchor.offsetTop+8+anchor.offsetHeight+el.offsetHeight>1076
      ?anchor.offsetTop-el.offsetHeight-8:anchor.offsetTop+anchor.offsetHeight+8
    el.style.left=x+'px'
    el.style.top=Math.max(12,y)+'px'
    el.querySelector('button').onclick=e=>{e.stopPropagation();closeEditor();anchor.focus({preventScroll:true})}
    el.onchange=e=>{
      e.stopPropagation()
      const k=e.target.dataset.nexusParameter
      if(k) {
        const value=+e.target.value,{min,max}=spec[k]
        if(e.target.value&&Number.isFinite(value))change({[k]:clamp(value,min,max)})
        e.target.value=p[k]
      }
    }
    el.onpointerdown=e=>e.stopPropagation()
    el.onclick=e=>e.stopPropagation()
    el.querySelector('select,input')?.focus({preventScroll:true})
    return el
  }
  const fields=(anchor,title,rows)=>editor(anchor,title,rows.map(([name,key])=>formField(name,key)).join(''))
  function wirePicker(el,attribute,callback) {
    const select=el.querySelector('['+attribute+']')
    if(select)select.onchange=e=>{e.stopPropagation();callback(e.target.value)}
  }
  function choosePreset(name) {
    if(name)change(nexusPresetParams(name))
  }
  const currentPreset=()=>activeNexusPreset(p)
  const presetButton=button('Choose Nexus preset',[272,14,219,49],anchor=>{
    const current=currentPreset()
    const el=editor(anchor,'Preset',`<label>Sound<select data-nexus-preset><option value="">Custom</option>
      ${Object.entries(nexusPresetGroups).map(([category,names])=>`<optgroup label="${category}">
        ${names.map(name=>`<option ${name===current?'selected':''}>${name}</option>`).join('')}
      </optgroup>`).join('')}</select></label>`)
    wirePicker(el,'data-nexus-preset',name=>{choosePreset(name);closeEditor();anchor.focus({preventScroll:true})})
  })
  for(const [i,direction] of [-1,1].entries())button(i?'Next preset':'Previous preset',[491+22*i,14,22,49],()=>{
    const index=presets.indexOf(currentPreset())
    choosePreset(presets[(index<0?(i?0:presets.length-1):index+direction+presets.length)%presets.length])
  })
  button('Voice settings',[545,14,96,49],anchor=>fields(anchor,'Voice and expression',[
    ['Voice count','voiceCount'],['Mode','voiceMode'],['Glide','glide'],['Velocity gain','velocityDepth'],
    ['Velocity index','velocityIndex'],['Key scale','keyScale'],['Mod wheel','modWheel']
  ]))
  button('Output level',[653,14,135,49],anchor=>fields(anchor,'Output',[['Level','level']]))

  function closeLibrary(restore=true) {
    if(!activeLibrary)return
    activeLibrary.close()
    activeLibrary.remove()
    activeLibrary=null
    if(restore)focusReturn?.focus({preventScroll:true})
  }
  function openLibrary(anchor) {
    closeEditor()
    focusReturn=anchor
    const dialog=document.createElement('dialog')
    dialog.className='nexus-library'
    dialog.setAttribute('aria-label','Nexus V2 Algorithm Library')
    mountArt(dialog,library,'nx-library-'+t.id)
    const current=graphMatch(p)
    for(const [i,[name]] of algorithms.entries()) {
      const card=document.createElement('button')
      card.type='button'
      card.className='nexus-touch nexus-library-card'
      card.title=name
      card.setAttribute('aria-label',padded(i+1)+' · '+name)
      card.setAttribute('aria-pressed',i===current)
      Object.assign(card.style,{left:12+(i%3)*262+'px',top:88+Math.floor(i/3)*187+'px',width:'252px',height:'177px'})
      dialog.append(card)
      card.onclick=e=>{
        e.stopPropagation()
        change(algorithmPatch(i))
        closeLibrary()
      }
    }
    const back=document.createElement('button')
    back.type='button'
    back.className='nexus-touch nexus-library-return'
    back.setAttribute('aria-label','Return to Harmonic Network')
    back.title='Return to Harmonic Network'
    back.onclick=()=>closeLibrary()
    dialog.append(back)
    dialog.onkeydown=e=>e.stopPropagation()
    dialog.oncancel=e=>{e.preventDefault();closeLibrary()}
    face.append(dialog)
    activeLibrary=dialog
    dialog.showModal()
    dialog.querySelector('[aria-pressed=true]')?.focus({preventScroll:true})
  }

  const libraryButton=button('Open algorithm library',[302,91,82,27],openLibrary)
  const algorithm=()=>graphMatch(p)
  for(const [i,name] of ['Chain','Parallel','Stacks','Custom'].entries()) {
    toggle(name,[22+i*90,121,84,22],()=>i<3?algorithm()===i:algorithm()<0||algorithm()>2,
      anchor=>i<3?change(algorithmPatch(i)):openLibrary(anchor),34+i*2)
  }
  knob('Feedback amount',[135,319,121,18],'returnGain',v=>{
    text(51,percentage(v))
    art.get(53).querySelector('.fills rect').setAttribute('width',113*v)
    art.get(54).querySelector('.fills rect').setAttribute('x',137+113*v)
    return percentage(v)
  },'x')
  button('Add route',[274,307,106,22],anchor=>{
    const el=editor(anchor,'Add operator route',`<label>Connection<select data-nexus-route-picker>
      <option value="">Select a route</option>${routeKeys.map((e,i)=>
      `<option value="${i}">OP ${e.src+1} → OP ${e.dst+1}${p[e.mode]?' · '+routeModes[p[e.mode]]:''}</option>`).join('')}</select></label>`)
    wirePicker(el,'data-nexus-route-picker',index=>{if(index!=='')openRoute(anchor,+index)})
  })
  function openRoute(anchor,i) {
    const e=routeKeys[i]
    fields(anchor,'OP '+(e.src+1)+' → OP '+(e.dst+1),[
      ['Type',e.mode],['Delay',e.delay],['FM unit',e.hz],['Amount',e.amount],['FM deviation',e.frequency]
    ])
  }
  const matrixButtons=routeKeys.map((e,i)=>{
    const b=button('Edit route operator '+(e.src+1)+' to '+(e.dst+1),[548+55*e.dst,651+34*e.src,48,27],anchor=>openRoute(anchor,i))
    b.dataset.nexusEdge=i
    return b
  })

  function primaryRoute(i) {
    return routeKeys.find(e=>e.src===i&&e.dst!==i&&p[e.mode])??routeKeys[i*4]
  }
  function opRole(i) {
    const output=p[op(i).Output]>0,modulator=routeKeys.some(e=>e.src===i&&e.dst!==i&&p[e.mode])
    if(p[routeKeys[i*4+i].mode])return 'FEEDBACK'
    return output?(modulator?'MOD / CARR':'CARRIER'):(modulator?'MODULATOR':'IDLE')
  }
  function needle(layer,centerX,centerY,value,key) {
    const {min,max}=spec[key]
    if(!needles.has(layer)) {
      const group=art.get(layer).querySelector('[data-nexus-needle]')
      const path=group.querySelector('.fills path')
      const a=path.getPointAtLength(0),b=path.getPointAtLength(path.getTotalLength())
      const far=Math.hypot(a.x-centerX,a.y-centerY)>Math.hypot(b.x-centerX,b.y-centerY)?a:b
      const angle=Math.atan2(far.x-centerX,centerY-far.y)*180/Math.PI
      needles.set(layer,{group,angle})
    }
    const {group,angle}=needles.get(layer)
    const rotation=clamp((value-min)/(max-min))*270-135-angle
    group.setAttribute('transform','rotate('+rotation.toFixed(2)+' '+centerX+' '+centerY+')')
  }
  for(const [i,k] of nexusOperatorKeys.entries()) {
    const delta=197*i,artIndex=25*i,idx=76+artIndex
    button('Operator '+names[i]+' settings',[22+delta,354,163,22],anchor=>fields(anchor,'Operator '+names[i],[
      ['Tuning',k.Mode],['Ratio',k.Ratio],['Fixed Hz',k.Hz],['Fine',k.Fine],['Phase reset',k.Reset],['Carrier output',k.Output],['Pan',k.Pan]
    ]))
    knob('Operator '+names[i]+' tuning',[22+delta,378,68,43],()=>p[k.Mode]?k.Hz:k.Ratio,
      v=>{const label=p[k.Mode]?number(v)+' Hz':v.toFixed(2);text(idx,label);return label})
    toggle('Operator '+names[i]+' fixed tuning',[132+delta,388,54,22],()=>p[k.Mode],()=>change({[k.Mode]:1-p[k.Mode]}),78+artIndex,colors[i])
    for(const [j,label] of ['Sine','Triangle','Saw'].entries())toggle('Operator '+names[i]+' '+label,[22+delta+j*55,481,51,22],
      ()=>p[k.Shape]===j,()=>change({[k.Shape]:j}),82+artIndex+j*2,colors[i])
    const third=()=>i===0?k.Fine:i===3?'returnGain':primaryRoute(i).amount
    const keyNames=[k.Level,k.Phase,third]
    const labels=['Level','Phase',i===0?'Fine':i===3?'Feedback':'Modulation index']
    for(const [j,key] of keyNames.entries()) {
      const x=23+delta+57*j
      knob('Operator '+names[i]+' '+labels[j],[x,510,38,53],key,(v,key)=>{
        const value=j===0||i===3&&j===2?percentage(v):j===1?Math.round(v)+'°':i===0?(v>0?'+':'')+Math.round(v)+'c':number(v)+'r'
        text(89+artIndex+j*3,value)
        needle(88+artIndex+j*3,x+19,529,v,key)
        return value
      })
    }
  }

  for(const [i,label] of ['OP 01','OP 02','OP 03','OP 04','AMP'].entries())toggle(label+' envelope',[22+91*i,628,85,22],
    ()=>envelope===i,()=>{envelope=i;refresh()},176+2*i,colors[i]??colors[2])
  const envelopeKeys=['Attack','Hold','Decay','Sustain','Release']
  const ampKeys=['attack',null,'decay','sustain','release']
  const envelopeParams=i=>i===4?ampKeys:envelopeKeys.map(field=>op(i)[field])
  for(const [i,label] of envelopeKeys.entries())knob('Envelope '+label,[24+91*i,768,76,45],
    ()=>envelopeParams(envelope)[i],v=>{
      const value=i===3?percentage(v):time(v)
      text(189+i*2,value,colors[envelope]??colors[2])
      return value
    })
  button('Envelope options',[400,597,80,27],anchor=>{
    if(envelope!==4)fields(anchor,'Operator envelope',[['Curve',op(envelope).Curve],['Loop',op(envelope).Loop]])
    else fields(anchor,'Amp envelope',ampKeys.filter(Boolean).map(k=>[k,k]))
  })

  const lfoKeys=()=>nexusLfoKeys[lfo]
  for(const [i,label] of ['LFO 1','LFO 2','Sample and hold'].entries())toggle(label,[22+i*90,863,84,22],
    ()=>i===2?p[lfoKeys()[0]]===4:lfo===i&&p[lfoKeys()[0]]!==4,()=>{
      if(i<2){lfo=i;refresh()}
      else change({[lfoKeys()[0]]:p[lfoKeys()[0]]===4?0:4})
    },251+i*2)
  toggle('Sync LFO to tempo',[292,863,84,22],()=>p[lfoKeys()[2]],()=>change({[lfoKeys()[2]]:1-p[lfoKeys()[2]]}),257)
  knob('LFO rate',[22,954,85,20],()=>lfoKeys()[p[lfoKeys()[2]]?3:1],(v,key)=>{
    const value=spec[key].labels?.[v]??number(v)+' Hz'
    text(261,'RATE '+value)
    return value
  })
  knob('LFO phase',[120,954,92,20],()=>lfoKeys()[4],v=>{text(262,'PHASE '+Math.round(v)+'°');return Math.round(v)+'°'})
  knob('Motion depth',[237,954,100,20],'motion',v=>{text(263,'DEPTH '+percentage(v));return percentage(v)})
  button('LFO settings',[284,833,94,23],anchor=>fields(anchor,'LFO '+(lfo+1),lfoKeys().map((key,i)=>
    [['Shape','Rate','Clock','Division','Phase','Smooth','Retrigger','Polarity','Scope'][i],key])))
  button('Open modulation matrix',[21,974,354,22],anchor=>editor(anchor,'Modulation matrix',
    nexusRouteKeys.map(([source,target,amount,enabled],i)=>formField('Route '+(i+1),enabled)+formField('Source',source)+
      formField('Target',target)+formField('Amount',amount)).join('')))

  for(const [i,label] of spec.filterMode.labels.entries())toggle(label+' filter',[412+58*i,949,53,22],
    ()=>p.filterMode===i,()=>change({filterMode:i}),277+2*i,colors[1])
  knob('Filter cutoff',[650,866,38,58],'cutoffHz',v=>{
    const label=v>=1000?number(v/1000)+'k':String(Math.round(v))
    text(272,label);needle(271,669,885,v,'cutoffHz')
    return label+' Hz'
  })
  knob('Shaper drive',[720,866,38,58],'drive',v=>{
    text(275,percentage(v/spec.drive.max));needle(274,739,885,v,'drive')
    return number(v)+' dB'
  })
  knob('Shaper wet mix',[665,974,90,22],'wet',v=>{text(286,'WET '+percentage(v));return percentage(v)})
  button('Spectral shaper settings',[688,833,94,23],anchor=>fields(anchor,'Spectral shaper',[
    ['Resonance','resonanceQ'],['Envelope amount','filterEnvOct'],['Wet mix','wet']
  ]))
  for(const [i,key] of ['bright','metal','motion','returnGain'].entries())knob('Performance '+key,[135+i*150,1018,114,40],key,v=>{
    text(292+i*2,percentage(v));return percentage(v)
  })
  button('Mono, poly or legato',[708,1017,76,36],anchor=>fields(anchor,'Voice mode',[
    ['Mode','voiceMode'],['Voices','voiceCount'],['Glide','glide']
  ]))

  function plotWave(key,rect,fn,color,opacity=1) {
    const [x,y,w,h]=rect, points=Array.from({length:121},(_,i)=>{
      const t=i/120
      return [x+t*w,y+h*(.5-.44*clamp(fn(t),-1,1))]
    })
    plot(key).append(svg('path',{d:trace(points),stroke:color,'stroke-width':1,opacity}))
  }

  function graph() {
    const g=plot('topology')
    g.replaceChildren()
    const edges=routeKeys.filter(e=>p[e.mode])
    const curve=(d,color='#737c92',dash='none')=>svg('path',{d,stroke:color,'stroke-width':1.2,'stroke-dasharray':dash})
    for(const e of edges) {
      const [x,y]=positions[e.src],[a,b]=positions[e.dst]
      if(e.src===e.dst){
        g.append(svg('ellipse',{cx:x-5,cy:y-10,rx:31,ry:17,stroke:colors[e.src],'stroke-dasharray':'3 3'}))
        continue
      }
      const horizontal=Math.abs(y-b)<6
      const d=horizontal?`M${x+(x<a?17:-17)} ${y}H${a+(a>x?-17:17)}`:
        `M${x} ${y+15} C${x} ${(y+b)/2} ${a} ${(y+b)/2} ${a} ${b-15}`
      const delayed=p[e.delay]
      g.append(curve(d,delayed?colors[e.src]:'#737c92',delayed?'3 3':'none'))
    }
    for(const [i,k] of nexusOperatorKeys.entries())if(p[k.Output]>0) {
      const [x,y]=positions[i]
      g.append(curve(`M${x} ${y+15}V290H347`,colors[i]),svg('circle',{cx:x,cy:290,r:1.75,fill:colors[i]}))
    }
  }

  function envelopeGraph() {
    const el=plot('envelopes')
    el.replaceChildren()
    const rows=Array.from({length:5},(_,i)=>envelopeParams(i).map(key=>key?p[key]:0))
    const longest=Math.max(.2,...rows.map(([a,h,d,,r])=>a+h+d+r))
    for(const i of [0,1,2,3,4].filter(i=>i!==envelope).concat(envelope)) {
      if(i===4&&envelope!==4)continue
      const [a,h,d,s,r]=rows[i], chosen=i===envelope, color=colors[i]??colors[2]
      const x=v=>28+440*clamp(Math.log1p(v/.015)/Math.log1p((longest+.15)/.015))
      const [start,attack,hold,decay,end]=[0,a,a+h,a+h+d,a+h+d+.13].map(x)
      const stop=Math.max(end+2,x(a+h+d+.13+r)), level=757-91*s
      const curved=i!==4&&p[op(i).Curve]
      const ease=v=>curved?(1-Math.exp(-4*v))/.9816843611112658:v
      const points=[[start,757]]
      for(let j=1;j<=16;j++)points.push([x(a*j/16),757-88*ease(j/16)])
      points.push([hold,669])
      for(let j=1;j<=16;j++)points.push([x(a+h+d*j/16),669+(level-669)*ease(j/16)])
      points.push([end,level])
      for(let j=1;j<=16;j++)points.push([x(a+h+d+.13+r*j/16),757-(757-level)*(1-ease(j/16))])
      el.append(svg('path',{d:trace(points),stroke:color,'stroke-width':chosen?1.7:.8,opacity:chosen?1:.53}))
      if(chosen)for(const [x,y] of [[attack,669],[hold,669],[decay,level],[end,level],[stop,757]]) {
        el.append(svg('circle',{cx:x,cy:y,r:3,fill:'#0d1017',stroke:color,'stroke-width':1.5}))
      }
    }
  }

  function motionGraph() {
    plot('motion').replaceChildren()
    const bpm=actions.bpm()
    const rates=nexusLfoKeys.map(([,rate,sync,division])=>p[sync]?bpm/(60*nexusBeats[p[division]]):p[rate])
    for(const [i,[shape,,,,phase,,,polarity]] of nexusLfoKeys.entries()) {
      const color=colors[i], rect=[23,896,356,54]
      if(p[shape]===4) {
        const samples=lfoHistory[i]
        if(samples.length>1) {
          const points=samples.flatMap((v,j)=>{
            const x=rect[0]+rect[2]*j/(samples.length-1)
            const item=[x,rect[1]+rect[3]*(.5-.44*v)]
            return j?[[x,rect[1]+rect[3]*(.5-.44*samples[j-1])],item]:[item]
          })
          plot('motion').append(svg('path',{d:trace(points),stroke:color,'stroke-width':1}))
        }
        continue
      }
      const cycles=2*rates[i]/rates[lfo]
      plotWave('motion',rect,t=>{
        const x=(t*cycles+p[phase]/360)%1
        const wave=p[shape]===3?(x<.5?1:-1):displayWave(x,[0,3,1][p[shape]])
        return p[polarity]?(wave+1)/2:wave
      },color,i===lfo?1:.8)
    }
  }

  let shaperSettings,shaperResponse
  function shaperGraph() {
    const {cutoffHz,bright,resonanceQ,filterMode,drive,wet}=p
    const signature=[currentRate,cutoffHz,bright,resonanceQ,filterMode,wet].join('/')
    if(signature!==shaperSettings) {
      shaperSettings=signature
      const filter=new SVF(),dc=new DCBlock(currentRate)
      filter.set(currentRate,cutoffHz*2**bright,resonanceQ)
      const impulse=new Float64Array(2048)
      for(let i=0;i<impulse.length;i++) {
        const sample=Number(i===0)
        filter.next(sample)
        const output=[filter.low,filter.band,filter.high,filter.low+filter.high][filterMode]
        impulse[i]=sample*(1-wet)+dc.next(output)*wet
      }
      shaperResponse=Array.from({length:121},(_,i)=>{
        const w=Math.min(currentRate*.49,20*800**(i/120))/currentRate*Math.PI*2
        const c=Math.cos(w),s=Math.sin(w)
        let x=1,y=0,re=0,im=0
        for(const sample of impulse) {
          re+=sample*x
          im+=sample*y
          const next=x*c-y*s
          y=x*s+y*c
          x=next
        }
        const magnitude=Math.hypot(re,im)
        return clamp(.58+Math.log10(Math.max(.001,magnitude))*.34)*2-1
      })
    }
    plot('shaper').replaceChildren()
    plotWave('shaper',[413,865,225,70],t=>shaperResponse[Math.round(t*120)],colors[1])
    const gain=db(drive)
    plotWave('shaper',[413,865,225,70],t=>{
      const level=2*t-1
      return gain>1?Math.tanh(level*gain)/Math.sqrt(gain):level
    },colors[3],.8)
  }

  function renderGraphs() {
    paintQueued=false
    if(!face.isConnected)return
    graph()
    envelopeGraph()
    motionGraph()
    shaperGraph()
    for(const [i,k] of nexusOperatorKeys.entries()) {
      const key='operator-'+(i+1)
      plot(key).replaceChildren()
      plotWave(key,[23+197*i,428,163,46],x=>displayWave((3*x+p[k.Phase]/360)%1,oscillatorShapes[p[k.Shape]]),colors[i])
    }
  }

  function refresh() {
    const current=currentPreset(),matching=algorithm()
    text(5,current?'PRESET / '+nexusPresets[current].category.toUpperCase():'PRESET')
    text(6,(current??'Custom').toUpperCase())
    presetButton.title='Preset '+(current??'Custom')+' · choose sound'
    text(33,matching>=0?'ALG '+padded(matching+1)+' / 12':'CUSTOM / 12')
    libraryButton.title='Algorithm library · '+(matching>=0?algorithms[matching][0]:'Custom')
    const voiceLimit=p.voiceMode?1:p.voiceCount
    text(10,padded(activeVoices)+' / '+padded(voiceLimit))
    text(285,'DC BLOCK')
    text(290,['MONO / POLY','MONO','LEGATO'][p.voiceMode])
    const feedback=routeKeys.find(e=>e.src===e.dst&&p[e.mode])
    text(49,feedback?'FEEDBACK '+padded(feedback.src+1):'FEEDBACK')
    for(const [i,k] of nexusOperatorKeys.entries()) {
      text(75+25*i,opRole(i))
      text(77+25*i,p[k.Mode]?'FREQ':'RATIO')
      art.get(243+i).style.opacity=p[k.Output]>0?1:.32
    }
    for(const [i,e] of routeKeys.entries()) {
      const layer=210+i*2,on=p[e.mode]>0
      highlight(layer,on,on?colors[e.src]:inactiveStroke)
      text(layer+1,on?(e.src===e.dst?'FB':routeModes[p[e.mode]]):'·',on?colors[e.src]:'#9ba3b7')
      matrixButtons[i].setAttribute('aria-label','Operator '+(e.src+1)+' to '+(e.dst+1)+' '+(on?routeModes[p[e.mode]]:'unused'))
    }
    const summary=nexusRouteKeys.filter(([source,,amount,enabled])=>p[source]&&p[amount]&&p[enabled]).slice(0,2)
      .map(([source,target])=>spec[source].labels[p[source]]+' → '+spec[target].labels[p[target]])
    text(264,summary.length?summary.join('     '):'MOD MATRIX')
    for(const fn of controls)fn()
    if(envelope===4)text(191,'—')
    for(const fn of toggles)fn()
    if(!paintQueued) {
      paintQueued=true
      requestAnimationFrame(renderGraphs)
    }
  }

  let activeVoices=0
  function drawMeter(_,data) {
    if(!data) {
      activeVoices=0
      history.length=0
      for(const trace of lfoHistory)trace.length=0
      motionGraph()
      plot('spectrum').replaceChildren()
      text(67,'—')
      text(70,'—')
      meter(0)
    }else {
      activeVoices=data.voices??0
      meter(data.peak??0)
      if(data.lfo) {
        for(const [i,value] of data.lfo.entries()) {
          lfoHistory[i].push(value)
          if(lfoHistory[i].length>40)lfoHistory[i].shift()
        }
        if(nexusLfoKeys.some(keys=>p[keys[0]]===4))motionGraph()
      }
      if(data.spectrum?.length===1024) {
        currentRate=data.rate
        const result=spectrum(data.spectrum,currentRate)
        const audible=result.centroid>0
        text(67,audible?(result.centroid/1000).toFixed(2):'—')
        text(70,audible?Math.round(result.brightness*100):'—')
        history.push(result.bins.slice())
        if(history.length>12)history.shift()
        const g=plot('spectrum')
        g.replaceChildren()
        history.forEach((bins,i)=>{
          const age=history.length-1-i
          const points=Array.from({length:132},(_,j)=>{
            const hz=20*1000**(j/131),index=clamp(hz*1024/currentRate,0,bins.length-1)
            const a=Math.floor(index),b=Math.min(a+1,bins.length-1),value=bins[a]+(bins[b]-bins[a])*(index-a)
            return [417+343*j/131+i*1.25,287-i*5.7-clamp((value+94)/94)*92]
          })
          g.append(svg('path',{d:trace(points),stroke:colors[Math.min(3,Math.floor(i/3))],
            'stroke-width':.85,opacity:.88-age*.035}))
        })
      }
    }
    text(10,padded(activeVoices)+' / '+padded(p.voiceMode?1:p.voiceCount))
  }
  function meter(value) {
    const peak=value>1e-5?20*Math.log10(value):-96
    text(12,value>1e-5?'OUT '+Math.round(peak)+' dB':'OUT −∞ dB')
    const lit=Math.round(clamp((peak+60)/60)*16)
    for(let i=0;i<16;i++)fill(13+i,i<lit?i>13?colors[3]:colors[1]:'#272c3b')
  }
  face.onpointerdown=e=>{if(e.target instanceof HTMLElement&&!e.target.closest('.nexus-editor, .nexus-touch'))closeEditor()}
  face.onkeydown=e=>{
    if(e.key==='Escape'&&activeEditor){e.preventDefault();e.stopPropagation();closeEditor()}
  }
  panel.refresh=refresh
  panel.meter=drawMeter
  drawMeter(0)
  refresh()
}
