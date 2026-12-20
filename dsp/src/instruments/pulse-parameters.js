import { D, P } from '../core.js'

const choice = (initial, labels) => D(initial, 0, labels.length - 1, labels)
const toggle = (initial = 0) => choice(initial, ['Off', 'On'])

export const legacyPulse = {
  shape: choice(1, ['sine', 'saw', 'square', 'triangle']),
  sub: P(-9, -36, 0, 'dB'), envelope: P(0, 0, 1),
  cutoff: P(350, 20, 6000, 'Hz'), resonance: P(.8, .3, 12, 'Q'),
  attack: P(.005, 0, 2, 's'), decay: P(.12, .005, 4, 's'),
  sustain: P(.7, 0, 1), release: P(.08, .001, 4, 's'),
  glide: P(.055, 0, 1, 's'), legato: toggle(1), drive: P(0, 0, 18, 'dB')
}

export const lfoCyclesPerBeat = [1/4, 1/2, 1, 2, 4, 8, 16, 3/8, 3/4, 1.5, 3, 6, 12, 24, 1/6, 1/3, 2/3, 4/3, 8/3, 16/3, 32/3]
const lfoDivisions = ['', 'T', 'D'].flatMap(s => [1,2,4,8,16,32,64].map(d => '1/'+d+s))
const waveforms = ['Sin', 'Saw', 'Sqr', 'Tri', 'Pulse']
export const modulationSources = ['Off','MOD env','Filter env','LFO 1','LFO 2','Velocity','Accent','Note','Mod wheel']
export const modulationDestinations = ['Cutoff','Resonance','OSC mix','Pulse width A','Pulse width B','FM / PM','Formant','Drive','Detune','Sub','Width']
export const routeKeys = Array.from({length:8},(_,i)=>['Source','Destination','Amount','Enabled','Polarity'].map(key=>'route'+(i+1)+key))
const harmonicKeys = Array.from({length:8},(_,i)=>'harmonic'+(i+1))
export { harmonicKeys }

export const pulseV2 = {
  schemaVersion: Object.freeze({ ...D(2, 1, 2, ['Legacy','V2']), automatable:false }),
  ...Object.fromEntries(['A','B'].flatMap(osc => [
    ['shape'+osc, choice(osc==='A'?1:0, waveforms)], ['octave'+osc, D(0,-3,3,['−3','−2','−1','0','+1','+2','+3'])],
    ['semi'+osc, P(0,-12,12,'st',1)], ['fine'+osc, P(0,-100,100,'cents')],
    ['pulseWidth'+osc, P(.5,.05,.95)], ['level'+osc,P(osc==='A'?.8:.65,0,1)]
  ])),
  interactionMode: choice(0,['Mix','FM','PM','Ring','Sync','Diff']),
  modDepth:P(0,0,1), modRatio:P(2,.25,8,'×'), ratioB:toggle(), bAudible:P(0,0,1), phaseReset:toggle(1),
  additiveA:toggle(), hMode:choice(0,['Normal','Odd','Even']),
  ...Object.fromEntries(harmonicKeys.map((key,i)=>[key,P(i===0?1:0,0,1)])),
  filterMode:choice(0,['LP24','BP12','HP12','Notch']), cutoffHz:P(350,20,16000,'Hz'),
  resonanceQ:P(.8,.5,12,'Q'), filterEnvOct:P(0,-4,6,'oct'), keyTrack:P(0,0,1),
  growlOn:toggle(), formantMorph:P(.5,0,1), formantQ:P(4,.5,12,'Q'), formantMix:P(.55,0,1), growlDrive:P(0,0,18,'dB'),
  reeseOn:toggle(), reeseDetune:P(7,0,50,'cents ±'), reeseWidth:P(.68,0,1), reeseMix:P(.65,0,1),
  subOn:toggle(1), subLevelDb:P(-9,-36,0,'dB'), subOctave:D(-1,-2,0,['−2','−1','0']),
  subLock:toggle(1), subCutHz:P(90,60,180,'Hz'),
  outputDb:P(-6,-36,0,'dB'), driveComp:P(.65,0,1), accent:P(.48,0,1), modWheel:P(0,0,1),
  ...Object.fromEntries(['filter','mod'].flatMap(prefix=>[
    [prefix+'Attack',P(.004,0,2,'s')], [prefix+'Decay',P(.18,.005,4,'s')],
    [prefix+'Sustain',P(.28,0,1)], [prefix+'Release',P(.085,.005,4,'s')]
  ])),
  ...Object.fromEntries([1,2].flatMap(n=>[
    ['lfo'+n+'Shape',choice(0,['Sin','Tri','Saw','Sqr','S&H'])],
    ['lfo'+n+'Rate',P(n===1?2:1,.01,30,'Hz')], ['lfo'+n+'Sync',toggle()],
    ['lfo'+n+'Division',choice(10,lfoDivisions)], ['lfo'+n+'Phase',P(0,0,360,'°')],
    ['lfo'+n+'Smooth',P(.12,0,1)], ['lfo'+n+'Polarity',choice(0,['Bipolar','Unipolar'])],
    ['lfo'+n+'Retrigger',toggle(1)]
  ])),
  ...Object.fromEntries(routeKeys.flatMap(([source,destination,amount,enabled,polarity])=>[
    [source,choice(0,modulationSources)], [destination,choice(0,modulationDestinations)],
    [amount,P(0,-1,1)], [enabled,toggle(1)], [polarity,choice(0,['Native','Bipolar','Unipolar'])]
  ]))
}

// Import only the old schema. Missing fields on a V2 patch are validation errors.
export function migratePulse(params) {
  if(Object.hasOwn(params,'schemaVersion'))return params
  const defaults = Object.fromEntries(Object.entries(pulseV2).map(([key,spec])=>[key,spec.default]))
  return {
    ...defaults, ...params, schemaVersion:1,
    shapeA:params.shape??defaults.shapeA,
    subLevelDb:params.sub??defaults.subLevelDb,
    cutoffHz:params.cutoff??defaults.cutoffHz,
    resonanceQ:Math.max(.5,params.resonance??defaults.resonanceQ),
    filterEnvOct:(params.envelope??0)*4
  }
}

export const pulsePresets = Object.freeze({
  'Submerged Signal': {
    shapeA:1,shapeB:1,fineA:-7,fineB:7,bAudible:.64,levelB:.65,cutoffHz:340,
    reeseOn:1,reeseDetune:7,reeseWidth:.68,reeseMix:.5,subLevelDb:-9,glide:.036
  },
  'Acid Pressure': {
    shapeA:4,pulseWidthA:.46,cutoffHz:280,resonanceQ:5,filterEnvOct:3,
    filterAttack:.002,filterDecay:.15,filterSustain:.05,glide:.036,drive:5,subOn:0
  },
  'Vowel Reactor': {
    shapeA:1,shapeB:0,interactionMode:2,ratioB:1,modRatio:2,modDepth:1/(2*Math.PI),
    growlOn:1,formantMix:.72,formantMorph:.38,cutoffHz:2900,
    lfo1Sync:1,lfo1Division:10,route1Source:3,route1Destination:6,route1Amount:.46
  },
  'Harmonic Mutant': {
    additiveA:1,harmonic2:.66,harmonic3:.4,harmonic5:.34,shapeB:4,
    interactionMode:1,ratioB:1,modDepth:.17,cutoffHz:1900,
    lfo2Shape:1,route1Source:4,route1Destination:4,route1Amount:.24
  }
})
