import { ADSR, MonoEngine, RNG, TAU, clamp, db, hz, lerp, osc, wrap } from '../core.js'
import { SVF } from '../svf.js'
import PrismaCH3 from '../effects/prisma-ch3.js'
import PrismaRoom from '../effects/prisma-room.js'
import { pulseWave } from './pulse-osc.js'
import { atlasDivisionBeats, atlasLegacy, atlasLfoKeys, atlasMorph, atlasParameters, atlasRouteKeys, atlasSceneFields } from './atlas-parameters.js'

const shapes=[0,1,3,4]
const unisonCount=[1,2,4,8]
const lfoState=()=>({phase:0,value:0,held:0,cycle:NaN})
const filter=()=>({first:new SVF(),second:new SVF()})
const organGains=[1,.5,.32,.72,.15,.3,.11,.08]
const defaultVoiceCount=8
const isParameterEvent=event=>event.type==='param'

function setFilter(f,rate,cutoff,resonance) {
  f.first.set(rate,cutoff,resonance)
  f.second.set(rate,cutoff,.707)
}

function nextFilter(f,x,mode) {
  f.first.next(x)
  if(mode===0) {
    f.second.next(f.first.low)
    return f.second.low
  }
  if(mode===1)return f.first.low
  if(mode===2)return f.first.band
  if(mode===3)return f.first.high
  return f.first.low+f.first.high
}

// Atlas loops attack and decay while the note is held. ADSR.off() still
// captures the shaped level so release always starts from the audible value.
function atlasEnvelope(env,attack,decay,sustain,release,rate,curve,loop) {
  if(!env.stage)return 0
  if(!curve&&!loop)return env.next(attack,decay,sustain,release,rate)
  env.elapsed+=1/rate
  if(env.stage===3){env.value=sustain;return env.value}
  const duration=env.stage===1?attack:env.stage===2?decay:release
  const linear=duration>0?Math.min(1,env.elapsed/duration):1
  const u=curve?(1-Math.exp(-4*linear))/.9816843611112658:linear
  if(env.stage===1) {
    env.value=lerp(env.start,1,u)
    if(linear===1){env.stage=2;env.elapsed=0;env.value=1}
  } else if(env.stage===2) {
    env.value=lerp(1,sustain,u)
    if(linear===1) {
      env.value=sustain
      env.stage=loop?1:3
      env.start=sustain
      env.elapsed=0
    }
  } else {
    env.value=env.start*(1-u)
    if(linear===1)env.reset()
  }
  return env.value
}

export default class AtlasS2 extends MonoEngine {
  constructor() {
    super('atlas-s2',atlasParameters,16)
    this.bpm=120
  }

  preset(params) {
    if(!Object.hasOwn(params,'schemaVersion')&&
       Object.keys(params).every(key=>key==='level'||Object.hasOwn(atlasLegacy,key)))this.setParam('schemaVersion',1)
    return super.preset(params)
  }

  voiceAllocate() {
    super.voiceAllocate()
    for(const v of this.voices) {
      v.atlasFilters=Array.from({length:4},filter)
      v.atlasEnv=new ADSR()
      v.atlasLfos=Array.from({length:3},lfoState)
      v.atlasRandom=new RNG()
      v.atlasSources=new Float64Array(13)
      v.atlasMod=new Float64Array(17)
    }
    this.globalLfos=Array.from({length:3},lfoState)
    this.globalMotion=new Float64Array(3)
    this.values=Object.fromEntries(atlasSceneFields.map(([key])=>[key,this.p[key]]))
    this.chorusFx=new PrismaCH3().init(this.fs,this.maxFrames,2)
    this.spaceFx=new PrismaRoom().init(this.fs,this.maxFrames,2)
    this.motionTrace=new Float32Array(96)
    this.automation=null
    this.sceneOverrides=null
    this.routePlan=new Array(atlasRouteKeys.length)
    this.routeCount=0
  }

  voiceReset() {
    super.voiceReset()
    this.mono=false
    this.chorusTail=this.spaceTail=0
    this.orbitAngle=0
    this.x=this.p.orbitX
    this.y=this.p.orbitY
    this.motionAt=0
    this.noteOrder=0
    this.motionTrace.fill(0)
    this.globalMotion.fill(0)
    for(const lfo of this.globalLfos)Object.assign(lfo,lfoState())
    this.chorusFx.reset()
    this.spaceFx.reset()
  }

  process(inputs,outputs,events,automation) {
    this.automation=automation
    this.blockStart=this.frame
    this.routeCount=0
    const hasChanges=events?.some(isParameterEvent)
    for(const keys of atlasRouteKeys) {
      const [source,,amount,enabled]=keys
      if(hasChanges||(this.p[source]||this.target[source]||automation?.[source])&&
         (this.p[amount]||this.target[amount]||automation?.[amount])&&
         (this.p[enabled]||this.target[enabled]||automation?.[enabled]))this.routePlan[this.routeCount++]=keys
    }
    try {return super.process(inputs,outputs,events,automation)}
    finally {this.automation=null}
  }

  legatoEnabled() {return this.p.voiceMode===2}
  allowsVoiceTransition() {return this.p.schemaVersion!==2||this.p.voiceMode===0}
  voiceLimit() {return this.p.schemaVersion===2?Math.min(this.p.voiceCount,64/unisonCount[this.p.unison]):defaultVoiceCount}

  noteOn(e) {
    const p=this.p, v2=p.schemaVersion===2
    if(v2&&p.voiceMode!==0) {
      if(!this.mono) {
        this.heldCount=0
        for(let i=1;i<this.voices.length;i++)if(this.voices[i].active)this.choke(this.voices[i],.005)
      }
      this.mono=true
      super.noteOn(e)
      return
    }
    if(this.mono)this.heldCount=0
    this.mono=false
    const limit=this.voiceLimit()
    let best=this.voices[0]
    for(let i=0;i<limit;i++) {
      const v=this.voices[i]
      if(!v.active){best=v;break}
      const release=v.env.stage===4, released=best.env.stage===4
      const steal=v2
        ?release&&!released||release===released&&(v.level<best.level||v.level===best.level&&v.atlasOrder<best.atlasOrder)
        :v.t>0&&(best.t===0||v.level<best.level)
      if(steal)best=v
    }
    for(let i=limit;i<this.voices.length;i++)if(this.voices[i].active&&!this.voices[i].choke)this.choke(this.voices[i],.005)
    this.startVoice(best,e)
  }

  noteOff(e) {
    if(this.mono)super.noteOff(e)
    else for(const v of this.voices)if(v.active&&v.id===(e.id??e.note??60)){v.env.off();v.fenv.off()}
  }

  setup(v) {
    if(this.p.schemaVersion!==2)return
    this.prepare(v)
    for(let i=0;i<3;i++) {
      const keys=atlasLfoKeys[i], state=v.atlasLfos[i]
      state.phase=this.p[keys[6]]?0:this.globalLfos[i].phase
      state.cycle=NaN
      state.value=0
      if(this.p[keys[6]]&&!this.p[keys[8]]) {
        this.globalLfos[i].phase=0
        this.globalLfos[i].cycle=NaN
      }
    }
    if(!this.p.phaseReset)for(let i=0;i<25;i++)v.phase[i]=v.atlasRandom.next()
  }

  prepare(v) {
    v.atlasOrder=++this.noteOrder
    v.atlasEnv.reset()
    v.atlasEnv.on()
    for(const {first,second} of v.atlasFilters){first.reset();second.reset()}
    v.atlasRandom.reset((this.rng.next()*4294967296)^this.p.noiseSeed)
    v.atlasNoise=0
    v.atlasBias=v.atlasRandom.bipolar()
    v.atlasCount=unisonCount[this.p.unison]
    v.atlasRoute=this.p.filterRoute
    v.atlasModeA=this.p.filterModeA
    v.atlasModeB=this.p.filterModeB
    v.atlasReady=true
    v.atlasDirty=true
  }

  lfo(state,i,rng) {
    const p=this.p, keys=atlasLfoKeys[i]
    const rate=p[keys[2]]?this.bpm/(60*atlasDivisionBeats[p[keys[3]]]):p[keys[1]]
    const x=state.phase+p[keys[4]]/360,phase=wrap(x),cycle=Math.floor(x)
    const shape=p[keys[0]]
    let value
    if(shape===4) {
      if(cycle!==state.cycle)state.held=rng.bipolar()
      value=state.held
    } else if(shape===3)value=phase<.5?1:-1
    else if(shape===2)value=2*phase-1
    else if(shape===1)value=1-4*Math.abs(phase-.5)
    else value=Math.sin(TAU*phase)
    const smooth=p[keys[5]]
    if(Number.isNaN(state.cycle)||!smooth)state.value=value
    else state.value+=(value-state.value)*rate/(rate+this.fs*smooth*.25)
    state.cycle=cycle
    state.phase+=rate/this.fs
    return p[keys[7]]?(state.value+1)*.5:state.value
  }

  orbit() {
    const p=this.p
    let x=p.orbitX,y=p.orbitY
    if(p.orbitEnabled&&p.orbitMode) {
      const a=TAU*this.orbitAngle+TAU*p.orbitPhase/360
      const depth=.5*p.orbitDepth*(.65+.35*p.motion)
      let dx=Math.cos(a),dy=Math.sin(a)
      if(p.orbitPath===1)dy=Math.sin(a*2)
      if(p.orbitPath===2){dx=.7*dx+.3*Math.cos(a*3);dy=.8*Math.sin(a*2)+.2*dy}
      if(p.orbitPath===3){dx=1-4*Math.abs(wrap(a/TAU)-.5);dy=-dx}
      x=clamp(x+depth*dx,0,1)
      y=clamp(y+depth*dy,0,1)
      const rate=p.orbitSync?this.bpm/(60*atlasDivisionBeats[p.orbitDivision]):p.orbitRate
      this.orbitAngle=wrap(this.orbitAngle+rate/this.fs)
    }
    this.x=x
    this.y=y
    // A project lane overrides the scene base for its target during playback.
    for(const [key,a,b,c,d] of atlasSceneFields) {
      const curve=this.automation?.[key]
      const mask=this.sceneOverrides?.[key]
      const overridden=mask?mask[this.frame-this.blockStart]:!!curve
      this.values[key]=p.orbitEnabled&&!overridden
        ?atlasMorph(p[a],p[b],p[c],p[d],x,y,key==='cutoffA'||key==='cutoffB'):p[key]
    }
  }

  modulate(v,envF,envM) {
    const s=v.atlasSources,m=v.atlasMod,p=this.p
    for(let i=0;i<3;i++)s[i+1]=p[atlasLfoKeys[i][8]]?this.lfo(v.atlasLfos[i],i,v.atlasRandom):this.globalMotion[i]
    s[4]=v.env.value
    s[5]=envF
    s[6]=envM
    s[7]=v.velocity
    s[8]=clamp(v.note/127,0,1)
    s[9]=v.atlasBias
    s[10]=this.x
    s[11]=this.y
    s[12]=p.modWheel
    m.fill(0)
    for(let i=0;i<this.routeCount;i++) {
      const [source,destination,amount,enabled,polarity]=this.routePlan[i]
      if(!p[source]||!p[amount]||!p[enabled])continue
      const id=p[source], bipolar=id===9||(id<=3&&!p[atlasLfoKeys[id-1][7]])
      let value=s[id]
      if(p[polarity]===1&&!bipolar)value=2*value-1
      if(p[polarity]===2&&bipolar)value=(value+1)*.5
      m[p[destination]]+=value*p[amount]
    }
    this.chorusMod+=m[15]
    this.spaceMod+=m[16]
    this.activeCount++
  }

  updateFilters(v,envF) {
    const p=this.p,m=v.atlasMod,b=this.values,f=v.atlasFilters
    const warm=-p.warmth*.55
    const a=clamp(b.cutoffA*2**clamp(b.envDepthA*envF+p.keyTrackA*(v.note-60)/12+3*m[0]+warm,-12,12),20,this.fs*.45)
    const cutoffB=clamp(b.cutoffB*2**clamp(p.envDepthB*envF+p.keyTrackB*(v.note-60)/12+3*m[1]+warm*.5,-12,12),20,this.fs*.45)
    const qA=clamp(p.resonanceA+5*m[2],.5,12),qB=clamp(p.resonanceB+5*m[3],.5,12)
    setFilter(f[0],this.fs,a,qA);setFilter(f[1],this.fs,a,qA)
    setFilter(f[2],this.fs,cutoffB,qB);setFilter(f[3],this.fs,cutoffB,qB)
    v.atlasDirty=false
  }

  filterSample(v,a,b,channel,mixB) {
    const p=this.p, f=v.atlasFilters
    const x=v.atlasRoute===2?a:a+b
    const outA=lerp(x,nextFilter(f[channel],this.driveA>1?Math.tanh(this.driveA*x):x,v.atlasModeA),p.filterMixA)
    const y=v.atlasRoute===0?outA:v.atlasRoute===1?x:b
    if(mixB===0)return v.atlasRoute===2?outA+b:outA
    const outB=nextFilter(f[channel+2],this.driveB>1?Math.tanh(this.driveB*y):y,v.atlasModeB)
    if(v.atlasRoute===2)return outA+lerp(y,outB,mixB)
    return lerp(outA,outB,mixB)
  }

  texture(v,frequency,color) {
    const p=this.p
    if(p.textureMode===2) {
      const input=v.atlasRandom.bipolar()
      // One pole with a bounded coefficient, swept from dark to bright.
      v.atlasNoise+=(input-v.atlasNoise)*(.014+.79*color*color)
      return v.atlasNoise
    }
    const phase=this.phase(v,24,frequency)
    if(p.textureMode===0)return Math.sin(TAU*phase)
    let sum=0,norm=0
    for(let i=0;i<organGains.length;i++) {
      const n=i+1,g=organGains[i]*(i===0?1:lerp(.24,1,color))
      sum+=Math.sin(TAU*phase*n)*g*clamp((this.fs*.45-frequency*n)/(this.fs*.07),0,1)
      norm+=g
    }
    return sum/norm
  }

  v2Voice(v) {
    const p=this.p,b=this.values,m=v.atlasMod
    if(!v.atlasReady)this.prepare(v)
    if(v.env.stage===4)v.atlasEnv.off()
    const envF=atlasEnvelope(v.fenv,p.filterAttack,p.filterDecay,p.filterSustain,p.filterRelease,this.fs,p.filterCurve,p.filterLoop)
    const modEnv=atlasEnvelope(v.atlasEnv,p.modAttack,p.modDecay,p.modSustain,p.modRelease,this.fs,p.modCurve,p.modLoop)
    this.modulate(v,envF,modEnv)
    if(v.atlasDirty||(this.frame&15)===0)this.updateFilters(v,envF)
    const frequency=hz(v.note+clamp(m[5],-1,1)*2)
    const count=v.atlasCount
    const width=clamp(b.spread*p.width,0,1), detune=clamp(p.unisonDetune+m[11]*35,0,50)
    const drift=clamp(b.analogDrift+m[13],0,1)*12
    const oscA=frequency*2**(p.octaveA+p.semiA/12+p.fineA/1200)
    const oscB=frequency*2**(p.octaveB+p.semiB/12+p.fineB/1200)
    const pwA=clamp(p.pulseWidthA+.4*m[6],.05,.95),pwB=clamp(p.pulseWidthB+.4*m[7],.05,.95)
    const levelA=clamp(b.levelA+m[8],0,1), levelB=clamp(b.levelB+m[9],0,1)
    const levelC=clamp(b.levelC+.12*p.air+m[10],0,1)
    const color=clamp(b.textureColor+.28*p.air+m[14],0,1)
    let aL=0,aR=0,bL=0,bR=0
    for(let i=0;i<count;i++) {
      const spread=count===1?0:2*i/(count-1)-1
      const offset=drift*Math.sin(TAU*(v.t*(.11+i*.057)+v.atlasBias*.5+i*.17))
      const shift=2**((spread*detune+offset)/1200), pan=spread*width
      const fA=Math.min(this.fs*.45,oscA*shift),fB=Math.min(this.fs*.45,oscB/shift)
      const a=pulseWave(this.phase(v,i,fA),fA/this.fs,shapes[p.shapeA],pwA)
      const b=pulseWave(this.phase(v,8+i,fB),fB/this.fs,shapes[p.shapeB],pwB)
      aL+=a*(1-pan);aR+=a*(1+pan)
      bL+=b*(1+pan);bR+=b*(1-pan)
    }
    const scale=1/Math.max(1,levelA+levelB+levelC)
    const aGain=scale*levelA/count, bGain=scale*levelB/count
    const c=levelC?this.texture(v,frequency*2**(p.octaveC+p.fineC/1200),color)*levelC*scale:0
    const mixB=clamp(p.filterMixB+m[4],0,1)
    const l=this.filterSample(v,aL*aGain,bL*bGain+c,0,mixB)
    const r=this.filterSample(v,aR*aGain,bR*bGain+c,1,mixB)
    const env=atlasEnvelope(v.env,p.attack,p.decay,p.sustain,p.release,this.fs,p.ampCurve,p.ampLoop)
    if(!v.env.stage)v.active=false
    const velocity=v.velocity?lerp(1,v.velocity,p.velocityDepth)/v.velocity:0
    const gain=.54*env*velocity
    const pan=clamp(m[12],-1,1)
    const left=l*Math.min(1,1-pan),right=r*Math.min(1,1+pan)
    v.side=(right-left)*.5*gain
    return (left+right)*.5*gain
  }

  tick() {
    const p=this.p
    if(p.schemaVersion!==2){super.tick();return}
    this.orbit()
    this.driveA=db(p.driveA+p.warmth*2)
    this.driveB=db(p.driveB)
    for(let i=0;i<3;i++)this.globalMotion[i]=this.lfo(this.globalLfos[i],i,this.rng)
    this.activeCount=this.chorusMod=this.spaceMod=0
    super.tick()
    const count=this.activeCount||1
    const chorus=clamp(p.chorus+this.chorusMod/count,0,1)
    if(chorus>1e-5)this.chorusTail=Math.ceil(this.fs*.03)
    if(this.chorusTail>0) {
      const fx=this.chorusFx
      fx.p.mix=chorus
      fx.p.rate=p.chorusRate
      fx.p.depth=p.chorusDepth
      fx.p.spread=p.width*.48
      fx.tick(this.l,this.r)
      this.l=fx.l;this.r=fx.r
      this.chorusTail--
    }
    const space=clamp(p.space+this.spaceMod/count,0,1)
    if(space>1e-5)this.spaceTail=Math.ceil(this.fs*16)
    if(this.spaceTail>0) {
      const fx=this.spaceFx
      fx.p.mix=space
      fx.p.decay=p.spaceDecay
      fx.p.damping=p.spaceDamping
      fx.p.preDelay=p.spacePreDelay
      fx.tick(this.l,this.r)
      this.l=fx.l;this.r=fx.r
      this.spaceTail--
    }
    if((this.frame&7)===0) {
      this.motionTrace[this.motionAt]=this.globalMotion[0]
      this.motionAt=(this.motionAt+1)%this.motionTrace.length
    }
  }

  voice(v) {
    if(this.p.schemaVersion===2)return this.v2Voice(v)
    v.side=0
    v.atlasReady=false
    const p=this.p,f=hz(v.note),f1=f*Math.pow(2,-p.detune/1200),f2=f*Math.pow(2,p.octave2+p.detune/1200)
    const raw=osc(this.phase(v,0,f1),f1/this.fs,p.shape1)*(1-p.mix)+osc(this.phase(v,1,f2),f2/this.fs,p.shape2)*p.mix
    const fe=v.fenv.next(p.filterAttack,p.filterDecay,p.filterSustain,p.filterRelease,this.fs)
    const fc=clamp(p.cutoff*Math.pow(2,p.envDepth*fe+p.lfoDepth*Math.sin(2*Math.PI*v.t*p.lfoRate)),20,this.fs*.44)
    if((this.frame&15)===0||v.t===0)v.f1.set('lp',this.fs,fc,p.resonance)
    const a=v.env.next(p.attack,p.decay,p.sustain,p.release,this.fs);if(!v.env.stage)v.active=false
    return .7*v.f1.next(raw)*a
  }
}
