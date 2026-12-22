import { mountAbyss } from './abyss-face.js'
import { mountNexusFace } from './nexus-face.js'
import { atlasFace, wireAtlas } from './atlas.js'
import { pulseFace, wirePulse } from './pulse.js'
import { chromaFace, wireChroma } from './chroma.js'
import { mountRelayFace, relayFolded } from './relay-face.js'
import { isSynth, modules } from './project.js'
import { paintPlot, limiterTrace } from './displays.js'

// Indices address the original Penpot layers, in export order. Controls use
// the same 1:1 coordinate system as the 764 px / 746 px faceplates.
const heights = {
  'pulse-b1':225, 'elev-a3':236, 'nexus-f4':262, 'atlas-s2':256, 'morphogen-bz':380,
  'orbital-k01':224, 'nightform-sn4':236, 'helio-h8':192, 'elev-cl4':185,
  'orbital-t02':199, 'aureole-c9':211, ferrum:148, 'vector-ld1':224,
  'prisma-room':196, 'dither-bx8':192, 'chroma-eq5':225, 'vector-cp2':204,
  'atlas-f2':206, 'prisma-ch3':211, 'pulse-sc1':220
}
const folded = {'vector-ld1':'ld-fold','prisma-room':'room-fold'}
const assets = new Map()
const chromaViews = new Map()
const pct = n=>Math.round(n*100)+'%'
const hz = n=>n>=1000?+(n/1000).toFixed(2)+' kHz':+n.toFixed(n<10?2:1)+' Hz'
const ms = n=>n>=1?+n.toFixed(2)+' s':+(n*1000).toFixed(1)+' ms'
const db = n=>+n.toFixed(1)+' dB'
const translate = (node,x,y)=>node.setAttribute('transform',`translate(${x} ${y})`)
const rotate = (node,angle,x,y)=>node.setAttribute('transform',`rotate(${angle} ${x} ${y})`)
const box = (node,x,y,w,h)=>Object.assign(node.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'})
const clamp = n=>Math.max(0,Math.min(1,n))

function artwork(name) {
  if(!assets.has(name)) assets.set(name,fetch(new URL('./panels/'+name+'.svg',import.meta.url))
    .then(r=>{if(!r.ok) throw Error(name);return r.text()})
    .catch(error=>{assets.delete(name);throw error}))
  return assets.get(name)
}

export async function mountRack(main,project,panelDetails,panelActions) {
  const units=new Map(project.tracks.flatMap(t=>[t,...t.fx]).map(u=>[u.id,u]))
  for(const id of chromaViews.keys())if(!units.has(id))chromaViews.delete(id)
  await Promise.all([...main.querySelectorAll('.panel')].map(async (panel,index)=>{
    const u=units.get(panel.dataset.unit)
    const open=panel.dataset.open==='true'
    if(u.type==='abyss-b16'){
      const svg=await fetch(new URL('./abyss-core.svg',import.meta.url)).then(r=>{if(!r.ok)throw Error('Abyss artwork');return r.text()})
      if(panel.isConnected)mountAbyss(panel,u,svg,panelActions)
      return
    }
    if(u.type==='relay-dl4') {
      const svg=await artwork('relay-v2')
      if(panel.isConnected) {
        if(open)mountRelayFace(panel,u,svg,panelActions)
        else relayFolded(panel,svg)
      }
      return
    }
    if(u.type==='chroma-v2') {
      panel.innerHTML=chromaFace(open)
      if(open) {
        if(!chromaViews.has(u.id))chromaViews.set(u.id,{band:6})
        wireChroma(panel,u,chromaViews.get(u.id),panelActions)
        for(const input of panel.querySelectorAll('[data-chroma-dial]'))drag(input,'dial')
      }
      return
    }
    const pulse=u.type==='pulse-b1', atlas=u.type==='atlas-s2', nexus=u.type==='nexus-f4'
    if(nexus&&u.params.schemaVersion===2) {
      const [core,library]=await Promise.all([artwork('nexus-v2-core'),artwork('nexus-v2-lib')])
      if(panel.isConnected)mountNexusFace(panel,u,core,library,panelActions)
      return
    }
    if((pulse||atlas)&&u.params.schemaVersion===2) {
      panel.innerHTML=pulse?pulseFace(u,project.bpm):atlasFace(u)
      if(pulse)wirePulse(panel,u);else wireAtlas(panel,u)
      for(const input of panel.querySelectorAll('.pulse-dial input,.atlas-dial input'))drag(input,'dial')
      for(const details of panel.querySelectorAll('details')) {
        const key=u.id+':'+(details.dataset.pulseDetails??details.dataset.panelDetails)
        details.open=panelDetails.has(key)
        details.ontoggle=()=>details.open?panelDetails.add(key):panelDetails.delete(key)
      }
      return
    }
    const name=(!open && folded[u.type]) || u.type
    panel.style.height=(open?heights[u.type]:42)+'px'
    const svg=await artwork(name)
    if(!panel.isConnected)return
    // Namespace gradients, filters and clips for duplicate instances.
    panel.innerHTML=svg.replace(/(id="|#)pp(\d+)/g,'$1rack'+index+'-$2')
    const face=panel.firstElementChild
    const {x,y}=face.viewBox.baseVal
    face.style.left=x+'px';face.style.top=y+'px'
    face.setAttribute('aria-hidden','true')
    wire(panel,u,project,name,open)
  }))
}

function drag(el,axis) {
  el.onpointerdown=e=>{
    if(e.button!==0) return
    e.preventDefault()
    el.focus({preventScroll:true})
    el.setPointerCapture(e.pointerId)
    const rect=el.getBoundingClientRect()
    const min=+el.min, span=+el.max-min, initial=+el.value
    const move=ev=>{
      const relative=(ev.clientX-e.clientX+e.clientY-ev.clientY)/(ev.shiftKey?1500:150)
      const n=axis==='dial'||e.shiftKey ? (initial-min)/span+relative :
        axis==='x'?(ev.clientX-rect.left)/rect.width:(rect.bottom-ev.clientY)/rect.height
      el.value=min+span*clamp(n)
      el.dispatchEvent(new Event('input',{bubbles:true}))
    }
    if(axis!=='dial')move(e)
    el.onpointermove=move
    el.onlostpointercapture=()=>{
      el.onpointermove=null
      if(+el.value!==initial)el.dispatchEvent(new Event('change',{bubbles:true}))
    }
  }
}

function wire(panel,u,project,name,open) {
  const p=u.params, info=modules.get(u.type)
  const layers=[...panel.querySelectorAll('[data-layer]')]
  const layer=i=>layers[i]
  const text=(i,value,anchor='middle')=>{
    const node=layer(i).querySelector('text')
    if(!node.hasAttribute('text-anchor')){
      const x=+node.getAttribute('x'), w=+node.getAttribute('textLength')
      node.setAttribute('x',x+(anchor==='end'?w:anchor==='middle'?w/2:0))
      node.removeAttribute('textLength')
      node.setAttribute('text-anchor',anchor)
    }
    node.textContent=value
  }
  const add=(tag,label,rect)=>{
    const el=document.createElement(tag)
    el.className='hit'
    el.title=label
    el.setAttribute('aria-label',label)
    box(el,...rect)
    panel.append(el)
    return el
  }
  const button=(act,rect,label,pressed)=>{
    const el=add('button',label,rect)
    el.dataset.act=act
    if(pressed!==undefined)el.setAttribute('aria-pressed',pressed)
    return el
  }
  const choice=(key,value,rect,label)=>{
    const el=button('switch',rect,label,p[key]===value)
    el.dataset.key=key
    el.dataset.value=value
  }
  const redraw=[]
  panel.refresh=()=>redraw.forEach(fn=>fn())
  function control(key,axis,rect,output,format,paint,anchor='middle') {
    const spec=info.parameters[key]
    const el=add('input',info.name+' / '+key,rect)
    el.type='range'
    el.min=spec.min;el.max=spec.max
    el.step=spec.step || 'any'
    el.dataset.axis=axis;el.dataset.param=key
    drag(el,axis)
    redraw.push(()=>{
      const val=p[key], n=(val-spec.min)/(spec.max-spec.min)
      el.value=val
      const value=format(val,n)
      el.setAttribute('aria-valuetext',value)
      el.title=key+' · '+value+' · Drag / Shift for fine adjustment'
      if(output!==null)text(output,value,anchor)
      paint(n,val)
    })
    // Range inputs with step=any don't implement consistent keyboard increments.
    el.onkeydown=e=>{
      if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return
      e.preventDefault()
      const increment=spec.step||(spec.max-spec.min)/(e.shiftKey?1000:100)
      el.value=+el.value+increment*(['ArrowUp','ArrowRight'].includes(e.key)?1:-1)
      el.dispatchEvent(new Event('input',{bubbles:true}))
      el.dispatchEvent(new Event('change',{bubbles:true}))
    }
  }
  function rotary(key,num,value,x,y,format) {
    const g=layer(num)
    const paths=g.querySelectorAll('path[style*="stroke:"]')
    const pointer=paths[paths.length-1], arc=paths[paths.length-2]
    const radius=+g.getAttribute('width')/2-5
    control(key,'dial',[x-32,y-30,64,80],value,format,n=>{
      const angle=(n-.5)*270*Math.PI/180
      const tip=r=>[x+Math.sin(angle)*r,y-Math.cos(angle)*r]
      const start=radius/Math.SQRT2
      arc.setAttribute('d',`M${x-start},${y+start}A${radius},${radius} 0 ${n>2/3?1:0} 1 ${tip(radius)}`)
      pointer.setAttribute('d',`M${x},${y}L${tip(radius*.53)}`)
    })
  }
  function slider(key,num,x,y,w,format,diamond=false) {
    const g=layer(num), thumb=g.lastElementChild
    const cap=thumb.querySelector('ellipse')
    const start=cap?+cap.getAttribute('cx'):parseFloat(thumb.querySelector('path').getAttribute('d').slice(1))
    const filled=diamond?g.children.length-3:g.children.length-1
    control(key,'x',[x,y-14,w,28],num-1,format,n=>{
      const dest=x+w*n
      translate(thumb,dest-start,0)
      if(diamond)translate(thumb.previousElementSibling,dest-start,0)
      for(let j=filled-1;j>=filled-(diamond?2:1);j--) {
        for(const path of g.children[j].querySelectorAll('path'))path.setAttribute('d',`M${x},${y}H${dest}`)
      }
    },'end')
  }
  const enabled=info.kind==='instrument'?!u.mute:!p.bypass
  if(isSynth(u)) {
    const bz=name==='morphogen-bz'
    const display=layer(bz?29:8)
    button('mute',bz?[637,4,35,32]:[705,5,46,28],'Mute '+u.name,u.mute)
    if(u.mute) layer(bz?3:4).style.opacity=.22
    button('tap',{'pulse-b1':[16,51,290,85],'elev-a3':[14,49,335,131],'nexus-f4':[14,49,356,193],
      'atlas-s2':[14,49,735,103],'morphogen-bz':[170,56,388,251]}[name],'Play '+u.name)
    display.classList.add('reactive')
    panel.meter=level=>display.style.filter=level>.005?'brightness('+(1+Math.min(.8,level*2))+')':''
  } else if(info.kind==='instrument') {
    const power={'orbital-k01':[4,716,15,30,30],'nightform-sn4':[6,710,10,32,24],'helio-h8':[97,728,14,22,22]}[name]||[4,706,6,44,28]
    button('mute',power.slice(1),'Mute '+u.name,u.mute)
    if(u.mute) layer(power[0]).style.opacity=.2
    const pad={'orbital-k01':[22,83,306,117],'nightform-sn4':[638,10,61,24],'helio-h8':[193,116,148,49],
      'elev-cl4':[14,48,344,119],'orbital-t02':[14,48,300,132],'aureole-c9':[14,48,484,146]}[name]
    button('tap',pad,'Play '+u.name)
    if(name==='nightform-sn4')button('tap',[18,54,300,163],'Play '+u.name)
    const display={'orbital-k01':7,'nightform-sn4':11,'helio-h8':55}[name]??8
    layer(display).classList.add('reactive')
    panel.meter=level=>{
      layer(display).style.filter=level>.005?'brightness('+(1+Math.min(1,level*2))+')':''
      if(name==='nightform-sn4')layer(11).style.scale=1+Math.min(.08,level*.2)
    }
  } else {
    const special={'ld-fold':[3,650,8,42,26],'room-fold':[3,650,8,42,26],ferrum:[4,644,4,46,26],
      'vector-ld1':[6,640,6,65,25],'prisma-room':[4,650,8,42,26],'dither-bx8':[5,610,6,82,26]}
    const [light,x,y,w,h]=special[name]||[4,687,5,47,28]
    const header=button('fold',[0,0,x,36],(open?'Collapse ':'Expand ')+info.name)
    header.setAttribute('aria-expanded',open)
    if(panel.closest('article').querySelector('.fx-grip'))header.title+=' · Drag to reorder · Alt + arrows to move'
    button('bypass',[x,y,w,h],'Bypass '+info.name,!enabled)
    if(x+w<710)button('fold',[x+w,0,746-x-w,36],open?'Collapse':'Expand')
    if(!enabled) {
      if(name==='dither-bx8'){
        translate(layer(5),36,0);swapInk(layer(6),layer(7))
      } else if(name==='vector-ld1') {layer(6).style.opacity=.2;text(5,'BYP')}
      else { translate(layer(light),special[name]?-13:-17,0);layer(light).style.opacity=.45 }
    }
    if(!open) {
      if(!special[name]) layer(0).querySelector('rect')?.setAttribute('height',42)
      if(name==='ferrum'||name==='dither-bx8')rotate(layer(name==='ferrum'?5:8),180,716,16)
      return
    }
  }
  const percent=(_,n)=>pct(n)
  function flip(from,to) {
    swapInk(layer(from),layer(to))
    swapInk(layer(from+1),layer(to+1))
  }
  switch(name){
    case 'pulse-b1': {
      ;['Sine','Saw','Square','Triangle'].forEach((label,i)=>choice('shape',i,[27+67*i,142,62,27],label))
      if(p.shape)flip(9,9+2*p.shape)
      button('switch',[27,174,266,23],'Legato',!!p.legato).dataset.key='legato'
      if(!p.legato)text(17,'MONO / RETRIGGER')
      slider('cutoff',21,341,91,166,hz)
      slider('drive',25,551,91,166,percent)
      slider('envelope',29,341,167,166,pct)
      slider('glide',33,551,167,166,ms)
      break
    }
    case 'elev-a3': {
      choice('shape',1,[14,190,103,30],'Saw')
      choice('shape',2,[124,190,103,30],'Square')
      button('switch',[235,190,114,30],'Slide',!!p.legato).dataset.key='legato'
      if(!p.legato) {
        layer(13).querySelector('rect').style.fill=layer(11).querySelector('rect').style.fill
        layer(14).querySelector('text').style.fill=layer(12).querySelector('text').style.fill
      }
      if(p.shape===2)flip(9,11)
      ;['tune','cutoff','resonance','envDepth','decay','accent'].forEach((k,i)=>{
        const num=18+4*i, bars=layer(num).querySelectorAll('rect[height="10"]')
        control(k,'x',[374+129*(i%3),79+86*Math.floor(i/3),101,30],num-1,
          [v=>v+' st',v=>hz(Math.round(v)),percent,percent,v=>ms(Math.round(v*1000)/1000),pct][i],n=>{
            bars.forEach((b,j)=>b.style.fill=j<Math.round(n*bars.length)?'#ddef61':'#4b482c')
          },'end')
      })
      break
    }
    case 'nexus-f4':
      for(let i=0;i<4;i++){
        const x=395+188*(i%2), y=110+90*Math.floor(i/2)
        slider('index'+(i+1),13+6*i,x,y,148,percent)
        control('ratio'+(i+1),'dial',[x-6,y-57,161,26],14+6*i,v=>v.toFixed(2),()=>{},'end')
      }
      break
    case 'atlas-s2':
      ;['mix','cutoff','resonance','attack','decay','sustain'].forEach((k,i)=>
        slider(k,11+3*i,22+124*i,195,103,[pct,hz,percent,ms,ms,pct][i]))
      break
    case 'morphogen-bz': {
      const modes=['spectral','fm','granular','chaos','feedback','cross']
      modes.forEach((k,i)=>{
        const el=button('engine',[24,88+31*i,127,25],'Toggle '+k)
        el.dataset.key=k
        redraw.push(()=>{
          el.setAttribute('aria-pressed',p[k]>0)
          layer(10+i*3).querySelector('rect').style.fill=p[k]>0?'#70d7cd':'#244449'
        })
      })
      ;['morph','chaos','mutation','density','feedback'].forEach((k,i)=>
        slider(k,33+i*3,586,92+47*i,145,k==='density'?percent:pct))
      ;['parentA','parentB','cross','mutate','saveGenome'].forEach((act,i)=>{
        button(act,[[144,326,92,32],[246,326,92,32],[348,326,106,32],[465,326,106,32],[583,326,153,32]][i],
          ['Listen to parent A','Listen to parent B','Cross parents','Mutate selected genome','Save genome and sound settings'][i])
      })
      button('lab',[20,321,117,43],'Genome editor')
      button('mutate',[672,5,78,32],'Mutate')
      if(u.parent)flip(48,50)
      text(47,'SEED '+String(u.seed).padStart(5,'0'),'start')
      redraw.push(()=>text(28,'SPECTRAL BODY / '+(u.preview?'CHILD '+u.child.seed:'GENOME A × B'),'start'))
      const body=layer(29)
      const lines=[...body.querySelectorAll('path')].filter(el=>el.style.stroke&&el.getAttribute('d').length>800)
      const bars=body.querySelectorAll('rect[width="3"]')
      const brighten=panel.meter
      panel.meter=(level,data)=>{
        brighten(level)
        const m=data?.morph??p.morph
        const [a,b]=u.preview?[u.child,u.child]:u.genomes
        const harmonic=i=>a.spectrum[i]*(1-m)+b.spectrum[i]*m
        lines.forEach((el,i)=>{
          const scale=1+Math.min(.28,level*.55)+.6*harmonic(i+1)-.04
          el.setAttribute('transform','translate(364 0) scale('+scale+' 1) translate(-364 0)')
        })
        bars.forEach((el,i)=>{
          const h=2+Math.min(34,Math.sqrt(harmonic(Math.floor(i*32/bars.length)))*(25+level*40))
          el.setAttribute('height',h);el.setAttribute('y',296-h)
        })
        text(26,'POLY / '+(data?.voices||0)+' OF 8')
      }
      redraw.push(()=>panel.meter(0))
      break
    }
    case 'orbital-k01':
      ;['tune','decay','sweep','click'].forEach((key,i)=>{
        const x=387.5+94*i
        control(key,'dial',[x-37,86,74,108],23+i*14,[hz,ms,(_,n)=>pct(n),pct][i],n=>rotate(layer(12+14*i),270*n-135,x,123.5))
      })
      redraw.push(()=>text(9,p.tune.toFixed(1)+' Hz','end'))
      break
    case 'nightform-sn4':
      slider('tune',16,350,103,164,v=>hz(Math.round(185*v)),true)
      slider('wire',20,557,103,164,pct,true)
      slider('snap',24,350,186,164,pct,true)
      slider('decay',28,557,186,164,ms,true)
      break
    case 'helio-h8':
      choice('open',0,[193,40,70,37],'Closed')
      choice('open',1,[271,40,70,37],'Open')
      if(p.open){swapInk(layer(50),layer(52));swapInk(layer(51),layer(53))}
      ;['metal',p.open?'openDecay':'closedDecay','level'].forEach((k,i)=>{
        control(k,'y',[410+i*120,43,45,96],69+i*13,[pct,ms,db][i],n=>{
          translate(layer(68+i*13),0,139-96*n-[78,103,66][i])
        })
      })
      break
    case 'elev-cl4':
      ;['voices','spread','air','tail'].forEach((k,i)=>{
        const bars=layer(10+i*3).querySelectorAll('rect[width="21"]')
        control(k,'y',[389+i*94,75,44,64],11+3*i,[String,v=>ms(v*.012),pct,ms][i],n=>{
          bars.forEach((b,j)=>b.style.fill=j<Math.round(n*bars.length)?'#dcf54c':'#303f23')
        })
      })
      break
    case 'orbital-t02':
      ;['tune','pitchDrop','pitchDecay','damping'].forEach((k,i)=>rotary(k,9+i*3,11+i*3,361+104*i,94,[hz,pct,ms,(_,n)=>pct(n)][i]))
      break
    case 'aureole-c9':
      ;['brightness','decay','noise'].forEach((k,i)=>{
        const x=542+i*83,g=layer(10+i*3),cap=g.lastElementChild
        const base=+cap.querySelector('rect').getAttribute('y')+5
        control(k,'y',[x-20,75,40,89],11+i*3,[pct,ms,pct][i],n=>{
          const y=164-89*n
          translate(cap,0,y-base)
          for(const line of cap.previousElementSibling.querySelectorAll('path'))line.setAttribute('d',`M${x},${y}V164`)
        })
      })
      break
    case 'ferrum':
      button('bypass',[18,110,162,20],'Soft clip',enabled)
      if(!enabled)text(22,'SOFT CLIP  /  OFF')
      ;['drive','tone','mix'].forEach((k,i)=>{
        const x=256.5+i*104
        control(k,'dial',[x-34,44,68,94],26+i*4,(_,n)=>pct(n),n=>rotate(layer(24+i*4),270*n-135,x,72.5))
      })
      redraw.push(()=>{
        for(let i=37;i<=55;i++)layer(i).querySelector('rect').style.fill=i-37<Math.round(p.drive/36*19)?'#b64e32':'#988166'
      })
      break
    case 'vector-ld1': {
      ;['gain','ceiling','release'].forEach((k,i)=>{
        const output=22+16*i
        const val=[v=>(p.ceiling-v).toFixed(1),v=>v.toFixed(1),v=>String(Math.round(v*1000)).padStart(3,'0')][i]
        control(k,'x',[550,64+i*51,163,28],output,val,n=>{
          const width=n*163
          layer(output+12).querySelector('rect').setAttribute('width',width)
          translate(layer(output+13),width-[103.5,135.5,62.5][i],0)
        },'start')
      })
      text(3,'LD-1  /  PEAK LIMITER','start')
      const trace=limiterTrace(layer(13))
      panel.meter=(_,stats)=>{
        trace(stats)
        text(11,'GR '+db(-Math.max(0,stats?.reduction||0)),'end')
        text(18,levelLabel(stats?.peak),'end')
      }
      break
    }
    case 'prisma-room':
      ;['preDelay','decay','damping','mix'].forEach((k,i)=>{
        const x=366.5+100*i, y=101.5
        const dot=[...layer(20+i).querySelectorAll('ellipse')].at(-1)
        const angle=Math.atan2(dot.cx.baseVal.value-x,y-dot.cy.baseVal.value)*180/Math.PI
        control(k,'dial',[x-34,72,68,98],12+2*i,[ms,ms,(_,n)=>pct(n),pct][i],n=>rotate(dot,n*270-135-angle,x,y))
      })
      break
    case 'dither-bx8':
      ;['bits','rate','mix'].forEach((k,i)=>{
        const g=layer(16+i*3), handle=g.lastElementChild
        const cap=handle.previousElementSibling
        const start=cap.getBBox().x+7
        const bars=g.querySelectorAll('rect[width="10"]')
        control(k,'x',[297,62+41*i,262,24],15+3*i,[v=>v+' BIT',v=>hz(v).toUpperCase(),pct][i],n=>{
          const x=304+n*248
          translate(handle,x-start,0);translate(cap,x-start,0)
          bars.forEach((b,j)=>b.style.fill=j<Math.round(n*bars.length)?'#dddcc8':'#383832')
        },'end')
      })
      redraw.push(()=>text(13,p.bits+'-BIT','end'))
      choice('dither',0,[592,69,67,22],'Dither off')
      choice('dither',1,[664,69,67,22],'Dither on')
      if(p.dither){swapInk(layer(25),layer(27));swapInk(layer(26),layer(28))}
      panel.meter=(_,stats)=>{
        text(31,levelLabel(stats?.peak),'end')
        barsMeter(layer(30),stats?.peak||0,16)
      }
      break
    case 'chroma-eq5':
      for(let i=0;i<5;i++){
        control('freq'+(i+1),'dial',[14+144*i,173,136,35],12+4*i,hz,()=>{},'start')
        control('gain'+(i+1),'dial',[0,0,20,20],null,db,()=>{})
      }
      break
    case 'vector-cp2':
      slider('threshold',11,366,84,160,db)
      slider('ratio',14,550,84,160,v=>+v.toFixed(1)+':1')
      slider('attack',17,366,145,160,ms)
      slider('release',20,550,145,160,ms)
      panel.meter=(_,stats)=>barsMeter(layer(22),(stats?.reduction||0)/18,20)
      break
    case 'atlas-f2':
      ;[0,2,1,3].forEach((v,i)=>choice('type',v,[452+69*i,53,64,28],['LP','BP','HP','Notch'][i]))
      if(p.type){
        const index=[0,2,1,3][p.type]*2
        swapInk(layer(9),layer(9+index));swapInk(layer(10),layer(10+index))
      }
      slider('cutoff',19,457,121,260,hz)
      slider('resonance',22,457,172,260,(_,n)=>pct(n))
      break
    case 'prisma-ch3':
      rotary('rate',9,11,467.5,101.5,hz)
      rotary('depth',12,14,565.5,101.5,(_,n)=>pct(n))
      rotary('mix',15,17,663.5,101.5,pct)
      break
    case 'pulse-sc1': {
      const select=add('select','Sidechain source',[451,51,279,30])
      select.dataset.source=''
      for(const t of project.tracks) {
        if(t.fx.includes(u))continue
        select.add(new Option(t.name,t.id,false,t.id===u.source))
      }
      text(11,select.selectedOptions[0].text.slice(0,13).toUpperCase()+'  ▾','end')
      slider('amount',14,457,119,120,(_,n)=>pct(n))
      slider('attack',17,601,119,120,ms)
      slider('hold',20,457,177,120,ms)
      slider('release',23,601,177,120,ms)
      break
    }
  }
  redraw.push(()=>paintPlot(panel,u,layer,project.bpm))
  panel.refresh()
  panel.meter?.(0)
}

function swapInk(a,b) {
  const ink=g=>g.querySelector('text')||g.querySelector('rect')
  const x=ink(a),y=ink(b)
  const fill=x.style.fill
  x.style.fill=y.style.fill
  y.style.fill=fill
}

function levelLabel(n) {
  return n>0.00001?(20*Math.log10(n)).toFixed(1)+' dB':'−∞ dB'
}
function barsMeter(g,n,count) {
  const rects=[...g.querySelectorAll('rect')].filter(r=>r.width.baseVal.value<15)
  rects.forEach((bar,i)=>{
    bar.style.fill=count===20?'#dfb56e':'#dddcc8'
    bar.style.opacity=i%count<Math.round(count*clamp(n))?1:.22
  })
}
export function refreshPanel(module) {
  module.querySelector('.panel').refresh?.()
}
export function meterRack(main,data) {
  for(const panel of main.querySelectorAll('.panel')) {
    const id=panel.dataset.unit
    panel.meter?.(data.levels[id]||0,data.effects?.[id]??(panel.dataset.type==='chroma-v2'&&!data.effects?{clear:true}:undefined))
  }
}
