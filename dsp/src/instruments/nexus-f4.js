import { DCBlock, MonoEngine, RNG, TAU, clamp, db, hz, lerp, wrap } from '../core.js'
import { SVF } from '../svf.js'
import { pulseWave } from './pulse-osc.js'
import { compileNexusGraph, graphKeys } from './nexus-graph.js'
import { nexusBeats, nexusLegacy, nexusLfoKeys, nexusOperatorKeys, nexusParameters, nexusRouteKeys } from './nexus-parameters.js'

export const nexusFftSize=1024
const shapes=[0,3,1]
const opEnvState=()=>({stage:1,time:0,value:0,start:0})
const lfoState=()=>({phase:0,value:0,held:0,cycle:NaN})
const isParam=e=>e.type==='param'

function opEnvelope(e,p,dt,releasing) {
  if(!e.stage)return 0
  if(releasing&&e.stage!==5) {
    e.stage=5
    e.time=0
    e.start=e.value
  }
  if(e.stage===4)return e.value=p.Sustain
  const duration=e.stage===1?p.Attack:e.stage===2?p.Hold:e.stage===3?p.Decay:p.Release
  const linear=duration?Math.min(1,(e.time+=dt)/duration):1
  const x=p.Curve?(1-Math.exp(-4*linear))/.9816843611112658:linear
  if(e.stage===1)e.value=lerp(e.start,1,x)
  else if(e.stage===2)e.value=1
  else if(e.stage===3)e.value=lerp(1,p.Sustain,x)
  else e.value=e.start*(1-x)
  if(linear===1) {
    if(e.stage===3&&p.Loop){e.stage=1;e.start=e.value}
    else e.stage=e.stage===5?0:e.stage+1
    e.time=0
  }
  return e.value
}

export default class NexusF4 extends MonoEngine{
  constructor() {
    super('nexus-f4',nexusParameters,16)
    this.bpm=120
    this.graph=compileNexusGraph(this.target)
  }

  preset(params) {
    // Parameter batches replace the graph atomically. Live voices retain their
    // compiled topology until their next attack.
    let topology
    for(const key of graphKeys) {
      if(!Object.hasOwn(params,key))continue
      if(!Number.isFinite(params[key]))throw Error('Invalid parameter '+key)
      const value=this.sanitize(key,params[key])
      if(this.target[key]!==value)(topology??={...this.target})[key]=value
    }
    const graph=topology?compileNexusGraph(topology):this.graph
    if(!Object.hasOwn(params,'schemaVersion')&&
       Object.keys(params).every(key=>key==='level'||Object.hasOwn(nexusLegacy,key)))super.setParam('schemaVersion',1)
    for(const [key,value] of Object.entries(params))super.setParam(key,value)
    this.graph=graph
    return this
  }

  setParam(key,value) {
    if(!graphKeys.has(key))return super.setParam(key,value)
    if(!Number.isFinite(value))throw Error('Invalid parameter '+key)
    const v=this.sanitize(key,value)
    if(v===this.target[key])return this
    const graph=compileNexusGraph({...this.target,[key]:v})
    super.setParam(key,v)
    this.graph=graph
    return this
  }

  voiceAllocate() {
    super.voiceAllocate()
    for(const v of this.voices) {
      v.opEnvelopes=Array.from({length:4},opEnvState)
      v.ratios=new Float64Array(4)
      v.freq=new Float64Array(4)
      v.ops=new Float64Array(4)
      v.prev=new Float64Array(4)
      v.feedback=Array.from({length:4},()=>new DCBlock(this.fs))
      v.mod=new Float64Array(40)
      v.sources=new Float64Array(8)
      v.lfos=Array.from({length:2},lfoState)
      v.noise=new RNG()
      v.filters=[new SVF(),new SVF()]
      v.dc=[new DCBlock(this.fs),new DCBlock(this.fs)]
    }
    this.globalLfos=Array.from({length:2},lfoState)
    this.globalLfoValues=new Float64Array(2)
    this.plan=new Array(nexusRouteKeys.length)
    this.planCount=0
    this.scope=new Float32Array(nexusFftSize)
    this.opParams=Array.from({length:4},()=>({}))
    this.ratioSmoothing=1-Math.exp(-1/(.003*this.fs))
  }

  voiceReset() {
    super.voiceReset()
    this.mono=false
    this.started=0
    this.scopeAt=0
    this.scope.fill(0)
    for(const v of this.voices)v.phase.fill(0)
    for(const lfo of this.globalLfos)Object.assign(lfo,lfoState())
  }

  process(inputs,outputs,events,automation) {
    this.planCount=0
    const changes=events?.some(isParam)
    for(const keys of nexusRouteKeys) {
      const [source,,amount,enabled]=keys
      if(changes||(this.p[source]||this.target[source]||automation?.[source])&&
         (this.p[amount]||this.target[amount]||automation?.[amount])&&
         (this.p[enabled]||this.target[enabled]||automation?.[enabled]))this.plan[this.planCount++]=keys
    }
    return super.process(inputs,outputs,events,automation)
  }

  legatoEnabled() {return this.p.voiceMode===2}
  allowsVoiceTransition() {return this.p.schemaVersion!==2||this.p.voiceMode===0}
  voiceLimit() {return this.p.schemaVersion===2?this.p.voiceCount:8}

  noteOn(e) {
    const p=this.p, modern=p.schemaVersion===2
    if(modern&&p.voiceMode!==0) {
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
      const release=v.env.stage===4,released=best.env.stage===4
      if(modern?release&&!released||release===released&&(v.level<best.level||v.level===best.level&&v.started<best.started):
        v.t>0&&(best.t===0||v.level<best.level))best=v
    }
    for(let i=limit;i<this.voices.length;i++)if(this.voices[i].active&&!this.voices[i].choke)this.choke(this.voices[i],.005)
    this.startVoice(best,e)
  }

  noteOff(e) {
    if(this.mono)super.noteOff(e)
    else for(const v of this.voices)if(v.active&&v.id===(e.id??e.note??60)){v.env.off();v.fenv.off()}
  }

  startVoice(v,event) {
    // Capture accumulator phases before VoiceEngine resets them.
    const a=v.phase[0],b=v.phase[1],c=v.phase[2],d=v.phase[3]
    super.startVoice(v,event)
    if(this.p.schemaVersion!==2)return
    if(!this.p.op1Reset)v.phase[0]=a
    if(!this.p.op2Reset)v.phase[1]=b
    if(!this.p.op3Reset)v.phase[2]=c
    if(!this.p.op4Reset)v.phase[3]=d
  }

  setup(v) {
    if(this.p.schemaVersion!==2){v.nexusReady=false;return}
    this.prepare(v)
    for(let i=0;i<4;i++)v.phase[i]=this.p[nexusOperatorKeys[i].Phase]/360
  }

  prepare(v) {
    v.started=++this.started
    v.graph=this.graph
    v.filterMode=this.p.filterMode
    v.prev.fill(0)
    v.ops.fill(0)
    for(let i=0;i<4;i++) {
      const e=v.opEnvelopes[i]
      e.stage=1
      e.value=e.time=e.start=0
      v.ratios[i]=Math.log(this.p[nexusOperatorKeys[i].Ratio])
      v.feedback[i].reset()
    }
    for(let i=0;i<2;i++) {
      v.filters[i].reset()
      v.dc[i].reset()
      const keys=nexusLfoKeys[i],state=v.lfos[i]
      state.phase=this.p[keys[6]]?0:this.globalLfos[i].phase
      state.cycle=NaN
      if(this.p[keys[6]]&&!this.p[keys[8]]) {
        this.globalLfos[i].phase=0
        this.globalLfos[i].cycle=NaN
      }
    }
    v.noise.reset(this.rng.next()*4294967296)
    v.random=v.noise.bipolar()
    v.nexusReady=true
    v.filterDirty=true
  }

  lfo(state,i,rng) {
    const p=this.p,k=nexusLfoKeys[i]
    const rate=p[k[2]]?this.bpm/(60*nexusBeats[p[k[3]]]):p[k[1]]
    const position=state.phase+p[k[4]]/360,phase=wrap(position),cycle=Math.floor(position)
    const shape=p[k[0]]
    let value
    if(shape===4) {
      if(cycle!==state.cycle)state.held=rng.bipolar()
      value=state.held
    } else if(shape===3)value=phase<.5?1:-1
    else if(shape===2)value=2*phase-1
    else if(shape===1)value=1-4*Math.abs(phase-.5)
    else value=Math.sin(TAU*phase)
    const smooth=p[k[5]]
    if(Number.isNaN(state.cycle)||!smooth)state.value=value
    else state.value+=(value-state.value)*rate/(rate+this.fs*smooth*.25)
    state.cycle=cycle
    state.phase+=rate/this.fs
    return p[k[7]]?(state.value+1)*.5:state.value
  }

  modulation(v) {
    const p=this.p,s=v.sources,m=v.mod
    m.fill(0)
    if(!this.planCount)return
    for(let i=0;i<2;i++)s[i+1]=p[nexusLfoKeys[i][8]]?this.lfo(v.lfos[i],i,v.noise):this.globalLfoValues[i]
    s[3]=v.env.value
    s[4]=v.velocity
    s[5]=p.modWheel
    s[6]=clamp(v.note/127,0,1)
    s[7]=v.random
    for(let i=0;i<this.planCount;i++) {
      const [source,target,amount,enabled]=this.plan[i], sourceId=p[source]
      if(sourceId&&p[enabled])m[p[target]]+=s[sourceId]*p[amount]*(sourceId<=2?.5+p.motion:1)
    }
  }

  networkVoice(v) {
    if(!v.nexusReady)this.prepare(v)
    const p=this.p,rate=this.fs,phaseLimit=rate*.45,m=v.mod,dt=1/rate
    this.modulation(v)
    if(v.note!==v.frequencyNote){v.frequencyNote=v.note;v.noteFrequency=hz(v.note)}
    const noteFrequency=v.noteFrequency
    const keyScale=2**clamp(p.keyScale*(60-v.note)/48,-2,2)
    for(let i=0;i<4;i++) {
      const op=this.opParams[i],column=4+5*i
      const ratio=op.logRatio+clamp(m[column],-1,1)*Math.LN2
      const delta=ratio-v.ratios[i]
      v.ratios[i]=Math.abs(delta)<1e-8?ratio:v.ratios[i]+delta*this.ratioSmoothing
      const fine=op.fineRatio*(m[column+1]?2**(clamp(m[column+1],-1,1)/12):1)
      const frequency=op.Mode?op.Hz:noteFrequency*(v.ratios[i]===op.logRatio?op.Ratio:Math.exp(v.ratios[i]))
      v.freq[i]=clamp(frequency*fine,.1,phaseLimit)
    }
    let left=0,right=0,normal=0
    const vIndex=lerp(1,v.velocity,p.velocityIndex)
    for(const i of v.graph.order) {
      const f=v.freq[i], op=this.opParams[i], column=4+5*i
      let pm=0,fm=0,ring=1
      for(const edge of v.graph.incoming[i]) {
        const {src,delayed,type}=edge,source=delayed?v.prev[src]:v.ops[src]
        const sourceFreq=v.freq[src]
        const headroom=clamp((phaseLimit-f-sourceFreq)/Math.max(1,sourceFreq*3),0,1)
        const amount=p[edge.amount]+m[24+src*4+i]*3
        const color=(1+p.bright*.5+p.metal*Math.abs(v.freq[src]/Math.max(1,f)-1)*.12)
        const returnGain=delayed?clamp(p.returnGain+m[2],0,1):1
        const effective=amount*headroom*vIndex*color*keyScale
        const depth=delayed?clamp(effective,-.85,.85)*returnGain:clamp(effective,-8,8)
        if(type===1)pm+=depth*source
        else if(type===2) {
          let hz=depth*sourceFreq
          if(p[edge.hz]) {
            hz=(p[edge.frequency]+m[24+src*4+i]*sourceFreq)*headroom*vIndex
            if(delayed)hz=clamp(hz,-.85*sourceFreq,.85*sourceFreq)*returnGain
          }
          fm+=hz*source
        } else ring*=lerp(1,Math.sign(depth)*source,clamp(Math.abs(depth),0,1))
      }
      const delta=clamp(f+fm,-phaseLimit,phaseLimit)*dt
      const position=wrap(v.phase[i]+pm/TAU)
      const wave=(op.Shape===0?Math.sin(TAU*position):pulseWave(position,delta,op.Shape))*ring
      v.phase[i]=wrap(v.phase[i]+delta)
      const env=opEnvelope(v.opEnvelopes[i],op,dt,v.env.stage===4)
      v.ops[i]=wave*env*clamp(op.Level+m[column+2],0,1)
      const out=clamp(op.Output+m[column+3],0,1)
      if(!out)continue
      const pan=clamp(op.Pan+m[column+4]+m[3],-1,1)
      left+=v.ops[i]*out*Math.min(1,1-pan)
      right+=v.ops[i]*out*Math.min(1,1+pan)
      normal+=out
    }
    for(const i of v.graph.returns)v.prev[i]=clamp(v.feedback[i].next(v.ops[i]),-1,1)
    const divisor=Math.max(1,normal)
    const dryL=left/divisor,dryR=right/divisor
    const wet=p.wet
    if(wet>0) {
      if(v.filterDirty||(this.frame&15)===0) {
        const cutoff=clamp(p.cutoffHz*2**clamp(p.filterEnvOct*v.env.value+3*m[0]+p.bright,-8,8),20,phaseLimit)
        for(const filter of v.filters)filter.set(rate,cutoff,p.resonanceQ)
        v.filterDirty=false
      }
      const gain=db(clamp(p.drive+12*m[1],0,18)), mode=v.filterMode
      const filterL=v.filters[0],filterR=v.filters[1]
      filterL.next(dryL);filterR.next(dryR)
      const shapeL=mode===0?filterL.low:mode===1?filterL.band:mode===2?filterL.high:filterL.low+filterL.high
      const shapeR=mode===0?filterR.low:mode===1?filterR.band:mode===2?filterR.high:filterR.low+filterR.high
      left=lerp(dryL,v.dc[0].next(gain>1?Math.tanh(shapeL*gain)/Math.sqrt(gain):shapeL),wet)
      right=lerp(dryR,v.dc[1].next(gain>1?Math.tanh(shapeR*gain)/Math.sqrt(gain):shapeR),wet)
    } else {left=dryL;right=dryR}
    const envelope=v.env.next(p.attack,p.decay,p.sustain,p.release,rate)
    if(!v.env.stage)v.active=false
    const velocity=v.velocity?lerp(1,v.velocity,p.velocityDepth)/v.velocity:0
    const amp=envelope*.6*velocity
    v.side=(right-left)*.5*amp
    return (left+right)*.5*amp
  }

  captureOperators() {
    const p=this.p
    for(let i=0;i<4;i++) {
      const o=this.opParams[i],k=nexusOperatorKeys[i]
      if(o.Ratio!==p[k.Ratio]){
        o.Ratio=p[k.Ratio]
        o.logRatio=Math.log(o.Ratio)
      }
      if(o.fine!==p[k.Fine]){
        o.fine=p[k.Fine]
        o.fineRatio=2**(o.fine/1200)
      }
      o.Mode=p[k.Mode]
      o.Hz=p[k.Hz]
      o.Shape=shapes[p[k.Shape]]
      o.Level=p[k.Level]
      o.Output=p[k.Output]
      o.Pan=p[k.Pan]
      o.Attack=p[k.Attack]
      o.Hold=p[k.Hold]
      o.Decay=p[k.Decay]
      o.Sustain=p[k.Sustain]
      o.Release=p[k.Release]
      o.Curve=p[k.Curve]
      o.Loop=p[k.Loop]
    }
  }

  tick() {
    if(this.p.schemaVersion===2) {
      this.captureOperators()
      for(let i=0;i<2;i++)this.globalLfoValues[i]=this.lfo(this.globalLfos[i],i,this.rng)
    }
    super.tick()
    if(this.p.schemaVersion===2) {
      this.scope[this.scopeAt]=(this.l+this.r)*.5
      this.scopeAt=(this.scopeAt+1)&(nexusFftSize-1)
    }
  }

  voice(v) {
    if(this.p.schemaVersion===2)return this.networkVoice(v)
    v.side=0
    v.nexusReady=false
    const p=this.p,f=hz(v.note),band=clamp((this.fs*.42/f-1)/18,0,1)
    const a=TAU*this.phase(v,0,f*p.ratio1),b=TAU*this.phase(v,1,f*p.ratio2),c=TAU*this.phase(v,2,f*p.ratio3),d=TAU*this.phase(v,3,f*p.ratio4)
    const i2=p.index2*band*Math.exp(-v.t/p.decay2),i3=p.index3*band*Math.exp(-v.t/p.decay3),i4=p.index4*band*Math.exp(-v.t/p.decay4)
    const op4=Math.sin(d+p.feedback*v.data[0]);v.data[0]=op4
    let y
    if(p.algorithm===0)y=Math.sin(a+i2*Math.sin(b+i3*Math.sin(c+i4*op4)))
    else if(p.algorithm===1)y=Math.sin(a+i2*Math.sin(b)+i3*Math.sin(c)+i4*op4)
    else y=.5*(Math.sin(a+i2*Math.sin(b))+Math.sin(c+i4*op4)*Math.min(1,p.index3))
    const env=v.env.next(p.attack,p.decay,p.sustain,p.release,this.fs)
    if(!v.env.stage)v.active=false
    return .6*y*env*Math.min(1,p.index1)*Math.exp(-v.t/(p.decay1*4))
  }
}
