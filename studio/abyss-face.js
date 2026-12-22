import layout from './abyss-layout.js'
import {defaults,presets,schema,slotKeys,bandKeys,laneKeys,laneNames,engineNames,engineLabels,targets,rateLabels,laneAt} from '../dsp/src/instruments/abyss-parameters.js'
import {engineWave} from '../dsp/src/instruments/abyss-b16.js'
import {clamp,RNG} from '../dsp/src/core.js'
import {createModule} from '../dsp/src/index.js'
import {render} from '../dsp/src/offline.js'
const NS='http://www.w3.org/2000/svg', red='#ff3b48',cyan='#52d8f3',grey='#8497a3',white='#e1ebef'
const colors=[cyan,red,'#ff7a66',red], views=new Map()
const pct=v=>Math.round(v*100)+'%', signed=v=>v<0?'−'+Math.abs(v):v>0?'+'+v:'0'
const svgEl=(tag,attrs)=>{const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e}
const shapes=name=>layout.filter(s=>s.n===name)
const first=name=>shapes(name)[0]
const locate=(el,s)=>Object.assign(el.style,{left:s.x+'px',top:s.y+'px',width:s.w+'px',height:s.h+'px'})
const allTabs=['CORE','MOTION','ROUTING','GENOME','RESAMPLE']
export function mountAbyss(panel,u,artwork,actions){
 const p=u.params,state=views.get(u.id)||{lane:4,tab:'CORE',preset:'VOID / Pressure Drop',seed:17,compare:null}
 views.set(u.id,state)
 panel.classList.add('abyss-panel');panel.style.height='1110px'
 // Unique namespaces for multiple instruments. Keep original vector chassis and labels,
 // replacing each variable shape with live values, graphs and native controls.
 const prefix='abyss-'+u.id+'-';const ids=new Map()
 artwork=artwork.replace(/\bid="([^"]+)"/g,(_,id)=>{ids.set(id,prefix+id);return 'id="'+prefix+id+'"'})
 artwork=artwork.replace(/url\(#([^)]*)\)|(?:href|xlink:href)="#([^"]+)"/g,(match,a,b)=>a?'url(#'+(ids.get(a)||a)+')':match.replace('#'+b,'#'+(ids.get(b)||b)))
 panel.innerHTML=artwork
 const svg=panel.firstElementChild
 svg.setAttribute('aria-hidden','true')
 const layer=s=>svg.querySelector('[id="'+prefix+'shape-'+s.id+'"]')
 const text=(s,value,color)=>{let el=layer(s)?.querySelector('text');if(el){if(el.textContent!==String(value)){el.textContent=value;el.removeAttribute('textLength');el.removeAttribute('lengthAdjust')}if(color)el.style.fill=color}}
 const fill=(s,color)=>{const el=layer(s)?.querySelector('.fills rect');if(el)el.style.fill=color}
 const hide=s=>{layer(s).style.display='none'}
 const write=(key,value)=>{p[key]=value;refresh();actions.preview()}
 const commit=()=>actions.commit()
 const place=(el,s)=>{el.classList.add('abyss-hit');locate(el,s);panel.append(el);return el}
 const button=(s,label,fn)=>{const b=place(document.createElement('button'),s);b.type='button';b.setAttribute('aria-label',label);b.title=label;b.onclick=e=>{e.stopPropagation();fn()};return b}
 const select=(s,label,values,read,fn)=>{const el=place(document.createElement('select'),s);el.title=label;el.setAttribute('aria-label',label);values.forEach((v,i)=>el.add(new Option(v,i)));el.value=read();el.onchange=e=>{e.stopPropagation();fn(+el.value)};return el}
 const clearables=[]
 function dial(s,keyFn,label,visual,format){const el=place(document.createElement('input'),s);el.type='range';el.setAttribute('aria-label',label);el.title=label;el.step='any';
  el.oninput=e=>{e.stopPropagation();write(keyFn(),+el.value)}
  el.onchange=e=>{e.stopPropagation();commit()}
  el.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();el.focus({preventScroll:true});el.setPointerCapture(e.pointerId);const initial=+el.value,k=keyFn(),spec=schema[k]||{min:-60,max:6};el.onpointermove=ev=>{let v=clamp(initial+(e.clientY-ev.clientY+ev.clientX-e.clientX)*(spec.max-spec.min)/(ev.shiftKey?1500:150),spec.min,spec.max);if(spec.step)v=Math.round(v);el.value=v;write(k,v)};el.onlostpointercapture=()=>{el.onpointermove=null;commit()}}
  el.ondblclick=e=>{e.stopPropagation();write(keyFn(),defaults[keyFn()]);commit()}
  const g=layer(s);if(visual){hide(s);const k=svgEl('g',{});svg.append(k);const x=s.x+s.w/2,y=s.y+s.h/2,r=14;
   k.append(svgEl('circle',{cx:x,cy:y,r:13,fill:'#15232d',stroke:'#32414c'}))
   const arc=svgEl('path',{fill:'none',stroke:'#34444e','stroke-width':3,'stroke-linecap':'round'}),active=svgEl('path',{fill:'none','stroke-width':3,'stroke-linecap':'round'}),needle=svgEl('line',{stroke:white,'stroke-width':1.4,'stroke-linecap':'round'});k.append(arc,active,needle)
   const xy=a=>[x+r*Math.cos(a),y+r*Math.sin(a)],d=v=>{let [a,b]=xy(Math.PI*.75),[c,d]=xy(Math.PI*(.75+1.5*v));return 'M'+a+' '+b+' A14 14 0 '+(v>2/3?1:0)+' 1 '+c+' '+d};arc.setAttribute('d',d(1))
   clearables.push(()=>{const key=keyFn(),sp=schema[key]||{min:-60,max:6},v=p[key],n=clamp((v-sp.min)/(sp.max-sp.min),0,1),a=Math.PI*(.75+1.5*n);active.setAttribute('d',d(Math.max(.001,n)));active.setAttribute('stroke',typeof visual==='function'?visual():visual);needle.setAttribute('x1',x+3*Math.cos(a));needle.setAttribute('y1',y+3*Math.sin(a));needle.setAttribute('x2',x+11*Math.cos(a));needle.setAttribute('y2',y+11*Math.sin(a))})
  }
  clearables.push(()=>{let k=keyFn(),sp=schema[k]||{min:-60,max:6};el.min=sp.min;el.max=sp.max;el.step=sp.step||'any';el.value=p[k];el.setAttribute('aria-valuetext',format?format(p[k]):String(p[k]))})
 }
 function graph(s,values,color){hide(s);const g=svgEl('g',{});svg.append(g);g.append(svgEl('rect',{x:s.x,y:s.y,width:s.w,height:s.h,fill:'#0b141d'}))
  for(let i=0;i<5;i++)g.append(svgEl('line',{x1:s.x+s.w*i/4,x2:s.x+s.w*i/4,y1:s.y,y2:s.y+s.h,stroke:'#20303a','stroke-width':.55}))
  for(let i=1;i<4;i++)g.append(svgEl('line',{x1:s.x,x2:s.x+s.w,y1:s.y+s.h*i/4,y2:s.y+s.h*i/4,stroke:'#20303a','stroke-width':.55}))
  const area=svgEl('path',{'fill-opacity':.10}),line=svgEl('polyline',{fill:'none','stroke-width':1.35,'stroke-linejoin':'round'});g.append(area,line)
  clearables.push(()=>{const v=values(),c=color(),points=v.map((n,i)=>[s.x+s.w*i/(v.length-1),s.y+s.h*(1-clamp(n,0,1))]);line.setAttribute('points',points.map(q=>q.join(',')).join(' '));line.setAttribute('stroke',c);area.setAttribute('fill',c);area.setAttribute('d','M'+s.x+' '+(s.y+s.h)+' L'+points.map(q=>q.join(' ')).join(' L')+' L'+(s.x+s.w)+' '+(s.y+s.h)+' Z')})
 }
 const slotSelects=[]
 for(let i=0;i<4;i++){
  const k=slotKeys[i],a='ABCD'[i],x=16+i*194,c=colors[i],s=shapes('Engine')[i]
  slotSelects.push(select({...s,w:130},'Engine '+a,engineNames,()=>p[k.Type],v=>{write(k.Type,v);commit()}))
  button({x:x+143,y:144,w:35,h:26},'Enable engine '+a,()=>{write(k.On,1-p[k.On]);commit()})
  for(const [suffix,prop,fmt] of [['Octave','Oct',signed],['Color','Color',pct],['Level','Level',pct]])dial(first(suffix+' '+a),()=>k[prop],suffix+' '+a,c,fmt)
  graph(shapes('Engine waveform')[i],()=>Array.from({length:97},(_,j)=>.5+.46*engineWave(p[k.Type],j/48,.009,p[k.Color],0,j/48*(p[k.Type]===2?3:1.04))),()=>p[k.On]?c:grey)
 }
 for(let i=0;i<4;i++){
  let k=bandKeys[i],s=shapes('Level track')[i]
  dial({...s,y:s.y-6,h:16},()=>k.Gain,'Band '+i+' gain',null,pct)
  dial({...shapes('Drive')[i],w:76,h:23},()=>k.Drive,'Band '+i+' drive',null,pct)
  if(i)dial({...shapes('Width')[i],w:77,h:23},()=>k.Width,'Band '+i+' width',null,pct)
  button({...shapes('Band name')[i],w:44,h:18},'Toggle band '+i,()=>{write(k.On,1-p[k.On]);commit()})
 }
 const laneCurves=laneKeys.map((k,i)=>{const s=first('Envelope curve '+laneNames[i]);graph(s,()=>Array.from({length:65},(_,j)=>laneAt(p,{...k,loop:'unused'},j/64)),()=>p[k.on]?(state.lane===i?cyan:red):grey)
  button({x:s.x-7,y:s.y-22,w:159,h:70},'Select '+laneNames[i],()=>{state.lane=i;refresh()})
  button({...shapes('Envelope on')[i],x:s.x+s.w-20,w:27,h:18},'Enable '+laneNames[i],()=>{write(k.on,1-p[k.on]);commit()})
  return s
 })
 const editor=first('Editable selected envelope')
 graph(editor,()=>Array.from({length:129},(_,j)=>laneAt(p,{...laneKeys[state.lane],loop:'unused'},j/128)),()=>cyan)
 const draw=place(document.createElement('div'),editor);draw.classList.add('abyss-draw');draw.setAttribute('aria-label','Draw modulation curve');draw.tabIndex=0;draw.title='Draw the selected curve'
 draw.onpointerdown=e=>{draw.setPointerCapture(e.pointerId);const k=laneKeys[state.lane],r=draw.getBoundingClientRect();let old=-1,oldV=0;function move(ev){let i=Math.round(clamp((ev.clientX-r.left)/r.width,0,1)*15),v=clamp(1-(ev.clientY-r.top)/r.height,0,1);if(old>=0&&i!==old){for(let j=Math.min(old,i);j<=Math.max(old,i);j++)p[k.points[j]]=oldV+(v-oldV)*(j-old)/(i-old)}else p[k.points[i]]=v;old=i;oldV=v;refresh();actions.preview()}move(e);draw.onpointermove=move;draw.onlostpointercapture=()=>{draw.onpointermove=null;commit()}}
 const selected=()=>laneKeys[state.lane]
 for(const [n,k,f] of [['Depth','depth',pct],['Rate','rate',v=>rateLabels[v]],['Phase','phase',v=>Math.round(v)+'°']])dial(first(n),()=>selected()[k],n,cyan,f)
 button(first('Draw curve'),'Draw curve',()=>draw.focus())
 button(first('Curve reset'),'Reset selected curve',()=>{for(const k of selected().points)p[k]=defaults[k];refresh();actions.preview();commit()})
 button({...first('Motion mode'),w:140,h:20},'Toggle loop',()=>{write(selected().loop,1-p[selected().loop]);commit()})
 for(const k of ['PRESSURE','MUTATE','DENSITY','MOTION'])dial(first('Macro '+k),()=>k.toLowerCase(),k,null,pct)
 const master=first('Master value');dial({...master,w:68,h:24},()=> 'level','Master gain',null,v=>v.toFixed(1)+' dB')
 button(first('Power'),'Power',()=>{write('power',1-p.power);commit()})
 button(first('MPE'),'MPE bend response',()=>{write('mpe',1-p.mpe);commit()})
 const preset=select(first('Preset'),'Preset',Object.keys(presets),()=>Object.keys(presets).indexOf(state.preset),i=>{state.preset=Object.keys(presets)[i];Object.assign(p,defaults,presets[state.preset]);refresh();actions.preview();commit()})
 button(first('Compare'),'A/B comparison',()=>{const a={...p};if(state.compare)Object.assign(p,state.compare);state.compare=a;refresh();actions.preview();commit()})
 button({...first('Voicing'),w:120,h:18},'Legato / retrigger',()=>{write('legato',1-p.legato);commit()})
 dial({...first('Voicing state'),w:120,h:18},()=> 'glide','Glide time',null,v=>Math.round(v*1000)+' ms')
 const extra=document.createElement('section');extra.className='abyss-extra';panel.append(extra)
 function range(key,label){const d=schema[key];const el=document.createElement('label');el.textContent=label+' ';const input=document.createElement(d.labels?'select':'input');if(d.labels)d.labels.forEach((n,i)=>input.add(new Option(n,i+d.min)));else{input.type='range';input.min=d.min;input.max=d.max;input.step=d.step||'any'}input.value=p[key];input.oninput=e=>{e.stopPropagation();write(key,+input.value)};input.onchange=e=>{e.stopPropagation();write(key,+input.value);commit()};el.append(input);return el}
 function showTab(tab){state.tab=tab;extra.replaceChildren();extra.hidden=tab==='CORE';panel.style.height=tab==='CORE'?'1110px':'1450px';if(tab==='CORE'){refresh();return}const h=document.createElement('h3');h.textContent=tab;extra.append(h)
  const add=(key,label)=>extra.append(range(key,label))
  if(tab==='MOTION'){let k=selected();add(k.target,'Destination');add(k.loop,'Loop mode');add(k.depth,'Depth');add(k.rate,'Duration');add(k.phase,'Phase');}
  if(tab==='ROUTING'){['crossover1','crossover2','crossover3','subProtect'].forEach(k=>add(k,k));slotKeys.forEach((k,i)=>{add(k.Fine,'Fine '+i);add(k.Pan,'Pan '+i);add(k.Route,'Route '+i)})}
  if(tab==='GENOME'){add('seed','Seed');const b=document.createElement('button');b.textContent='Mutate timbre';b.onclick=()=>{state.compare={...p};const r=new RNG(p.seed);for(const k of slotKeys)p[k.Color]=clamp(p[k.Color]+r.bipolar()*.25*p.mutate,0,1);p.seed=p.seed%65535+1;refresh();actions.preview();commit()};extra.append(b)}
  if(tab==='RESAMPLE'){const b=document.createElement('button');b.textContent='Render note C2 · 2 seconds WAV';b.onclick=()=>{const fs=48000,frames=fs*2,engine=createModule('abyss-b16',{sampleRate:fs,params:p});engine.bpm=actions.bpm();const out=render(engine,{frames,events:[{frame:0,type:'noteOn',id:1,note:36,velocity:1},{frame:fs*1.5,type:'noteOff',id:1}]});const buf=new ArrayBuffer(44+frames*4),v=new DataView(buf);for(const [pos,str] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])for(let i=0;i<4;i++)v.setUint8(pos+i,str.charCodeAt(i));v.setUint32(4,buf.byteLength-8,true);v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,2,true);v.setUint32(24,fs,true);v.setUint32(28,fs*4,true);v.setUint16(32,4,true);v.setUint16(34,16,true);v.setUint32(40,frames*4,true);for(let i=0;i<frames;i++)for(let ch=0;ch<2;ch++)v.setInt16(44+i*4+ch*2,Math.round(clamp(out[ch][i],-1,1)*32767),true);const link=document.createElement('a'),url=URL.createObjectURL(new Blob([buf],{type:'audio/wav'}));link.href=url;link.download='Abyss-C2.wav';link.click();setTimeout(()=>URL.revokeObjectURL(url),2000)};extra.append(b)}
  refresh()
 }
 allTabs.forEach(tab=>button(first('Tab '+tab),'View '+tab,()=>showTab(tab)))
 button(first('Matrix toggle'),'Edit routing',()=>showTab('ROUTING'))
 function refresh(){
  for(let i=0;i<4;i++){
   const k=slotKeys[i],a='ABCD'[i],b=bandKeys[i],color=colors[i]
   text(shapes('Engine')[i],engineNames[p[k.Type]]+'  ▾');text(shapes('Algorithm')[i],engineLabels[p[k.Type]])
   text(shapes('Enabled')[i],p[k.On]?'●':'○',p[k.On]?color:grey);slotSelects[i].value=p[k.Type]
   for(const [n,key,f] of [['Octave','Oct',signed],['Color','Color',pct],['Level','Level',pct]])text(first(n+' '+a+' value'),f(p[k[key]]))
   text(first('Node engine '+i),a+' / '+engineNames[p[k.Type]],p[k.On]?color:grey)
   const bar=layer(shapes('Level fill')[i]).querySelector('.fills rect');bar.setAttribute('width',160*clamp(p[b.Gain],0,1));bar.style.opacity=p[b.On]?1:.2
   text(shapes('Width')[i],i?'WIDTH '+pct(p[b.Width]):'MONO')
   text(shapes('Drive')[i],['SAT ','FOLD ','DRIVE ','CRUSH '][i]+pct(p[b.Drive]))
   const bounds=[20,p.crossover1,p.crossover2,p.crossover3,20000];const fmt=f=>f>=1000?(f/1000).toFixed(1).replace('.0','')+'k':Math.round(f);text(shapes('Band freq')[i],fmt(bounds[i])+'–'+fmt(bounds[i+1])+' Hz')
  }
  for(let i=0;i<16;i++){const k=laneKeys[i],on=p[k.on],sel=state.lane===i,box=first('Envelope '+laneNames[i]);fill(box,sel?'#142732':'#111b25');let l=layer(box);for(const q of l.querySelectorAll('.strokes rect'))q.style.stroke=sel?cyan:'#32414c';text(shapes('Envelope index')[i],String(i+1).padStart(2,'0'),sel?cyan:on?red:grey);text(shapes('Envelope on')[i],on?'●':'○',sel?cyan:on?red:grey);text(shapes('Envelope mode')[i],(p[k.loop]?'LOOP':'SYNC')+' · '+rateLabels[p[k.rate]])}
  const k=selected();text(first('Selected envelope'),String(state.lane+1).padStart(2,'0')+' / '+laneNames[state.lane],cyan);text(first('Motion mode'),'BIPOLAR · '+(p[k.loop]?'LOOP':'ONE-SHOT'))
  text(first('Depth value'),pct(p[k.depth]));text(first('Rate value'),rateLabels[p[k.rate]]);text(first('Phase value'),Math.round(p[k.phase])+'°')
  for(const n of ['PRESSURE','MUTATE','DENSITY','MOTION'])layer(first('Macro fill '+n)).querySelector('.fills rect').setAttribute('width',145*p[n.toLowerCase()])
  text(master,(p.level<0?'−':'')+Math.abs(p.level).toFixed(1)+' dB');text(first('Preset label'),state.preset+'  ▾')
  text(first('Power label'),p.power?'● ACTIVE':'○ OFF',p.power?red:grey);text(first('MPE label'),'MPE',p.mpe?cyan:grey)
  text(first('Voicing'),p.legato?'MONO / LEGATO':'MONO / RETRIG');text(first('Voicing state'),'GLIDE  '+Math.round(p.glide*1000)+' ms');text(first('Motion status'),'16 LANES / '+actions.bpm()+' BPM',cyan)
  for(const tab of allTabs){fill(first('Tab '+tab),state.tab===tab?'#341c25':'#101924');text(first('Tab '+tab+' label'),tab,state.tab===tab?red:grey)}
  clearables.forEach(fn=>fn())
 }
 panel.refresh=refresh;showTab(state.tab)
}
