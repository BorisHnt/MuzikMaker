// Local, bounded diagnostic history. No project content or audio is retained.
const finite=n=>Number.isFinite(n)?n:null
export function performanceSnapshot({now=Date.now(),audio,active,playing,position,settings,performance,performanceAt,heap}){
  const fresh=active&&performance&&now-performanceAt<=2500
  const p=fresh?performance:null
  const profile=p?.profile
  return {timestamp:now,playing,position,audioActive:active,audio,
    settings:{...settings},
    dsp:profile?{available:profile.available,load:finite(profile.load),averageMs:finite(profile.averageMs),
      peakMs:finite(profile.peakMs),overBudget:finite(profile.overBudget),samples:finite(profile.samples),
      sleeping:finite(p.sleeping),units:profile.units??[]}:null,
    rolling:p?{mode:p.mode,fillMs:p.fillMs,targetMs:p.targetMs,underruns:p.underruns,
      underrunMs:p.underrunMs,bufferBytes:finite(p.bufferBytes),queuedBytes:finite(p.queuedBytes)}:null,
    memory:{jsHeapUsedBytes:finite(heap?.usedJSHeapSize),jsHeapTotalBytes:finite(heap?.totalJSHeapSize),
      jsHeapLimitBytes:finite(heap?.jsHeapSizeLimit),scope:'Browser-reported JS heap only; not total RAM or worker heap'}}
}
const compact=sample=>({...sample,dsp:sample.dsp?{...sample.dsp,units:undefined}:null})
export class PerformanceLog {
  constructor(capacity=300){this.capacity=capacity;this.samples=[]}
  append(sample){this.samples.push(compact(sample));if(this.samples.length>this.capacity)this.samples.shift()}
  read(latest,{limit=15,offset=0,include_modules=true}={}){
    if(!Number.isInteger(limit)||limit<1||limit>60)throw Error('limit must be an integer from 1 to 60')
    if(!Number.isInteger(offset)||offset<0||offset>=this.capacity)throw Error('offset must be a nonnegative integer below retentionSamples')
    if(typeof include_modules!=='boolean')throw Error('include_modules must be a boolean')
    return {latest:include_modules?latest:compact(latest),history:this.samples.slice(Math.max(0,this.samples.length-offset-limit),Math.max(0,this.samples.length-offset)),
      sampleIntervalMs:1000,retentionSamples:this.capacity,availableSamples:this.samples.length,offset,
      notes:['DSP load measures processing time relative to the 128-frame deadline, not system CPU utilization.',
      'Enable DSP profiler in Settings for timings. Null means unavailable, disabled or stale.',
      'Rolling memory covers allocated stereo PCM ring only. Browser JavaScript heap is optional; full process/OS RAM and system CPU are not exposed.',
      'History is in-memory and sampling may slow in background tabs.']}
  }
}
