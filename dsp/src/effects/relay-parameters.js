import { D, P, TAU, clamp } from '../core.js'

const flags=['Off','On']
const switchParam=value=>D(value,0,1,flags)
const configuration=spec=>Object.freeze({...spec,automatable:false})
const rhythms=['Straight','Dotted','Triplet']
const timing=()=>switchParam(1)
const division=()=>P(.75,.0625,16,'beat')
const freeTime=()=>P(.375,.001,8,'s',0,.04)
const offset=()=>P(0,-50,50,'%')
const legacy={
  sync:D(1,0,1,['free','sync']),division:P(.75,.0625,4,'beat'),time:P(.375,.001,4,'s',0,.04),
  tone:P(5000,100,20000,'Hz'),pingPong:P(0,0,1)
}
export const relayAliases=Object.freeze({sync:'syncL',division:'divisionL',time:'timeL',tone:'lpHz',pingPong:'cross'})
export const relayParameters=Object.freeze({
  ...Object.fromEntries(Object.entries(legacy).map(([key,spec])=>[key,configuration(spec)])),
  schemaVersion:configuration(D(2,2,2,['V2'])),
  legacyFilter:configuration(switchParam(0)),
  bpm:P(120,30,300,'BPM'),bpmSource:D(0,0,1,['Host','Tap']),
  syncL:timing(),syncR:timing(),divisionL:division(),divisionR:division(),
  rhythmL:D(0,0,2,rhythms),rhythmR:D(0,0,2,rhythms),
  timeL:freeTime(),timeR:freeTime(),offsetL:offset(),offsetR:offset(),link:switchParam(1),
  routing:D(0,0,2,['Stereo','Ping Pong','Cross']),cross:P(.5,0,1),
  transition:D(1,0,2,['Repitch','Fade','Jump']),freeze:switchParam(0),
  feedback:P(.35,0,.95),filterEnabled:switchParam(1),hpHz:P(70,20,20000,'Hz'),
  lpHz:P(6500,20,20000,'Hz'),filterQ:P(Math.SQRT1_2,.5,1.5,'Q'),
  lfoShape:D(0,0,3,['Sine','Triangle','Square','Sample & Hold']),
  lfoSync:switchParam(0),lfoRateHz:P(.5,.01,20,'Hz'),lfoDivision:P(2,.125,64,'beat'),
  lfoTimeDepth:P(0,0,50,'ms'),lfoFilterDepth:P(0,0,4,'oct'),
  width:P(1,0,2),duck:P(0,0,1),duckReleaseMs:P(220,20,1000,'ms'),
  mix:P(.25,0,1),outputDb:P(0,-24,12,'dB'),hq:switchParam(0),
  mixLaw:D(0,0,1,['Linear','Equal power']),tails:switchParam(0)
})

export const relayDefaults=Object.freeze(Object.fromEntries(
  Object.entries(relayParameters).map(([key,spec])=>[key,spec.default])
))

export const relayPresets=Object.freeze({
  'Tape / Crossed Signal': {
    link:0,divisionL:.5,rhythmL:1,divisionR:1,routing:2,cross:.61,feedback:.42,mix:.28,
    hpHz:180,lpHz:6200,lfoSync:1,lfoDivision:2,lfoTimeDepth:4,lfoFilterDepth:.48,duck:.24,hq:1
  },
  'Dub Chamber': {
    link:0,divisionL:.5,rhythmL:1,divisionR:1,routing:1,feedback:.81,mix:.37,
    hpHz:310,lpHz:2850,filterQ:.74,width:1.25,transition:0
  },
  'Micro Width': {
    link:0,syncL:0,syncR:0,timeL:.015,timeR:.023,feedback:.09,mix:.32,
    hpHz:165,lpHz:11500,width:1.53,hq:1
  },
  'Dotted Motion': {
    divisionL:.5,divisionR:.5,rhythmL:1,rhythmR:1,feedback:.39,mix:.31,routing:1,
    lfoSync:1,lfoDivision:8,lfoShape:1,lfoTimeDepth:8,lfoFilterDepth:.36
  },
  'Ghost Duck': {
    link:0,divisionL:.5,rhythmL:1,divisionR:.5,feedback:.61,mix:.41,routing:2,cross:.76,
    hpHz:183,lpHz:3900,duck:.75,duckReleaseMs:380,width:1.38
  },
  'Frozen Orbit': {
    link:0,divisionL:.5,rhythmL:1,divisionR:1,routing:2,cross:.44,feedback:.68,mix:.4,
    hpHz:95,lpHz:7600,lfoRateHz:.15,lfoTimeDepth:4.5,lfoFilterDepth:.25,hq:1,width:1.26
  }
})

export function relayPresetPatch(name) {
  if(!Object.hasOwn(relayPresets,name))throw RangeError('Unknown Relay preset')
  return {...relayDefaults,...relayPresets[name]}
}

export function relayLegacyPatch(params) {
  const values={}
  const pairs=[['sync','syncL','syncR'],['division','divisionL','divisionR'],['time','timeL','timeR'],['tone','lpHz']]
  for(const [old,...targets] of pairs)if(Object.hasOwn(params,old)) {
    for(const key of targets)values[key]=params[old]
  }
  if(Object.hasOwn(params,'pingPong')){
    values.routing=params.pingPong===0?0:params.pingPong===1?1:2
    values.cross=params.pingPong
  }
  return {...values,legacyFilter:1,transition:0}
}

const rhythmFactors=[1,1.5,2/3]
export const relayBpm=(p,hostBpm)=>p.bpmSource?p.bpm:hostBpm??p.bpm
export const relayCross=p=>p.routing===2?p.cross:p.routing
export function relayLfoShape(shape,phase,hold) {
  switch(shape) {
    case 1:return 1-4*Math.abs(phase-.5)
    case 2:return phase<.5?1:-1
    case 3:return hold
    default:return Math.sin(TAU*phase)
  }
}
export function relaySeconds(p,side,bpm) {
  const left=side===0||p.link
  const factor=rhythmFactors[left?p.rhythmL:p.rhythmR]
  const beats=left?p.divisionL:p.divisionR
  const free=left?p.timeL:p.timeR
  const offset=left?p.offsetL:p.offsetR
  const sync=left?p.syncL:p.syncR
  return clamp((sync?60/bpm*beats*factor:free)*(1+offset/100),.001,8)
}
