import { D, P } from '../core.js'
import { atlasDivisionBeats, atlasDivisionLabels } from './atlas-parameters.js'
import { algorithmPatch, routeKeys, routeModes } from './nexus-graph.js'

const choice=(value,labels)=>D(value,0,labels.length-1,labels)
const fixed=spec=>Object.freeze({...spec,automatable:false})
export const nexusLegacy={
  ...Object.fromEntries(Array.from({length:4},(_,i)=>[
    ['ratio'+(i+1),P(i+1,.25,16,'ratio')],
    ['index'+(i+1),P([1,1.5,.5,0][i],0,i===0?1:8,i===0?'':'rad')],
    ['decay'+(i+1),P(.6,.02,4,'s')]
  ]).flat()),
  algorithm:choice(0,['chain','parallel modulators','two stacks']),feedback:P(0,0,.85),
  attack:P(.01,0,5,'s'),decay:P(.3,.005,10,'s'),sustain:P(.75,0,1),release:P(.25,.005,10,'s')
}
export const nexusOperatorKeys=Array.from({length:4},(_,i)=>{
  const n=i+1
  const keys=['Mode','Hz','Fine','Phase','Reset','Shape','Level','Output','Pan','Attack','Hold','Decay','Sustain','Release','Curve','Loop']
  return Object.fromEntries([...keys.map(key=>[key,'op'+n+key]),['Ratio','ratio'+n]])
})
export const nexusLfoKeys=[1,2].map(n=>['Shape','Rate','Sync','Division','Phase','Smooth','Retrigger','Polarity','Scope'].map(key=>'lfo'+n+key))
export const nexusBeats=[...atlasDivisionBeats,1/3,2/3,.75]
export const nexusDivisions=[...atlasDivisionLabels,'1/8T','1/4T','1/8D']
export const nexusRouteKeys=Array.from({length:8},(_,i)=>['Source','Target','Amount','Enabled'].map(key=>'route'+(i+1)+key))

const targets=[
  'Cutoff','Drive','Feedback','Pan',
  ...[1,2,3,4].flatMap(n=>['OP '+n+' ratio','OP '+n+' fine','OP '+n+' level','OP '+n+' out','OP '+n+' pan']),
  ...routeKeys.map(e=>'Index '+(e.src+1)+' → '+(e.dst+1))
]
const base={
  ...nexusLegacy,
  schemaVersion:fixed(D(2,1,2,['Legacy','V2'])),
  voiceMode:fixed(choice(0,['Poly','Mono','Legato'])),voiceCount:fixed(D(16,1,16,Array.from({length:16},(_,i)=>String(i+1)))),
  glide:P(.055,0,1,'s'),velocityDepth:P(.65,0,1),velocityIndex:P(.15,0,1),keyScale:P(0,-1,1),modWheel:P(0,0,1),
  ...Object.fromEntries(nexusOperatorKeys.flatMap((k,i)=>[
    [k.Mode,choice(0,['Ratio','Fixed'])],[k.Hz,P(220,.1,8000,'Hz')],[k.Fine,P(0,-100,100,'cents')],
    [k.Phase,P(0,0,360,'°')],[k.Reset,fixed(choice(1,['Free','Reset']))],[k.Shape,choice(0,['Sin','Tri','Saw'])],
    [k.Level,P(i===0?1:.86,0,1)],[k.Output,P(i===0?1:0,0,1)],[k.Pan,P(0,-1,1)],
    [k.Attack,P(.004,0,5,'s')],[k.Hold,P(.012,0,2,'s')],[k.Decay,P(i===0?.85:.32,.005,10,'s')],
    [k.Sustain,P(i===0?.72:.28,0,1)],[k.Release,P(.44,.005,10,'s')],
    [k.Curve,choice(1,['Linear','Exponential'])],[k.Loop,choice(0,['Off','On'])]
  ])),
  ...Object.fromEntries(routeKeys.flatMap(e=>[
    [e.mode,fixed(choice(0,routeModes))],[e.amount,P(0,-8,8,'')],[e.delay,fixed(choice(0,['Instant','1 sample']))],
    [e.hz,choice(0,['Ratio','Hz'])],[e.frequency,P(0,-8000,8000,'Hz')]
  ])),
  ...Object.fromEntries(nexusLfoKeys.flatMap(([shape,rate,sync,division,phase,smooth,retrigger,polarity,scope],i)=>[
    [shape,choice(0,['Sin','Tri','Saw','Square','S&H'])],[rate,P(.3/(i+1),.01,30,'Hz')],[sync,choice(0,['Free','Sync'])],
    [division,choice(6,nexusDivisions)],[phase,P(0,0,360,'°')],[smooth,P(.1,0,1)],
    [retrigger,choice(0,['Free','Retrigger'])],[polarity,choice(0,['Bipolar','Unipolar'])],[scope,choice(0,['Global','Per note'])]
  ])),
  ...Object.fromEntries(nexusRouteKeys.flatMap(([source,target,amount,enabled])=>[
    [source,choice(0,['Off','LFO 1','LFO 2','Amp env','Velocity','Mod wheel','Note','Random'])],
    [target,choice(0,targets)],[amount,P(0,-1,1)],[enabled,choice(1,['Off','On'])]
  ])),
  bright:P(0,0,1),metal:P(0,0,1),motion:P(.42,0,1),returnGain:P(.6,0,1),
  filterMode:fixed(choice(0,['LP','BP','HP','Notch'])),cutoffHz:P(4000,20,16000,'Hz'),resonanceQ:P(.8,.5,12,'Q'),
  filterEnvOct:P(0,-4,6,'oct'),drive:P(0,0,18,'dB'),wet:P(0,0,1)
}
export const nexusParameters={...base}
for(const [key,value] of Object.entries(algorithmPatch(0)))nexusParameters[key]={...base[key],default:value}
export function migrateNexus(params) {
  if(Object.hasOwn(params,'schemaVersion'))return params
  const defaults=Object.fromEntries(Object.entries(nexusParameters).map(([k,s])=>[k,s.default]))
  const algorithm=algorithmPatch(params.algorithm??0)
  for(const edge of routeKeys) {
    if(algorithm[edge.mode])algorithm[edge.amount]=params['index'+(edge.src+1)]??algorithm[edge.amount]
  }
  algorithm.op1Output=params.index1??1
  if(params.algorithm===2)algorithm.op3Output=params.index3===undefined?.5:Math.min(1,params.index3)
  if(params.feedback>0)Object.assign(algorithm,{edge44Mode:1,edge44Amount:params.feedback,edge44Delay:1,returnGain:1})
  return {...defaults,...algorithm,...params,schemaVersion:1,voiceCount:8}
}

export const nexusPresets=Object.freeze({
  'Ion Chamber':{algorithm:3,patch:{op2Shape:1,op2Phase:90,op4Decay:.18,cutoffHz:2100,drive:3.2,wet:.64,bright:.34,metal:.38}},
  'Twin Bells':{algorithm:2,patch:{op2Decay:.18,op4Decay:.24,op1Release:1.6,op3Release:1.16,release:1.7,fine3:4}},
  'Mirror Teeth':{algorithm:6,patch:{op1Reset:0,op3Reset:0,op4Shape:1,op4Hold:.034,op4Decay:.16,drive:3,wet:.46}},
  'Inharmonic Glass':{algorithm:7,patch:{op2Mode:1,op2Hz:182,op2Decay:.12,op3Decay:.39,op4Attack:.041,release:1.22}},
  'Fractal Return':{algorithm:8,patch:{returnGain:.76,op2Sustain:.48,op4Decay:.44,metal:.3,cutoffHz:4000,wet:.2}},
  'Pulse Cascade':{algorithm:11,patch:{lfo1Sync:1,lfo1Division:10,route1Source:1,route1Target:28,route1Amount:.35,
    lfo2Rate:.73,route2Source:2,route2Target:22,route2Amount:.24,op3Loop:1}}
})
