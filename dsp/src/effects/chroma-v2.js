import { Biquad, D, Effect, P, TAU, db, lerp, smoothCoef } from '../core.js'

export const chromaFrequencies = [26,45,80,120,220,380,620,950,1800,2700,4200,5800,7800,10500,14500,19000]
export const chromaTypes = [
  ['peak','Bell','BELL'],['ls','Low shelf','LS'],['hs','High shelf','HS'],
  ['hp','High pass','HP'],['lp','Low pass','LP'],['notch','Notch','NOTCH'],['bp','Band pass','BP']
]
export const chromaModes = ['Stereo','Left','Right','Mid','Side']
export const chromaRanges = [12,6,24]
export const chromaFFTSizes = [2048,4096,8192]
export const chromaFFTSize = chromaFFTSizes.at(-1)
export const chromaSlopes = [12,24,36,48]
export const chromaCutType = type => type===3||type===4

const display = (value,min,max,labels) => Object.freeze({...D(value,min,max,labels),automatable:false})
const switches = ['Off','On']
const parameters = {
  mode:D(0,0,chromaModes.length-1,chromaModes), output:P(0,-24,24,'dB'),
  solo:D(0,0,16,['Off',...chromaFrequencies.map((_,i)=>'Band '+(i+1))]),
  power:D(1,0,1,switches),
  pre:display(0,0,1,switches),post:display(1,0,1,switches),
  range:display(0,0,chromaRanges.length-1,chromaRanges.map(n=>'± '+n+' dB')),
  fft:display(2,0,chromaFFTSizes.length-1,chromaFFTSizes.map(n=>'FFT '+n)),
  legacyLimits:display(0,0,1,['Current','EQ-5 compatibility'])
}
for(const [i,freq] of chromaFrequencies.entries()) {
  const b=i+1
  parameters['enabled'+b]=D(0,0,1,switches)
  parameters['type'+b]=D(b===1?3:b===14?2:b===16?4:0,0,chromaTypes.length-1,chromaTypes.map(t=>t[1]))
  parameters['freq'+b]=P(freq,20,20000,'Hz',0,0)
  parameters['gain'+b]=P(0,-24,24,'dB',0,.012)
  parameters['q'+b]=P([1,14,16].includes(b)?Math.SQRT1_2:1,.1,30,'Q',0,.012)
  parameters['slope'+b]=D(0,0,3,chromaSlopes.map(s=>s+' dB/oct'))
}

export const chromaPresets = {
  Flat:Object.fromEntries(Object.entries(parameters).filter(([key])=>/\d$/.test(key)||key==='output')
    .map(([key,spec])=>[key,spec.default])),
  'Neutral contour': {
    enabled1:1,enabled4:1,gain4:3.2,q4:.9,enabled6:1,gain6:-4.5,q6:1.8,
    enabled9:1,gain9:2.4,q9:1.15,enabled11:1,gain11:-2.2,q11:5,enabled14:1,gain14:3
  }
}

const newLimits = {frequencyLimit:.49,maxQ:30,shelfQ:true}
const oldLimits = {frequencyLimit:.45,maxQ:24,shelfQ:false}
const shapeOptions = legacy => legacy?oldLimits:newLimits
const sectionCount = (type,slope) => chromaCutType(type)?slope+1:1
const butterworthQ = Array.from({length:4},(_,i)=>Array.from({length:i+1},(_,j)=>
  1/(2*Math.cos(Math.PI*(2*j+1)/(4*(i+1))))))
const sections = () => Array.from({length:4},()=>new Biquad())
const pair = () => [sections(),sections()]

function setCoefficients(filters,rate,type,freq,q,gain,slope,legacy) {
  const count=sectionCount(type,slope)
  for(let i=0;i<count;i++)filters[i].set(chromaTypes[type][0],rate,freq,
    chromaCutType(type)?butterworthQ[slope][i]:q,gain,shapeOptions(legacy))
  return count
}

export function migrateChroma(params) {
  const next={...Object.fromEntries(Object.entries(parameters).map(([key,spec])=>[key,spec.default])),
    bypass:params.bypass,legacyLimits:1}
  for(const [i,type] of [1,0,0,0,2].entries()) {
    const b=i+1
    next['enabled'+b]=1
    next['type'+b]=type
    next['freq'+b]=params['freq'+b]
    next['gain'+b]=params['gain'+b]
    next['q'+b]=params['q'+b]??Math.SQRT1_2
  }
  return next
}

export function chromaResponse(filter,cos,sin) {
  const magnitude=(a,b,c)=>Math.hypot((a+c)*cos+b,(a-c)*sin)
  return 20*Math.log10(Math.max(1e-8,magnitude(filter.b0,filter.b1,filter.b2)/magnitude(1,filter.a1,filter.a2)))
}

function matchCoefficients(to,from) {
  to.b0=from.b0;to.b1=from.b1;to.b2=from.b2;to.a1=from.a1;to.a2=from.a2
}

class ChromaBand {
  constructor(index) {
    this.enabled='enabled'+index
    this.type='type'+index
    this.freq='freq'+index
    this.q='q'+index
    this.gain='gain'+index
    this.slope='slope'+index
    this.filters=pair()
    this.previous=pair()
  }

  update(p,rate,freqSmoothing,reset=false) {
    const type=p[this.type],slope=chromaCutType(type)?p[this.slope]:0,legacy=p.legacyLimits
    const target=p[this.freq],q=p[this.q],gain=p[this.gain]
    const freq=reset||legacy||Math.abs(target-this.currentFreq)<.001?target:
      Math.exp(lerp(Math.log(target),Math.log(this.currentFreq),freqSmoothing))
    const changed=this.currentType!==type||this.currentSlope!==slope
    if(!reset&&!changed&&legacy===this.legacy&&Math.abs(freq-this.currentFreq)<.001&&
      Math.abs(q-this.currentQ)<.00001&&Math.abs(gain-this.currentGain)<.00001)return
    if(changed&&!reset) {
      const pair=this.filters
      this.filters=this.previous
      this.previous=pair
      this.previousCount=this.count
      this.resetFilters(this.filters)
      this.fade=0
    }
    if(reset) {
      this.resetFilters(this.filters)
      this.resetFilters(this.previous)
      this.fade=1
      this.mix=p[this.enabled]
    }
    this.currentType=type
    this.currentSlope=slope
    this.legacy=legacy
    this.currentFreq=freq
    this.currentQ=q
    this.currentGain=gain
    this.count=setCoefficients(this.filters[0],rate,type,freq,q,gain,slope,legacy)
    for(let i=0;i<this.count;i++)matchCoefficients(this.filters[1][i],this.filters[0][i])
  }

  resetFilters(pair) {
    for(const filters of pair)for(const filter of filters)filter.reset()
  }

  process(l,r,enabled,rate) {
    const move=enabled+rate*(this.mix-enabled)
    if(move<.00001) {
      if(this.mix) {
        this.resetFilters(this.filters)
        this.fade=1
      }
      this.mix=0
      this.l=l
      this.r=r
      return
    }
    this.mix=move>.99999?1:move
    let a=l,b=r
    for(let i=0;i<this.count;i++) {
      a=this.filters[0][i].next(a)
      b=this.filters[1][i].next(b)
    }
    if(this.fade<1) {
      this.fade=1+rate*(this.fade-1)
      if(this.fade>.99999)this.fade=1
      let x=l,y=r
      for(let i=0;i<this.previousCount;i++) {
        x=this.previous[0][i].next(x)
        y=this.previous[1][i].next(y)
      }
      a=lerp(x,a,this.fade)
      b=lerp(y,b,this.fade)
    }
    this.l=lerp(l,a,this.mix)
    this.r=lerp(r,b,this.mix)
  }
}

// A stereo filter pair serves L/R and M/S. Apply its difference from dry
// through the projection for the selected channel, keeping both states warm.
const routing = [[1,0,1],[1,0,0],[0,0,1],[.5,.5,.5],[.5,-.5,.5]]
export default class ChromaV2 extends Effect {
  constructor() {super('chroma-v2',parameters)}

  allocate() {
    this.bands=chromaFrequencies.map((_,i)=>new ChromaBand(i+1))
    this.soloFilters=[new Biquad(),new Biquad()]
    this.fadeRate=smoothCoef(this.fs,.004)
    this.freqSmoothing=smoothCoef(this.fs,.012)**16
    this.analysis=null
  }

  resetState() {
    for(const band of this.bands)band.update(this.p,this.fs,this.freqSmoothing,true)
    for(const filter of this.soloFilters)filter.reset()
    this.soloBand=this.p.solo
    this.updateSolo()
    this.soloMix=Number(!!this.p.solo)
    this.powerMix=this.p.power
    this.outGain=db(this.p.output)
    ;[this.ll,this.lr,this.rr]=routing[this.p.mode]
    if(this.analysis) {
      this.analysis.at=this.analysis.count=0
      for(const trace of this.analysis.traces)trace.fill(0)
    }
  }

  updateSolo() {
    if(!this.soloBand)return
    const band=this.soloBand, f=this.soloFilters[0]
    f.set('bp',this.fs,this.bands[band-1].currentFreq,this.p['q'+band],0,shapeOptions(this.p.legacyLimits))
    matchCoefficients(this.soloFilters[1],f)
  }

  tick(l,r) {
    const p=this.p,rate=this.fadeRate
    if((this.frame&15)===0) {
      for(const band of this.bands)band.update(p,this.fs,this.freqSmoothing)
      if(p.solo)this.soloBand=p.solo
      this.updateSolo()
      this.outGain=db(p.output)
    }
    let a=l,b=r
    for(const band of this.bands) {
      band.process(a,b,p[band.enabled],rate)
      a=band.l
      b=band.r
    }
    this.soloMix=Number(!!p.solo)+rate*(this.soloMix-Number(!!p.solo))
    if(this.soloMix>.00001) {
      a=lerp(a,this.soloFilters[0].next(l),this.soloMix)
      b=lerp(b,this.soloFilters[1].next(r),this.soloMix)
    }
    const [ll,lr,rr]=routing[p.mode]
    this.ll=ll+rate*(this.ll-ll)
    this.lr=lr+rate*(this.lr-lr)
    this.rr=rr+rate*(this.rr-rr)
    this.powerMix=p.power+rate*(this.powerMix-p.power)
    const dl=a-l,dr=b-r
    this.l=lerp(l,(l+this.ll*dl+this.lr*dr)*this.outGain,this.powerMix)
    this.r=lerp(r,(r+this.lr*dl+this.rr*dr)*this.outGain,this.powerMix)
  }

  watchSpectrum(on) {
    if(!on)this.analysis=null
    else if(!this.analysis)this.analysis={at:0,count:0,traces:Array.from({length:4},()=>new Float32Array(chromaFFTSize))}
  }

  process(inputs,outputs,events,automation) {
    const analysis=this.analysis,n=outputs[0].length
    // An effect may write in place. Capture the input before calling the DSP.
    if(analysis&&this.target.pre)this.captureSpectrum(inputs?.[0],n,0)
    const result=super.process(inputs,outputs,events,automation)
    if(analysis) {
      if(this.target.post)this.captureSpectrum(outputs,n,2)
      analysis.at=(analysis.at+n)%chromaFFTSize
      analysis.count=Math.min(chromaFFTSize,analysis.count+n)
    }
    return result
  }

  captureSpectrum(bus,n,offset) {
    const {at,traces}=this.analysis
    const l=bus?.[0],r=bus?.[1]??l
    for(let i=0;i<n;i++) {
      const j=(at+i)&(chromaFFTSize-1)
      traces[offset][j]=l?.[i]??0
      traces[offset+1][j]=r?.[i]??0
    }
  }

  spectrum() {
    const a=this.analysis
    const size=chromaFFTSizes[this.target.fft]
    if(!a||a.count<size)return null
    const start=(a.at+chromaFFTSize-size)%chromaFFTSize
    const copy=trace=>{
      const c=new Float32Array(size),first=Math.min(size,chromaFFTSize-start)
      c.set(trace.subarray(start,start+first))
      if(first<size)c.set(trace.subarray(0,size-first),first)
      return c
    }
    return {rate:this.fs,size,pre:this.target.pre?a.traces.slice(0,2).map(copy):null,
      post:this.target.post?a.traces.slice(2).map(copy):null}
  }
}

export function chromaTrace(p,rate) {
  const bands=chromaFrequencies.map((_,i)=>{
    const b=i+1
    if(!p['enabled'+b])return []
    const filters=sections()
    const count=setCoefficients(filters,rate,p['type'+b],p['freq'+b],p['q'+b],p['gain'+b],p['slope'+b],p.legacyLimits)
    return filters.slice(0,count)
  })
  const b=p.solo
  const solo=b?new Biquad():null
  if(solo)solo.set('bp',rate,p['freq'+b],p['q'+b],0,shapeOptions(p.legacyLimits))
  return frequency=>{
    const w=TAU*frequency/rate,c=Math.cos(w),s=Math.sin(w)
    const responses=bands.map(sections=>sections.reduce((db,filter)=>db+chromaResponse(filter,c,s),0))
    const total=p.bypass||!p.power?0:p.output+(solo?chromaResponse(solo,c,s):responses.reduce((sum,n)=>sum+n,0))
    return {bands:responses,total}
  }
}
