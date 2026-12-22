import {P,D,clamp,lerp,wrap} from '../core.js'
export const engineNames=['SUB','REESE','PHASE','FORMANT','ANALOG','ADDITIVE','WAVETABLE']
export const engineLabels=['SINE','DUAL SAW','FM / PM','SPECTRAL','VIRTUAL ANALOG','PARTIALS','MORPH TABLE']
export const laneNames=['AMP','PITCH IMPACT','PITCH DROP','GLIDE','FM INDEX','WT POS','FILTER','FORMANT','SUB AMP','LOW AMP','MID AMP','HIGH AMP','DRIVE','WIDTH','MUTATE','CUSTOM']
export const targets=['AMP','PITCH','GLIDE','FM INDEX','WT POS','FILTER','FORMANT','SUB AMP','LOW AMP','MID AMP','HIGH AMP','DRIVE','WIDTH','MUTATE','COLOR A','COLOR B','COLOR C','COLOR D']
export const rates=[1/16,1/8,1/4,1/2,1,2,4,8,16,32] // duration in beats
export const rateLabels=['1/64','1/32','1/16','1/8','1/4','1/2','1 BAR','2 BARS','4 BARS','8 BARS']
export const pointCount=16
const curves=[
 t=>t<.065?t/.065:1-.65*t,t=>Math.exp(-12*t),t=>(1-t)**2,t=>t*t*(3-2*t),
 t=>.5+.43*Math.sin(t*Math.PI*4),t=>.2+.65*t,t=>Math.exp(-2.2*t),t=>.5+.32*Math.sin(t*Math.PI*2),
 t=>t<.08?t/.08:1-.2*t,t=>.85-.4*t,t=>.3+.5*Math.sin(Math.PI*t),t=>Math.exp(-4*t),
 t=>.5+.35*Math.sin(6*Math.PI*t),t=>Math.floor(t*4)/4,t=>.5+.32*Math.sin(2*Math.PI*t),t=>.5+.3*Math.sin(8*Math.PI*t)]
export const schema={
 power:D(1,0,1,['Off','Active']),mpe:D(1,0,1,['Off','On']),legato:D(1,0,1,['Retrigger','Legato']),
 glide:P(.75,0,2,'s'),attack:P(.008,.002,.2,'s'),release:P(.18,.01,2,'s'),
 crossover1:P(90,40,180,'Hz'),crossover2:P(350,200,1000,'Hz'),crossover3:P(2500,1200,8000,'Hz'),
 pressure:P(.62,0,1),mutate:P(.35,0,1),density:P(.48,0,1),motion:P(.7,0,1),
 seed:D(17,1,65535),subProtect:D(1,0,1,['Off','On'])
}
for(let i=0;i<4;i++){
 const k='slot'+i,b='band'+i
 Object.assign(schema,{[k+'Type']:D(i,0,engineNames.length-1,engineNames),[k+'On']:D(1,0,1,['Off','On']),
  [k+'Oct']:D([-1,0,1,0][i],-2,2),[k+'Color']:P([.18,.64,.71,.45][i],0,1),[k+'Level']:P([.78,.62,.39,.25][i],0,1),
  [k+'Fine']:P(0,-50,50,'ct'),[k+'Pan']:P(0,-1,1),[k+'Route']:D(0,0,2,['Mix','FM next','Ring previous']),
  [b+'Gain']:P([.9,.76,.61,.46][i],0,1.5),[b+'Drive']:P([.12,.34,.48,.09][i],0,1),
  [b+'Width']:P([0,.1,.72,.8][i],0,1),[b+'On']:D(1,0,1,['Off','On'])})
}
for(let i=0;i<16;i++){
 const k='lane'+i
 Object.assign(schema,{[k+'On']:D(i<12?1:0,0,1,['Off','On']),[k+'Target']:D([0,1,1,2,3,4,5,6,7,8,9,10,11,12,13,14][i],0,targets.length-1,targets),
 [k+'Depth']:P([.27,.12,.08,.15,.64,.26,.38,.42,.18,.2,.3,.25,.3,.4,.3,.3][i],-1,1),
 [k+'Rate']:D(i===4?5:4,0,rates.length-1,rateLabels),[k+'Phase']:P(0,0,360,'°'),
 [k+'Loop']:D([4,7,10,12,13,14,15].includes(i)?1:0,0,1,['One-shot','Loop'])})
 for(let j=0;j<pointCount;j++)schema[k+'Pt'+j]=P(clamp(curves[i](j/(pointCount-1)),0,1),0,1)
}
export const defaults=Object.freeze({...Object.fromEntries(Object.entries(schema).map(([k,v])=>[k,v.default])),level:-6})
export const presets={
 'VOID / Pressure Drop':{},
 'PURE / Sub Foundation':{slot1On:0,slot2On:0,slot3On:0,slot0Oct:0,slot0Color:0,band0Drive:0,pressure:0,motion:0,level:-6},
 'DARK / Reese':{slot0Oct:0,slot1Color:.38,slot1Level:.85,slot2Level:.12,slot3Level:.1,band1Drive:.48,band2Drive:.58,lane4Rate:7,level:-8},
 'NEURO / Vowel Crusher':{slot0Oct:0,slot1Level:.35,slot2Color:.86,slot2Level:.75,slot3Level:.7,lane4Rate:3,lane7Rate:5,lane7Depth:.85,pressure:.8},
 'RIDDIM / Metal':{slot0Oct:0,slot1Type:2,slot1Route:1,slot2Type:5,slot2Color:.8,slot3Type:2,slot3Route:2,lane4Rate:2,lane0Loop:1,band2Drive:.84},
 'TRENCH / Eight Bar Evolution':{slot0Oct:0,lane4Rate:7,lane5Rate:9,lane5Loop:1,lane7Rate:9,lane10Rate:9,lane12On:1,lane12Rate:8,lane13On:1,lane13Rate:9,motion:1}
}
export const laneKeys=Array.from({length:16},(_,i)=>({on:'lane'+i+'On',target:'lane'+i+'Target',depth:'lane'+i+'Depth',rate:'lane'+i+'Rate',phase:'lane'+i+'Phase',loop:'lane'+i+'Loop',points:Array.from({length:pointCount},(_,j)=>'lane'+i+'Pt'+j)}))
export const slotKeys=Array.from({length:4},(_,i)=>Object.fromEntries(['Type','On','Oct','Color','Level','Fine','Pan','Route'].map(k=>[k,'slot'+i+k])))
export const bandKeys=Array.from({length:4},(_,i)=>Object.fromEntries(['Gain','Drive','Width','On'].map(k=>[k,'band'+i+k])))
export function laneAt(p,k,phase){const q=(p[k.loop]?wrap(phase):clamp(phase,0,1))*(pointCount-1),i=Math.min(pointCount-2,Math.floor(q));return lerp(p[k.points[i]],p[k.points[i+1]],q-i)}
