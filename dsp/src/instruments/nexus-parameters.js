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
const modulationSources=['Off','LFO 1','LFO 2','Amp env','Velocity','Mod wheel','Note','Random']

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
    [source,choice(0,modulationSources)],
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

function modulation(slot,source,target,amount) {
  const [from,to,depth]=nexusRouteKeys[slot-1]
  return {[from]:modulationSources.indexOf(source),[to]:targets.indexOf(target),[depth]:amount}
}

export const nexusPresets=Object.freeze({
  'Ion Chamber':{category:'Metallic',algorithm:3,patch:{op2Shape:1,op2Phase:90,op4Decay:.18,cutoffHz:2100,drive:3.2,wet:.64,bright:.34,metal:.38}},
  'Twin Bells':{category:'Bells',algorithm:2,patch:{op2Decay:.18,op4Decay:.24,op1Release:1.6,op3Release:1.16,release:1.7,op3Fine:4}},
  'Mirror Teeth':{category:'Texture',algorithm:6,patch:{op1Reset:0,op3Reset:0,op4Shape:1,op4Hold:.034,op4Decay:.16,drive:3,wet:.46}},
  'Inharmonic Glass':{category:'Bells',algorithm:7,patch:{op2Mode:1,op2Hz:182,op2Decay:.12,op3Decay:.39,op4Attack:.041,release:1.22}},
  'Fractal Return':{category:'Texture',algorithm:8,patch:{returnGain:.76,op2Sustain:.48,op4Decay:.44,metal:.3,cutoffHz:4000,wet:.2}},
  'Pulse Cascade':{category:'Rhythmic',algorithm:11,patch:{lfo1Sync:1,lfo1Division:10,route1Source:1,route1Target:28,route1Amount:.35,
    lfo2Rate:.73,route2Source:2,route2Target:22,route2Amount:.24,op3Loop:1}},

  'Arc Runner':{category:'Lead',algorithm:4,patch:{
    voiceMode:2,glide:.072,level:-11,attack:.006,sustain:.84,release:.24,
    op1Shape:2,op1Sustain:.84,op2Level:.58,op3Level:.5,edge21Amount:.82,edge31Amount:.52,
    cutoffHz:2600,resonanceQ:1.6,filterEnvOct:.8,drive:2.5,wet:.72,bright:.19,lfo1Rate:5.2,
    ...modulation(1,'Mod wheel','OP 1 fine',.36)
  }},
  'Velvet Mono':{category:'Lead',algorithm:6,patch:{
    voiceMode:2,glide:.115,level:-9,attack:.035,decay:.43,sustain:.83,release:.38,
    ratio4:1.5,op1Shape:1,op3Shape:1,op1Fine:-7,op3Fine:9,op1Sustain:.84,op3Sustain:.72,
    edge41Amount:.42,edge43Amount:-.3,edge21Amount:.19,edge23Amount:.27,cutoffHz:3100,wet:.51,
    lfo1Rate:4.7,...modulation(1,'LFO 1','OP 1 fine',.11),...modulation(2,'LFO 1','OP 3 fine',.13)
  }},
  'Laser Reed':{category:'Lead',algorithm:3,patch:{
    voiceMode:1,level:-8.5,attack:.009,sustain:.69,release:.19,ratio2:2.02,ratio3:3,ratio4:5,
    op2Output:.13,op2Level:.7,op3Shape:1,op4Level:.61,edge21Amount:1.1,edge32Amount:1.4,edge44Amount:.49,
    returnGain:.57,filterMode:1,cutoffHz:1800,resonanceQ:1.9,wet:.53,bright:.47,velocityIndex:.46,
    lfo1Rate:5.8,...modulation(1,'LFO 1','OP 1 fine',.12),...modulation(2,'Mod wheel','Cutoff',.27)
  }},
  'Quartz Snap':{category:'Pluck',algorithm:0,patch:{
    voiceCount:12,level:-9,attack:.001,decay:.21,sustain:0,release:.08,ratio2:2,ratio3:5,ratio4:9,
    op1Attack:.001,op1Hold:0,op1Decay:.44,op1Sustain:.09,op2Attack:.001,op2Hold:0,op2Decay:.082,op2Sustain:0,
    op3Hold:0,op3Decay:.037,op3Sustain:0,op4Hold:0,op4Decay:.019,op4Sustain:0,
    edge21Amount:2.7,edge32Amount:2.1,edge43Amount:.76,velocityIndex:.61,cutoffHz:7200,wet:.67
  }},
  'Wire Pick':{category:'Pluck',algorithm:4,patch:{
    voiceCount:10,level:-10,attack:.002,decay:.34,sustain:0,release:.13,ratio2:2.5,ratio3:4.03,
    op1Hold:0,op1Decay:.5,op1Sustain:.15,op2Shape:1,op2Hold:0,op2Decay:.131,op2Sustain:0,
    op3Decay:.059,op3Sustain:.02,op4Decay:.045,op4Sustain:0,edge21Amount:1.77,edge31Amount:.85,
    cutoffHz:4100,resonanceQ:1.55,filterEnvOct:1.2,drive:1.4,wet:.74,velocityIndex:.53
  }},
  'Soft Pizz':{category:'Pluck',algorithm:2,patch:{
    voiceCount:12,level:-8.5,attack:.012,decay:.57,sustain:.016,release:.19,
    ratio2:1,ratio3:2,ratio4:3,op1Pan:-.31,op3Pan:.46,op3Output:.36,op3Fine:6,
    op1Hold:.008,op1Decay:.61,op1Sustain:.12,op3Hold:0,op3Decay:.29,op3Sustain:.06,
    op2Decay:.18,op2Sustain:.06,op4Hold:0,op4Decay:.078,op4Sustain:0,edge21Amount:1.4,edge43Amount:.72,
    cutoffHz:2850,wet:.58,velocityIndex:.43
  }},
  'Polar Drift':{category:'Pad',algorithm:5,patch:{
    voiceCount:10,level:-12,attack:1.25,decay:1.9,sustain:.77,release:2.4,
    ratio1:1,ratio2:1,ratio3:2,ratio4:3,op1Phase:12,op2Phase:79,op1Fine:-9,op2Fine:10,
    op1Reset:0,op2Reset:0,op1Pan:-.58,op2Pan:.58,op2Output:.79,op3Output:.3,op4Output:.08,op4Pan:.3,
    op1Attack:.72,op2Attack:1.1,op3Attack:1.8,op4Attack:2.15,op1Sustain:.85,op2Sustain:.78,op3Sustain:.61,
    op1Release:1.8,op2Release:2.25,op3Release:2.7,op4Release:2.6,
    cutoffHz:2400,filterEnvOct:.45,wet:.79,lfo1Rate:.16,lfo2Rate:.23,
    ...modulation(1,'LFO 1','Cutoff',.17),...modulation(2,'LFO 2','OP 2 pan',.31)
  }},
  'Cloud Choir':{category:'Pad',algorithm:6,patch:{
    voiceCount:10,level:-9,attack:.69,decay:1.4,sustain:.78,release:2.15,
    ratio2:2,ratio4:3,op1Shape:1,op3Shape:1,op1Fine:-12,op3Fine:9,op1Phase:32,op3Phase:112,
    op1Attack:.36,op3Attack:.76,op1Sustain:.92,op3Sustain:.88,op1Release:1.55,op3Release:2.2,
    op2Attack:.86,op4Attack:1.45,op4Sustain:.5,edge41Amount:.57,edge43Amount:-.71,edge21Amount:.8,edge23Amount:1.5,
    filterMode:1,cutoffHz:1620,resonanceQ:1.15,wet:.46,lfo1Rate:.19,lfo2Rate:.28,
    ...modulation(1,'LFO 1','Cutoff',.13),...modulation(2,'LFO 2','Index 4 → 3',.25)
  }},
  'Night Bloom':{category:'Pad',algorithm:8,patch:{
    voiceCount:8,level:-12,attack:1.55,decay:2.8,sustain:.65,release:3.3,ratio2:1.501,ratio3:1.999,ratio4:3.01,
    op1Pan:-.34,op3Pan:.59,op3Output:.48,op1Attack:1.23,op1Sustain:.79,op1Release:2.3,
    op3Attack:2.25,op3Sustain:.72,op3Release:3.15,op2Attack:1.7,op4Attack:2.8,
    edge43Amount:1.1,edge32Amount:.94,edge21Amount:1.56,edge24Amount:.27,returnGain:.54,cutoffHz:3150,wet:.61,
    lfo1Rate:.081,lfo2Rate:.14,...modulation(1,'LFO 1','Index 2 → 1',.33),...modulation(2,'LFO 2','Cutoff',.2)
  }},
  'Sub Pressure':{category:'Bass',algorithm:5,patch:{
    voiceMode:2,glide:.043,level:-8,attack:.006,decay:.27,sustain:.83,release:.12,
    ratio1:.5,ratio2:1,ratio3:2,ratio4:3,op2Output:.31,op3Output:.085,op4Output:0,
    op1Sustain:.89,op2Sustain:.61,op3Decay:.21,op3Sustain:.22,cutoffHz:430,filterEnvOct:.6,
    resonanceQ:.87,wet:.82,velocityDepth:.28
  }},
  'Neuro Coil':{category:'Bass',algorithm:8,patch:{
    voiceMode:1,level:-10,attack:.008,decay:.25,sustain:.72,release:.15,
    ratio1:.5,ratio2:1,ratio3:1,ratio4:3.03,op3Shape:2,op3Output:.46,op3Pan:.12,
    op1Sustain:.81,op3Sustain:.71,op2Sustain:.63,op4Sustain:.41,edge43Amount:1.7,edge32Amount:2.3,
    edge21Amount:1.25,edge24Amount:.67,returnGain:.83,cutoffHz:1000,filterEnvOct:1.1,drive:5.3,wet:.65,
    lfo1Sync:1,lfo1Division:6,lfo1Smooth:.22,
    ...modulation(1,'LFO 1','Cutoff',.39),...modulation(2,'Mod wheel','Index 4 → 3',.52)
  }},
  'Acid Current':{category:'Bass',algorithm:4,patch:{
    voiceMode:2,glide:.051,level:-11,attack:.004,decay:.26,sustain:.61,release:.13,
    ratio2:1,ratio3:2,ratio4:4,op1Shape:2,op1Sustain:.78,op2Decay:.18,op2Sustain:.18,
    op3Level:.47,op3Sustain:.22,edge21Amount:.72,edge31Amount:.85,edge43Amount:1.23,
    cutoffHz:480,resonanceQ:3.4,filterEnvOct:1.8,drive:4,wet:.88,velocityIndex:.33,
    ...modulation(1,'Velocity','Cutoff',.22)
  }},
  'Velour EP':{category:'Keys',algorithm:2,patch:{
    voiceCount:12,level:-11,attack:.009,decay:1.1,sustain:.31,release:.48,
    ratio2:1,ratio3:2,ratio4:3,op1Sustain:.56,op1Decay:1.35,op1Release:.66,
    op3Fine:5,op3Output:.44,op3Sustain:.19,op3Decay:.84,op3Release:.63,
    op2Hold:0,op2Decay:.32,op2Sustain:.14,op4Decay:.19,op4Sustain:0,
    edge21Amount:1.85,edge43Amount:.73,velocityDepth:.93,velocityIndex:.73,cutoffHz:4650,wet:.62,
    lfo1Rate:4.4,...modulation(1,'LFO 1','Pan',.28)
  }},
  'Rubber Clav':{category:'Keys',algorithm:1,patch:{
    voiceCount:12,level:-10,attack:.002,decay:.52,sustain:.18,release:.11,ratio2:1,ratio3:3,ratio4:5,
    op1Shape:1,op1Hold:0,op1Decay:.46,op1Sustain:.41,op2Shape:2,op2Decay:.19,op2Sustain:.16,
    op3Decay:.069,op3Sustain:.06,op4Decay:.034,op4Sustain:0,edge21Amount:1.77,edge31Amount:.94,edge41Amount:.38,
    cutoffHz:2600,resonanceQ:1.65,filterEnvOct:1.55,wet:.7,velocityIndex:.66
  }},
  'After Hours Organ':{category:'Keys',algorithm:5,patch:{
    voiceCount:12,level:-12,attack:.019,decay:.18,sustain:.97,release:.22,
    ratio1:1,ratio2:2,ratio3:3,ratio4:4,op2Output:.55,op3Output:.28,op4Output:.15,
    op1Sustain:1,op2Sustain:.94,op3Sustain:.91,op4Sustain:.8,op1Pan:-.16,op2Pan:.15,op3Pan:-.37,op4Pan:.36,
    op1Hold:.01,op3Hold:.01,cutoffHz:5500,drive:1.25,wet:.57,velocityDepth:.23,
    lfo1Rate:5.9,lfo2Rate:.82,...modulation(1,'LFO 1','OP 1 fine',.09),...modulation(2,'LFO 2','Pan',.32)
  }},
  'Little Celesta':{category:'Bells',algorithm:2,patch:{
    voiceCount:12,level:-10,attack:.003,decay:1.13,sustain:0,release:.72,
    ratio2:3.02,ratio3:2,ratio4:4.01,op1Decay:1.45,op1Sustain:.06,op1Release:1,
    op3Output:.37,op3Decay:.83,op3Sustain:.03,op3Release:.87,
    op2Hold:0,op2Decay:.19,op2Sustain:0,op4Hold:0,op4Decay:.114,op4Sustain:0,
    edge21Amount:1.16,edge43Amount:.44,cutoffHz:6350,wet:.76,velocityDepth:.83,velocityIndex:.38
  }},
  'Tower Chime':{category:'Bells',algorithm:7,patch:{
    voiceCount:10,level:-11,attack:.008,decay:3.45,sustain:0,release:2.35,
    ratio2:1.414,ratio3:2.758,ratio4:5.41,op1Decay:3.65,op1Sustain:.055,op1Release:2.6,
    op2Output:.47,op2Decay:2.05,op2Sustain:.12,op2Release:1.8,op3Decay:.77,op3Sustain:.05,
    op4Decay:.32,op4Sustain:0,edge43Amount:1.1,edge31Amount:2.03,edge21Amount:.42,
    cutoffHz:7400,filterEnvOct:.4,wet:.49,metal:.38
  }},
  'Ice Mallet':{category:'Bells',algorithm:10,patch:{
    voiceCount:12,level:-11,attack:.001,decay:.78,sustain:0,release:.43,ratio1:1,op3Hz:931,op4Hz:247,
    op1Hold:0,op1Decay:1,op1Sustain:.025,op1Release:.55,op2Output:.34,op2Decay:.39,op2Sustain:.04,
    op3Hold:0,op3Decay:.062,op3Sustain:0,op4Hold:0,op4Decay:.119,op4Sustain:0,
    edge41Frequency:290,edge32Amount:1.74,edge21Amount:1.12,cutoffHz:8900,wet:.51,metal:.28,velocityIndex:.7
  }},
  'Step Lantern':{category:'Rhythmic',algorithm:11,patch:{
    voiceCount:8,level:-11,attack:.015,decay:.31,sustain:.78,release:.21,
    op1Sustain:.85,op4Output:.32,op4Sustain:.74,op4Pan:.54,ratio4:2.02,cutoffHz:1900,
    lfo1Shape:3,lfo1Sync:1,lfo1Division:5,lfo1Smooth:.09,lfo2Sync:1,lfo2Division:8,motion:.85,wet:.72,
    ...modulation(1,'LFO 1','OP 1 level',.63),...modulation(2,'LFO 1','OP 4 level',-.54),...modulation(3,'LFO 2','Cutoff',.24)
  }},
  'Pocket Tremolo':{category:'Rhythmic',algorithm:5,patch:{
    voiceCount:10,level:-11,attack:.04,decay:.5,sustain:.91,release:.58,op1Sustain:.76,op2Sustain:.76,
    ratio2:1,op1Fine:-5,op2Fine:6,op1Pan:-.52,op2Pan:.52,op2Output:.9,op3Output:.16,op4Output:.05,
    lfo1Sync:1,lfo1Division:7,lfo2Sync:1,lfo2Division:3,lfo2Phase:90,motion:.73,cutoffHz:2750,wet:.6,
    ...modulation(1,'LFO 1','OP 1 level',.51),...modulation(2,'LFO 1','OP 2 level',.51),...modulation(3,'LFO 2','Pan',.48)
  }},
  'Broken Beacon':{category:'Rhythmic',algorithm:3,patch:{
    voiceCount:8,level:-12,attack:.018,decay:.52,sustain:.78,release:.42,
    ratio2:1.5,ratio3:3,ratio4:4.033,op1Sustain:.83,op2Output:.33,op2Sustain:.57,op1Pan:-.4,op2Pan:.56,
    edge32Amount:1.42,edge44Amount:.75,returnGain:.65,lfo1Shape:4,lfo1Sync:1,lfo1Division:6,lfo1Smooth:.065,
    lfo2Shape:1,lfo2Sync:1,lfo2Division:9,motion:.87,cutoffHz:2500,wet:.66,
    ...modulation(1,'LFO 1','Index 2 → 1',.57),...modulation(2,'LFO 1','Cutoff',.28),...modulation(3,'LFO 2','OP 2 level',.38)
  }},
  'Solar Dust':{category:'Texture',algorithm:7,patch:{
    voiceCount:8,level:-13,attack:.92,decay:2.1,sustain:.57,release:2.75,
    ratio1:1,op2Mode:1,op2Hz:103,op3Mode:1,op3Hz:317.5,ratio4:4.171,
    op1Attack:.66,op1Sustain:.75,op1Release:1.8,op2Output:.29,op2Attack:1.4,op2Pan:.71,
    op3Attack:.95,op4Attack:1.85,op4Shape:1,edge31Amount:1.44,edge43Amount:.83,returnGain:.3,
    filterMode:3,cutoffHz:1100,resonanceQ:1.6,wet:.57,lfo1Rate:.096,lfo2Rate:.18,
    ...modulation(1,'LFO 1','Cutoff',.28),...modulation(2,'LFO 2','Index 3 → 1',.38),...modulation(3,'Random','OP 2 pan',.2)
  }},
  'Magnet Fog':{category:'Texture',algorithm:9,patch:{
    voiceCount:8,level:-13,attack:1.38,decay:2,sustain:.73,release:3.1,
    ratio2:1.11,ratio3:1.501,ratio4:2.71,op1Shape:1,op1Attack:1.07,op1Sustain:.84,op1Release:2.7,
    op3Output:.45,op3Attack:1.9,op3Sustain:.68,op3Release:3.05,op3Pan:.62,op1Pan:-.44,
    op2Attack:.8,op4Attack:2.22,edge31Amount:.67,edge43Amount:1.4,edge21Amount:1.06,cutoffHz:2460,
    resonanceQ:1.9,drive:2.4,wet:.61,lfo1Rate:.135,lfo2Rate:.066,
    ...modulation(1,'LFO 1','Index 3 → 1',.29),...modulation(2,'LFO 2','OP 3 pan',.46)
  }},
  'Orbit Static':{category:'Texture',algorithm:8,patch:{
    voiceCount:8,level:-13,attack:.25,decay:1.7,sustain:.55,release:2.4,ratio2:2.31,ratio3:1.335,ratio4:3.13,
    op3Output:.6,op3Pan:.73,op1Pan:-.63,op1Attack:.29,op1Sustain:.81,op3Attack:.59,op3Sustain:.65,
    op1Release:1.9,op3Release:2.25,op4Shape:2,op4Level:.63,op4Attack:.73,op4Sustain:.49,
    edge24Amount:.32,returnGain:.75,cutoffHz:3250,drive:3,wet:.61,lfo1Shape:4,lfo1Rate:.91,lfo1Scope:1,lfo1Smooth:.35,
    ...modulation(1,'LFO 1','Index 2 → 4',.26),...modulation(2,'Random','Pan',.29),...modulation(3,'Mod wheel','Feedback',.26)
  }}
})

export const nexusPresetGroups=Object.freeze(Object.fromEntries(
  ['Lead','Pluck','Pad','Bass','Keys','Bells','Rhythmic','Texture','Metallic'].map(category=>[
    category,Object.freeze(Object.keys(nexusPresets).filter(name=>nexusPresets[name].category===category))
  ])
))
