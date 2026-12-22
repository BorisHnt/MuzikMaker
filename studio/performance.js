// A sampled wall-clock profiler. No fabricated timings when the worklet clock is unavailable.
export class RenderProfiler {
  constructor(rate,clock=globalThis.performance?.now?.bind(globalThis.performance)) {
    this.rate=rate;this.clock=clock;this.enabled=false;this.reset()
  }
  reset(){this.blocks=0;this.samples=0;this.total=0;this.max=0;this.over=0;this.units=new Map()}
  begin(){
    this.measuring=!!(this.enabled&&this.clock&&this.blocks++%8===0)
    if(this.measuring)this.start=this.clock()
    return this.measuring
  }
  time(){return this.measuring?this.clock():0}
  mark(id,track,type,start){
    if(!this.measuring)return
    let row=this.units.get(id)
    if(!row)this.units.set(id,row={id,track,type,ms:0})
    row.ms+=Math.max(0,this.clock()-start)
  }
  end(){
    if(!this.measuring)return
    const ms=Math.max(0,this.clock()-this.start)
    this.total+=ms;this.max=Math.max(this.max,ms);this.samples++
    if(ms>128000/this.rate)this.over++
    this.measuring=false
  }
  report(){
    if(!this.enabled)return null
    if(!this.clock)return {available:false}
    if(!this.samples)return null
    const budget=128000/this.rate, count=this.samples
    const report={available:true,samples:count,averageMs:this.total/count,peakMs:this.max,
      load:this.total/count/budget*100,overBudget:this.over,
      units:[...this.units.values()].map(row=>({...row,ms:row.ms/count,load:row.ms/count/budget*100}))}
    this.reset()
    return report
  }
}
