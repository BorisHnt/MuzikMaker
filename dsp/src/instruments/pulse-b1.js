import { ADSR, Biquad, DCBlock, MonoEngine, TAU, clamp, db, hz, lerp, osc, smoothCoef, wrap } from '../core.js'
import { harmonicKeys, legacyPulse, lfoCyclesPerBeat, pulseV2, routeKeys } from './pulse-parameters.js'
import { harmonicWave, pulseWave } from './pulse-osc.js'

const lfoKeys = [1,2].map(n=>['Shape','Rate','Sync','Division','Phase','Smooth','Polarity','Retrigger'].map(key=>'lfo'+n+key))
const vowels = [[700,1200,2600],[400,800,2600],[300,2200,3000]]
const formantGains = [.56,.29,.15]

class SVF {
  constructor() { this.reset() }
  reset() { this.ic1=this.ic2=this.low=this.band=this.high=0 }
  set(rate,cutoff,q) {
    const g=Math.tan(Math.PI*clamp(cutoff,20,rate*.45)/rate)
    this.k=1/q
    this.a1=1/(1+g*(g+this.k))
    this.a2=g*this.a1
    this.a3=g*this.a2
  }
  next(x) {
    const v3=x-this.ic2
    const v1=this.a1*this.ic1+this.a2*v3
    const v2=this.ic2+this.a2*this.ic1+this.a3*v3
    this.ic1=2*v1-this.ic1
    this.ic2=2*v2-this.ic2
    this.low=v2
    this.band=this.k*v1
    this.high=x-this.band-v2
  }
}

export default class PulseB1 extends MonoEngine {
  constructor() {
    super('pulse-b1',{...legacyPulse,...pulseV2})
    this.bpm=120
  }

  preset(params) {
    // Existing DSP callers can still load a V1 parameter object directly.
    if(!Object.hasOwn(params,'schemaVersion')&&
       Object.keys(params).every(key=>key==='level'||Object.hasOwn(legacyPulse,key)))this.setParam('schemaVersion',1)
    return super.preset(params)
  }

  voiceAllocate() {
    super.voiceAllocate()
    this.modEnv=new ADSR()
    this.filters=[new SVF(),new SVF()]
    this.formants=vowels[0].map(()=>new Biquad())
    this.bodyHP=[new Biquad(),new Biquad()]
    this.dc=new DCBlock(this.fs)
    this.phaseMemory=new Float64Array(5)
    this.harmonics=new Float64Array(8)
    this.filterWeights=new Float64Array(4)
    this.modValues=new Float64Array(11)
    this.sources=new Float64Array(9)
    this.lfos=Array.from({length:2},()=>({phase:0,value:0,held:0,cycle:0,initialized:false}))
    this.transition=1-smoothCoef(this.fs,.004)
    this.scope=new Float32Array(96)
    this.motion=new Float32Array(this.scope.length)
    this.scopeAt=0
    this.v2=this.target.schemaVersion===2
  }

  voiceReset() {
    super.voiceReset()
    this.modEnv.reset()
    this.phaseMemory.fill(0)
    this.scope.fill(0)
    this.motion.fill(0)
    this.voices[0].phase.fill(0)
    this.scopeAt=0
    this.scopeClock=0
    this.v2=this.target.schemaVersion===2
    for(const lfo of this.lfos)Object.assign(lfo,{phase:0,value:0,held:0,cycle:0,initialized:false})
  }

  startVoice(v,event) {
    if(this.p.schemaVersion===2&&!this.p.phaseReset) {
      if(v.t>0)for(let i=0;i<5;i++)this.phaseMemory[i]=v.phase[i]
    } else this.phaseMemory.fill(0)
    super.startVoice(v,event)
  }

  setup(v,event) {
    this.legato(v,event)
    this.resetV2()
    if(this.p.schemaVersion!==2)return
    for(let i=0;i<5;i++)v.phase[i]=this.phaseMemory[i]
    for(let i=0;i<2;i++)if(this.p[lfoKeys[i][7]])this.restartLfo(this.lfos[i])
  }

  resetV2() {
    this.modEnv.reset()
    this.modEnv.on()
    for(const f of this.filters)f.reset()
    for(const f of this.formants)f.reset()
    for(const f of this.bodyHP)f.reset()
    this.dc.reset()
    this.filterWeights.fill(0)
    this.filterWeights[this.p.filterMode]=1
    this.modValues.fill(0)
    this.syncTail=0
    this.updateHarmonics()
    this.controlsDirty=true
  }

  legato(v,event) { this.noteAccent=event.accent?1:0 }

  resumeHeld(v,event) { this.legato(v,event) }

  noteOff(event) {
    super.noteOff(event)
    if(!this.heldCount)this.modEnv.off()
  }

  onEvent(event) {
    super.onEvent(event)
    if(event.type==='allNotesOff')this.modEnv.off()
  }

  restartLfo(state) {
    state.phase=0
    state.initialized=false
  }

  lfo(i) {
    const p=this.p,s=this.lfos[i], keys=lfoKeys[i]
    const rate=p[keys[2]]?this.bpm/60*lfoCyclesPerBeat[p[keys[3]]]:p[keys[1]]
    const phase=s.phase+p[keys[4]]/360, cycle=Math.floor(phase), q=wrap(phase)
    const shape=p[keys[0]]
    let value
    if(shape===4) {
      if(!s.initialized||cycle!==s.cycle) {
        s.held=this.rng.bipolar()
        s.cycle=cycle
      }
      value=s.held
    } else if(shape===3)value=q<.5?1:-1
    else if(shape===2)value=q*2-1
    else if(shape===1)value=1-4*Math.abs(q-.5)
    else value=Math.sin(TAU*q)
    const smooth=p[keys[5]]
    if(!s.initialized||smooth===0)s.value=value
    else s.value+=(value-s.value)*rate/(rate+this.fs*smooth*.25)
    s.initialized=true
    s.phase+=rate/this.fs
    return p[keys[6]]?(s.value+1)*.5:s.value
  }

  tick() {
    if(this.p.schemaVersion===2) {
      this.sources[3]=this.lfo(0)
      this.sources[4]=this.lfo(1)
    }
    super.tick()
  }

  updateHarmonics() {
    for(let i=0;i<8;i++)this.harmonics[i]=this.p[harmonicKeys[i]]
  }

  modulate(v,envF,envM) {
    const p=this.p,m=this.modValues,s=this.sources
    s[1]=envM
    s[2]=envF
    s[5]=v.velocity
    s[6]=this.noteAccent
    s[7]=clamp(v.note/127,0,1)
    s[8]=p.modWheel
    m.fill(0)
    for(const keys of routeKeys) {
      const source=p[keys[0]], amount=p[keys[2]]
      if(!source||!amount||!p[keys[3]])continue
      const bipolar=(source===3&&!p.lfo1Polarity)||(source===4&&!p.lfo2Polarity)
      let value=s[source]
      if(p[keys[4]]===1&&!bipolar)value=2*value-1
      if(p[keys[4]]===2&&bipolar)value=(value+1)*.5
      m[p[keys[1]]]+=amount*value
    }
  }

  updateFilters(v,envF) {
    const p=this.p,m=this.modValues
    this.cutoff=p.cutoffHz*2**clamp(p.filterEnvOct*envF+p.keyTrack*(v.note-60)/12+4*m[0]+this.noteAccent*p.accent*.5,-12,12)
    this.cutoff=clamp(this.cutoff,20,this.fs*.45)
    this.resonance=clamp(p.resonanceQ+6*m[1],.5,12)
    this.filters[0].set(this.fs,this.cutoff,this.resonance)
    this.filters[1].set(this.fs,this.cutoff,.707)
    this.formant=clamp(p.formantMorph+m[6],0,1)
    if(p.growlOn) {
      const index=this.formant<.5?0:1, blend=this.formant*2-index
      for(let i=0;i<3;i++) {
        const frequency=vowels[index][i]*(vowels[index+1][i]/vowels[index][i])**blend
        this.formants[i].set('bp',this.fs,frequency,p.formantQ)
      }
    }
    if(p.subLock&&p.subOn)for(const hp of this.bodyHP)hp.set('hp',this.fs,p.subCutHz)
    this.updateHarmonics()
    this.controlsDirty=false
  }

  oscillators(v,frequency) {
    const p=this.p,m=this.modValues,rate=this.fs
    const fA=clamp(frequency*2**(p.octaveA+p.semiA/12+p.fineA/1200),.01,.45*rate)
    const bTuned=frequency*2**(p.octaveB+p.semiB/12+p.fineB/1200)
    const fB=clamp(p.ratioB?fA*p.modRatio:bTuned,.01,.45*rate)
    const aPhase=v.phase[0], bPhase=v.phase[2],dB=fB/rate
    const b=pulseWave(bPhase,dB,p.shapeB,p.pulseWidthB+m[4]*.45)
    v.phase[2]=wrap(bPhase+dB)
    const mode=p.interactionMode
    // Limit modulation index near Nyquist. FM advances the accumulator; PM only offsets the read phase.
    const headroom=clamp((rate*.44-Math.max(fA,fB))/(8*fB),0,1)
    const depth=clamp(p.modDepth+m[5],0,1)
    const dA=fA/rate
    const delta=mode===1?clamp(dA+4*b*depth*dB*headroom,-.45,.45):dA
    const phase=mode===2?wrap(aPhase+b*depth*headroom):aPhase
    const width=p.pulseWidthA+m[3]*.45
    let a=p.additiveA?harmonicWave(phase,fA,rate,this.harmonics,p.hMode):pulseWave(phase,delta,p.shapeA,width)
    v.phase[0]=wrap(aPhase+delta)
    if(mode===4) {
      // The master crossing's fractional time bounds the slave's remaining phase.
      // A short residual smooths the jump in the following samples.
      a+=this.syncTail
      this.syncTail*=.35
      if(bPhase+dB>=1) {
        const crossing=(1-bPhase)/dB
        const before=wrap(aPhase+dA*crossing)
        const after=wrap(dA*(1-crossing))
        const old=p.additiveA?harmonicWave(before,fA,rate,this.harmonics,p.hMode):pulseWave(before,dA,p.shapeA,width)
        const next=p.additiveA?harmonicWave(after,fA,rate,this.harmonics,p.hMode):pulseWave(after,dA,p.shapeA,width)
        this.syncTail=clamp(this.syncTail+old-next,-2,2)
        v.phase[0]=after
      }
    } else this.syncTail=0
    if(mode===3)a=lerp(a,a*b,depth)
    const mix=clamp(p.bAudible+m[2],0,1)*p.levelB
    return (p.levelA*a+(mode===5?-1:1)*mix*b)/Math.max(1,p.levelA+mix)
  }

  v2Voice(v) {
    const p=this.p
    const envF=v.fenv.next(p.filterAttack,p.filterDecay,p.filterSustain,p.filterRelease,this.fs)
    const envM=this.modEnv.next(p.modAttack,p.modDecay,p.modSustain,p.modRelease,this.fs)
    this.modulate(v,envF,envM)
    if(this.controlsDirty||(this.frame&7)===0)this.updateFilters(v,envF)
    const frequency=hz(v.note)
    const sub=p.subOn?db(clamp(p.subLevelDb+(p.subLock?0:18*this.modValues[9]),-54,0))*
      Math.sin(TAU*this.phase(v,1,frequency*2**p.subOctave)):0
    const raw=this.oscillators(v,frequency)+(p.subLock?0:sub)
    const [main,cascade]=this.filters
    main.next(raw)
    cascade.next(main.low)
    const weights=this.filterWeights
    for(let i=0;i<4;i++)weights[i]+=((p.filterMode===i?1:0)-weights[i])*this.transition
    let body=weights[0]*cascade.low+weights[1]*main.band+weights[2]*main.high+weights[3]*(main.low+main.high)
    if(p.growlOn) {
      const drive=p.growlDrive
      const input=drive>0?Math.tanh(body*db(drive)):body
      let shaped=0
      for(let i=0;i<3;i++)shaped+=formantGains[i]*this.formants[i].next(input)
      body=lerp(body,this.dc.next(shaped)*2,p.formantMix)
    }
    let side=0
    if(p.reeseOn) {
      const cents=clamp(p.reeseDetune+50*this.modValues[8],0,50)
      const spread=2**(cents/1200)
      const fL=frequency/spread,fR=frequency*spread
      const l=pulseWave(this.phase(v,3,fL),fL/this.fs,1)
      const r=pulseWave(this.phase(v,4,fR),fR/this.fs,1)
      body=lerp(body,(l+r)*.5,p.reeseMix)
      side=(r-l)*.5*p.reeseMix*clamp(p.reeseWidth+this.modValues[10],0,1)
    }
    let l=body-side,r=body+side
    const drive=clamp(p.drive+18*this.modValues[7],0,18)
    if(drive>.0001) {
      const gain=db(drive),comp=db(-drive*p.driveComp)
      l=Math.tanh(l*gain)*comp
      r=Math.tanh(r*gain)*comp
    }
    if(p.subLock&&p.subOn) {
      l=this.bodyHP[0].next(l)
      r=this.bodyHP[1].next(r)
    }
    const env=v.env.next(p.attack,p.decay,p.sustain,p.release,this.fs)
    if(!v.env.stage)v.active=false
    const gain=env*db(p.outputDb+this.noteAccent*p.accent*3)
    v.side=(r-l)*.5*gain
    const value=((l+r)*.5+(p.subLock?sub:0))*gain
    if((this.scopeClock++&7)===0) {
      this.scope[this.scopeAt]=value*v.velocity
      this.motion[this.scopeAt]=this.sources[3]
      this.scopeAt=(this.scopeAt+1)%this.scope.length
    }
    return value
  }

  voice(v) {
    const p=this.p
    if(p.schemaVersion===2) {
      if(!this.v2) {
        this.resetV2()
        this.v2=true
        if(v.env.stage===4)this.modEnv.off()
      }
      return this.v2Voice(v)
    }
    this.v2=false
    v.side=0
    const f=hz(v.note)
    const raw=osc(this.phase(v,0,f),f/this.fs,p.shape)+db(p.sub)*osc(this.phase(v,1,f*.5),f*.5/this.fs,0)
    if((this.frame&15)===0||v.t===0)v.f1.set('lp',this.fs,p.cutoff*2**(p.envelope*v.env.value*4),p.resonance)
    const a=v.env.next(p.attack,p.decay,p.sustain,p.release,this.fs)
    if(!v.env.stage)v.active=false
    const y=v.f1.next(raw)
    return a*(p.drive<.001?y:Math.tanh(db(p.drive)*y))
  }
}
