import { D, P } from '../core.js'

const choice=(value,labels)=>D(value,0,labels.length-1,labels)
const fixed=spec=>Object.freeze({...spec,automatable:false})
export const atlasLegacy={
  shape1:choice(1,['sine','saw','square','triangle']),shape2:choice(2,['sine','saw','square','triangle']),
  mix:P(.5,0,1),detune:P(5,0,50,'cent'),octave2:D(0,-2,2,['−2','−1','0','+1','+2']),
  cutoff:P(800,20,16000,'Hz'),resonance:P(.8,.3,14,'Q'),envDepth:P(2,-3,6,'oct'),
  attack:P(.01,0,10,'s'),decay:P(.18,.005,12,'s'),sustain:P(.65,0,1),release:P(.25,.005,20,'s'),
  filterAttack:P(.01,0,10,'s'),filterDecay:P(.18,.005,12,'s'),filterSustain:P(.2,0,1),filterRelease:P(.25,.005,20,'s'),
  lfoRate:P(.3,.01,20,'Hz'),lfoDepth:P(0,0,3,'oct')
}

export const atlasScenes=['Silk','Air','Dusk','Warm']
export const atlasMorphKeys=['cutoffA','cutoffB','levelA','levelB','levelC','textureColor','envDepthA','spread','analogDrift']
const sceneValues=[
  [1150,2600,.69,.34,.21,.25,1.4,.64,.12],
  [3100,5400,.49,.43,.38,.72,.72,.84,.065],
  [380,970,.72,.22,.11,.14,2.1,.38,.17],
  [740,1700,.66,.46,.24,.31,1.6,.59,.22]
]
export const atlasSceneKey=(scene,key)=>'scene'+['A','B','C','D'][scene]+key[0].toUpperCase()+key.slice(1)
export const atlasDivisionLabels=['8 bars','4 bars','2 bars','1 bar','1/2','1/4','1/8','1/16','1/32','1/64']
export const atlasDivisionBeats=[32,16,8,4,2,1,.5,.25,.125,.0625]
const envelope=(prefix)=>({
  [prefix+'Attack']:P(.015,0,10,'s'),[prefix+'Decay']:P(.65,.005,12,'s'),
  [prefix+'Sustain']:P(.35,0,1),[prefix+'Release']:P(.75,.005,20,'s')
})
const filter=(suffix)=>({
  ['filterMode'+suffix]:fixed(choice(suffix==='A'?0:2,['LP24','LP12','BP12','HP12','Notch'])),
  ['cutoff'+suffix]:P(suffix==='A'?800:2800,20,16000,'Hz'),['resonance'+suffix]:P(.8,.5,12,'Q'),
  ['drive'+suffix]:P(0,0,18,'dB'),['envDepth'+suffix]:P(suffix==='A'?2:0,-6,6,'oct'),
  ['keyTrack'+suffix]:P(0,0,1),['filterMix'+suffix]:P(suffix==='A'?1:0,0,1)
})
export const atlasLfoKeys=[1,2,3].map(n=>['Shape','Rate','Sync','Division','Phase','Smooth','Retrigger','Polarity','Scope'].map(key=>'lfo'+n+key))
export const atlasRouteKeys=Array.from({length:12},(_,i)=>['Source','Destination','Amount','Enabled','Polarity'].map(key=>'route'+(i+1)+key))
const sources=['Off','LFO 1','LFO 2','LFO 3','Amp env','Filter env','Mod env','Velocity','Note','Random','Orbit X','Orbit Y','Mod wheel']
const destinations=['Cutoff A','Cutoff B','Resonance A','Resonance B','Filter B mix','Pitch','Pulse A','Pulse B','OSC A','OSC B','OSC C','Detune','Pan','Drift','Texture','Chorus','Space']
const octave=(value)=>D(value,-3,3,['−3','−2','−1','0','+1','+2','+3'])
const atlasBase={
  ...atlasLegacy,
  schemaVersion:fixed(D(2,1,2,['Legacy','V2'])),
  voiceMode:fixed(choice(0,['Poly','Mono','Legato'])),voiceCount:fixed(D(16,1,16,Array.from({length:16},(_,i)=>String(i+1)))),
  unison:fixed(choice(0,['1','2','4','8'])),unisonDetune:P(8,0,50,'cents'),spread:P(.65,0,1),
  analogDrift:P(.1,0,1),phaseReset:fixed(choice(0,['Free','Reset'])),glide:P(.085,0,1,'s'),velocityDepth:P(.76,0,1),
  ...Object.fromEntries(['A','B'].flatMap(n=>[
    ['shape'+n,choice(n==='A'?1:2,['Sin','Saw','Tri','Pulse'])],['octave'+n,octave(0)],
    ['semi'+n,P(0,-12,12,'st',1)],['fine'+n,P(n==='A'?-5:5,-100,100,'cents')],
    ['pulseWidth'+n,P(.5,.05,.95)],['level'+n,P(.5,0,1)]
  ])),
  textureMode:choice(0,['Sine','Organ','Noise']),octaveC:octave(1),fineC:P(0,-100,100,'cents'),
  textureColor:P(.25,0,1),levelC:P(0,0,1),noiseSeed:fixed(P(1103,1,2147483647,'',1)),
  ...filter('A'),...filter('B'),filterRoute:fixed(choice(0,['Serial','Parallel','Split'])),
  orbitMode:choice(0,['Manual','Orbit']),orbitEnabled:choice(0,['Off','On']),
  orbitX:P(.5,0,1),orbitY:P(.5,0,1),orbitDepth:P(.62,0,1),orbitRate:P(.1,.01,10,'Hz'),orbitSync:choice(1,['Free','Sync']),
  orbitDivision:choice(1,atlasDivisionLabels),orbitPhase:P(0,0,360,'°'),
  orbitPath:choice(0,['Ellipse','Figure eight','Drift','Ping-pong']),
  ...envelope('mod'),
  ...Object.fromEntries(['amp','filter','mod'].flatMap(prefix=>[
    [prefix+'Curve',choice(0,['Linear','Exponential'])],
    [prefix+'Loop',choice(0,['Off','On'])]
  ])),
  ...Object.fromEntries(atlasLfoKeys.flatMap(([shape,rate,sync,division,phase,smooth,retrigger,polarity,scope],i)=>[
    [shape,choice(0,['Sin','Tri','Saw','Square','S&H'])],[rate,P(.3/(i+1),.01,20,'Hz')],[sync,choice(0,['Free','Sync'])],
    [division,choice(4,atlasDivisionLabels)],[phase,P(0,0,360,'°')],[smooth,P(.1,0,1)],
    [retrigger,choice(0,['Free','Retrigger'])],[polarity,choice(0,['Bipolar','Unipolar'])],[scope,choice(0,['Global','Per note'])]
  ])),
  ...Object.fromEntries(atlasRouteKeys.flatMap(([source,destination,amount,enabled,polarity])=>[
    [source,choice(0,sources)],[destination,choice(0,destinations)],[amount,P(0,-1,1)],
    [enabled,choice(1,['Off','On'])],[polarity,choice(0,['Native','Bipolar','Unipolar'])]
  ])),
  warmth:P(.3,0,1),motion:P(.4,0,1),air:P(.2,0,1),width:P(.68,0,1),chorus:P(0,0,1),space:P(0,0,1),
  chorusRate:P(.35,.05,1.5,'Hz'),chorusDepth:P(.003,.0002,.004,'s'),
  spaceDecay:P(2.4,.15,12,'s'),spaceDamping:P(6200,300,15000,'Hz'),spacePreDelay:P(.018,0,.2,'s'),modWheel:P(0,0,1)
}

export const atlasParameters={
  ...atlasBase,
  ...Object.fromEntries(sceneValues.flatMap((values,i)=>atlasMorphKeys.map((key,j)=>
    [atlasSceneKey(i,key),fixed({...atlasBase[key],default:values[j]})])))
}
export const atlasSceneFields=atlasMorphKeys.map(key=>[key,...atlasScenes.map((_,i)=>atlasSceneKey(i,key))])

export function atlasMorph(a,b,c,d,x,y,logarithmic=false) {
  // Fast paths reproduce stored values exactly at the four corners.
  if(x===0&&y===0)return a
  if(x===1&&y===0)return b
  if(x===0&&y===1)return c
  if(x===1&&y===1)return d
  if(logarithmic){a=Math.log(a);b=Math.log(b);c=Math.log(c);d=Math.log(d)}
  const value=(1-y)*((1-x)*a+x*b)+y*((1-x)*c+x*d)
  return logarithmic?Math.exp(value):value
}

export function migrateAtlas(params) {
  if(Object.hasOwn(params,'schemaVersion'))return params
  const defaults=Object.fromEntries(Object.entries(atlasParameters).map(([k,s])=>[k,s.default]))
  const shapes=[0,1,3,2]
  return {...defaults,...params,schemaVersion:1,voiceCount:8,
    shapeA:shapes[params.shape1]??defaults.shapeA,shapeB:shapes[params.shape2]??defaults.shapeB,
    levelA:1-(params.mix??.5),levelB:params.mix??.5,
    fineA:-(params.detune??5),fineB:params.detune??5,octaveB:params.octave2??0,
    cutoffA:params.cutoff??800,resonanceA:Math.max(.5,Math.min(12,params.resonance??.8)),envDepthA:params.envDepth??2,
    analogDrift:0,warmth:0,motion:0,air:0,
    lfo1Rate:params.lfoRate??.3,route1Source:1,route1Amount:(params.lfoDepth??0)/3
  }
}

export const atlasPresets=Object.freeze({
  'Violet Horizon': {unison:2,octaveA:-1,levelA:.68,fineB:7,levelB:.54,textureMode:1,levelC:.36,filterRoute:1,
    cutoffA:1200,cutoffB:2800,filterMixB:.4,attack:.38,decay:.92,sustain:.7,release:1.6,orbitEnabled:1,orbitMode:1,
    orbitX:.64,orbitY:.38,orbitDivision:1,warmth:.72,motion:.62,air:.34,chorus:.28,space:.42},
  'Glass Tide': {shapeA:2,shapeB:3,levelC:.22,filterRoute:1,filterMixB:.55,cutoffA:1900,cutoffB:3500,
    attack:.19,release:1.8,lfo1Rate:.16,route1Source:1,route1Destination:7,route1Amount:.32,chorus:.23,space:.31},
  'Velvet Strings': {shapeB:1,fineA:-6,fineB:6,cutoffA:1300,unison:1,analogDrift:.21,attack:.24,release:1.2,chorus:.41},
  'Dusk Memory': {textureMode:2,levelC:.13,textureColor:.18,filterRoute:2,filterMixB:.42,cutoffA:570,cutoffB:960,
    orbitEnabled:1,orbitMode:1,orbitDivision:0,orbitPath:2,orbitY:.83,attack:.82,release:4,space:.39},
  'Prism Pluck': {unison:1,cutoffA:560,envDepthA:3,attack:.005,decay:.22,sustain:.08,release:.38,
    filterAttack:.002,filterDecay:.16,filterSustain:.1,chorus:.15,space:.2}
})
