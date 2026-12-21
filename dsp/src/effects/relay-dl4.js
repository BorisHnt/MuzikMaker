import { Biquad, DCBlock, DelayLine, Effect, OnePole, TAU, clamp, db, lerp, smoothCoef } from '../core.js'
import { relayAliases, relayBpm, relayCross, relayLegacyPatch, relayLfoShape, relayParameters, relaySeconds } from './relay-parameters.js'

const resonant=Math.SQRT1_2
const toFrames=(seconds,rate)=>Math.round(seconds*rate)
const feedbackLimit=x=>{
  const peak=Math.abs(x)
  if(peak<=.8)return x
  const excess=peak-.8
  return Math.sign(x)*(.8+.4*excess/(.4+excess))
}

// Monotone cubic interpolation bounds the output by the adjacent samples,
// including during modulation inside a feedback loop.
const slope=(a,b)=>a*b<=0?0:Math.sign(a)*Math.min(Math.abs(a),Math.abs(b))
class RelayLine extends DelayLine {
  cubic(delay) {
    if(delay<2)return this.read(delay)
    const size=this.buf.length,p=this.pos-delay+(this.pos<delay?size:0)
    const i=Math.floor(p),j=(i+1)%size,t=p-i
    const a=this.buf[i],b=this.buf[j],d=b-a
    const m0=slope(a-this.buf[(i+size-1)%size],d),m1=slope(d,this.buf[(j+1)%size]-b)
    return a+t*(m0+t*(3*d-2*m0-m1+t*(m0+m1-2*d)))
  }
}

class ReadHead {
  constructor(rate) {
    this.line=new RelayLine(8*rate)
    this.fadeFrames=toFrames(.032,rate)
    this.jumpFrames=toFrames(.002,rate)
  }

  reset(delay) {
    this.from=this.to=delay
    this.left=0
    this.span=1
  }

  next(delay,mod,mode,hq,min,max) {
    if(!this.left) {
      this.from=this.to
      const diff=delay-this.to
      if(mode===0)this.from=this.to+=clamp(diff,-.5,.5)
      else if(Math.abs(diff)>=.75) {
        this.to=delay
        this.left=this.span=mode===1?this.fadeFrames:this.jumpFrames
      }
    }
    const a=clamp(this.from+mod,min,max)
    const sample=hq?this.line.cubic(a):this.line.read(a)
    if(!this.left)return sample
    const b=clamp(this.to+mod,min,max)
    const next=hq?this.line.cubic(b):this.line.read(b)
    return lerp(sample,next,1-(--this.left)/this.span)
  }
}

const limitHz=rate=>Math.min(20000,rate*.45)
export function setRelayFilters(hp,lp,rate,highpass,lowpass,q) {
  const high=clamp(lowpass,20.2,limitHz(rate))
  hp.set('hp',rate,clamp(highpass,20,high/1.01),q)
  lp.set('lp',rate,high,q)
}

const peakBound=q=>q<=resonant?1:q*q/(1-.25/(q*q))

export default class RelayDL4 extends Effect {
  constructor() {super('relay-dl4',relayParameters)}

  preset(values) {
    const legacy=!Object.hasOwn(values,'schemaVersion')&&Object.keys(relayAliases).some(key=>Object.hasOwn(values,key))
    const patch=legacy?{...relayLegacyPatch(values),...values}:values
    for(const [key,value] of Object.entries(patch))super.setParam(key,value)
    return this
  }

  setParam(key,value) {
    super.setParam(key,value)
    if(Object.hasOwn(relayAliases,key)) {
      const patch=relayLegacyPatch({[key]:this.target[key]})
      for(const [name,value] of Object.entries(patch))super.setParam(name,value)
    }
    return this
  }

  allocate() {
    this.left=new ReadHead(this.fs)
    this.right=new ReadHead(this.fs)
    this.highpass=[new Biquad(),new Biquad()]
    this.lowpass=[new Biquad(),new Biquad()]
    this.legacy=[new OnePole(),new OnePole()]
    this.dc=[new DCBlock(this.fs),new DCBlock(this.fs)]
    this.minDelay=.001*this.fs
    this.maxDelay=8*this.fs
    this.ramp=smoothCoef(this.fs,.012)
    this.coefficientRamp=smoothCoef(this.fs,.014)**16
    this.duckAttack=smoothCoef(this.fs,.010)
    this.tailFrames=Math.ceil(8*this.fs*135)
  }

  setHostBpm(bpm) {
    if(this.hostBpm===bpm)return
    this.hostBpm=bpm
    if(!this.frame)this.resetHeads()
  }

  resetHeads() {
    const bpm=relayBpm(this.p,this.hostBpm)
    this.left.reset(relaySeconds(this.p,0,bpm)*this.fs)
    this.right.reset(relaySeconds(this.p,1,bpm)*this.fs)
  }

  resetState() {
    const p=this.p
    this.resetHeads()
    this.left.line.reset()
    this.right.line.reset()
    for(const filter of [...this.highpass,...this.lowpass,...this.legacy,...this.dc])filter.reset()
    this.phase=this.lfo=this.mod=this.envelope=0
    this.random=this.rng.bipolar()
    this.freeze=p.freeze
    this.tailBypass=p.tails*p.bypass
    this.bypassMix=this.bypassTarget=p.tails?0:p.bypass
    this.cross=relayCross(p)
    this.filterMix=p.filterEnabled
    this.hpHz=p.hpHz
    this.lpHz=p.lpHz
    this.q=p.filterQ
    this.filterPeak=peakBound(this.q)
    this.currentHp=this.currentLp=this.currentQ=0
    this.duckReleaseMs=0
    this.updateFilters()
    this.monitorL=this.monitorR=0
  }

  updateFilters() {
    const p=this.p,ramp=this.coefficientRamp
    this.hpHz=p.hpHz+ramp*(this.hpHz-p.hpHz)
    this.lpHz=p.lpHz+ramp*(this.lpHz-p.lpHz)
    this.q=p.filterQ+ramp*(this.q-p.filterQ)
    const scale=2**(this.lfo*p.lfoFilterDepth)
    const hp=this.hpHz*scale,lp=this.lpHz*scale
    if(Math.abs(hp-this.currentHp)>.01||Math.abs(lp-this.currentLp)>.01||Math.abs(this.q-this.currentQ)>.0001) {
      this.currentHp=hp
      this.currentLp=lp
      this.currentQ=this.q
      this.filterPeak=peakBound(this.q)
      for(let i=0;i<2;i++)setRelayFilters(this.highpass[i],this.lowpass[i],this.fs,hp,lp,this.q)
    }
    if(this.duckReleaseMs!==p.duckReleaseMs) {
      this.duckReleaseMs=p.duckReleaseMs
      this.duckRelease=smoothCoef(this.fs,p.duckReleaseMs/1000)
    }
  }

  modulate(p,bpm) {
    const period=p.lfoSync?60/bpm*p.lfoDivision:1/p.lfoRateHz
    const shape=relayLfoShape(p.lfoShape,this.phase,this.random)
    this.phase+=1/(this.fs*period)
    if(this.phase>=1){this.phase-=1;this.random=this.rng.bipolar()}
    this.lfo=shape+this.ramp*(this.lfo-shape)
    const excursion=this.lfo*p.lfoTimeDepth*.001*this.fs
    this.mod+=clamp(excursion-this.mod,-.25,.25)
  }

  tick(l,r) {
    const p=this.p,rate=this.fs,bpm=relayBpm(p,this.hostBpm)
    this.modulate(p,bpm)
    if((this.frame&15)===0)this.updateFilters()
    this.freeze=p.freeze+this.ramp*(this.freeze-p.freeze)
    this.bypassTarget=p.tails?0:p.bypass
    const tails=p.tails*p.bypass
    this.tailBypass=tails+this.ramp*(this.tailBypass-tails)
    this.filterMix=p.filterEnabled+this.ramp*(this.filterMix-p.filterEnabled)
    const cross=relayCross(p)
    this.cross=p.legacyFilter?cross:cross+this.ramp*(this.cross-cross)

    const dL=relaySeconds(p,0,bpm)*rate,dR=p.link?dL:relaySeconds(p,1,bpm)*rate
    const wetL=this.left.next(dL,this.mod,p.transition,p.hq,this.minDelay,this.maxDelay)
    const wetR=this.right.next(dR,this.mod,p.transition,p.hq,this.minDelay,this.maxDelay)
    const filterMix=this.filterMix*(1-this.freeze*.995)
    const tone=p.lpHz*2**(this.lfo*p.lfoFilterDepth)
    const filteredL=p.legacyFilter?this.legacy[0].low(wetL,tone,rate):this.lowpass[0].next(this.highpass[0].next(wetL))
    const filteredR=p.legacyFilter?this.legacy[1].low(wetR,tone,rate):this.lowpass[1].next(this.highpass[1].next(wetR))
    const dcL=this.dc[0].next(wetL),dcR=this.dc[1].next(wetR)
    const dryLoopL=p.legacyFilter?lerp(wetL,dcL,this.freeze):dcL
    const dryLoopR=p.legacyFilter?lerp(wetR,dcR,this.freeze):dcR
    const loopL=lerp(dryLoopL,filteredL,filterMix)
    const loopR=lerp(dryLoopR,filteredR,filterMix)
    const bound=p.legacyFilter?1:lerp(1,Math.max(1,this.filterPeak),filterMix)
    const feedback=lerp(p.feedback,.998,this.freeze)/bound
    const feedL=feedback*lerp(loopL,loopR,this.cross),feedR=feedback*lerp(loopR,loopL,this.cross)
    const inject=(1-this.freeze)*(1-this.tailBypass)
    const nextL=l*inject+lerp(feedL,feedbackLimit(feedL),this.freeze)
    const nextR=r*inject+lerp(feedR,feedbackLimit(feedR),this.freeze)
    this.left.line.write(Number.isFinite(nextL)?nextL:0)
    this.right.line.write(Number.isFinite(nextR)?nextR:0)

    const peak=Math.max(Math.abs(l),Math.abs(r))
    const envelopeCoef=peak>this.envelope?this.duckAttack:this.duckRelease
    this.envelope=peak+envelopeCoef*(this.envelope-peak)
    const duck=1-p.duck*clamp(this.envelope,0,1)
    const mid=(wetL+wetR)*.5,side=(wetL-wetR)*.5*p.width
    const wL=p.width===1?wetL:mid+side,wR=p.width===1?wetR:mid-side
    const wet=p.mixLaw&&p.mix<1?Math.sin(p.mix*Math.PI/2):p.mix
    const dry=p.mixLaw&&p.mix<1?Math.cos(p.mix*Math.PI/2):1-p.mix
    const output=db(p.outputDb)
    const outL=wL*duck,outR=wR*duck
    this.monitorL=Math.max(Math.abs(outL),this.monitorL)
    this.monitorR=Math.max(Math.abs(outR),this.monitorR)
    const dryGain=lerp(dry*output,1,this.tailBypass),wetGain=wet*output
    this.l=l*dryGain+outL*wetGain
    this.r=r*dryGain+outR*wetGain
  }

  readMonitor() {
    const reading={wetL:this.monitorL,wetR:this.monitorR,lfo:this.lfo,phase:this.phase,
      hpHz:this.currentHp,lpHz:this.currentLp,rate:this.fs}
    this.monitorL=this.monitorR=0
    return reading
  }
}
