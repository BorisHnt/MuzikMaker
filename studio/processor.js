import { MonitorRing } from './audio-monitor-ring.js'
import { Engine } from './engine.js'
import { RenderProfiler } from './performance.js'
import { RollingPlayback } from './rolling-buffer.js'

class Studio extends AudioWorkletProcessor {
  constructor() {
    super()
    this.engine = new Engine(sampleRate)
    this.engine.profiler=new RenderProfiler(sampleRate)
    this.rolling=new RollingPlayback(sampleRate)
    this.performanceOptions={rolling:false,bufferMs:250,profile:false,sleep:false}
    this.nextPerformance=0
    this.rollWait=0
    this.next = 0
    this.awake = false
    this.spectralFrame = false
    this.rackMeters = false
    this.chromaIds=new Set()
    this.chromaUnits=new Map()
    this.nextChroma=0
    this.port.onmessage = ({data}) => {
      if(data.monitor){
        const {id,action,seconds,offset}=data.monitor
        try{
          if(action==='start')this.monitor??=new MonitorRing(sampleRate)
          if(action==='stop')this.monitor=null
          const value=action==='read'?(this.monitor?.read(seconds,offset)??(()=>{throw Error('Start audio monitor first')})()):(this.monitor?.status()??{enabled:false})
          this.port.postMessage({monitorReply:id,value},action==='read'?[value.left.buffer,value.right.buffer]:[])
        }catch(e){this.port.postMessage({monitorReply:id,error:String(e.message||e)})}
        return
      }
      if(data.bufferPort){this.rolling.attach(data.bufferPort);this.rolling.mode='direct'}
      if(data.bufferError||data.bufferDetach){
        this.exitRolling(data.bufferError?'worker unavailable':'direct')
        this.rolling.mode=data.bufferError?'worker unavailable':'direct'
        this.rolling.port?.close();this.rolling.port=null
      }
      if(data.performanceOptions){
        this.exitRolling('direct')
        this.performanceOptions=data.performanceOptions
        this.engine.profiler.enabled=!!data.performanceOptions.profile
        this.engine.profiler.reset()
        this.engine.sleepEnabled=!!data.performanceOptions.sleep
      }
      if(data.project){
        this.exitRolling('live edit')
        this.engine.update(data.project)
      }
      if(data.rackMeters!==undefined)this.rackMeters=data.rackMeters
      if(data.chromaAnalyzer!==undefined)this.chromaIds=new Set(data.chromaAnalyzer)
      if(data.project||data.chromaAnalyzer!==undefined||data.rackMeters!==undefined)this.watchChroma()
      const wasRolling=!!this.rolling.ring
      if(data.seek!==undefined){
        this.monitor?.clear()
        this.exitRolling('direct')
        this.engine.seek(data.seek)
      }
      if(data.play===false||data.live||data.tap||data.buffered===false)this.exitRolling(data.live||data.tap?'live input':'direct')
      const wasPlaying=this.playing
      if(data.play !== undefined) this.playing = data.play
      if(this.playing&&(data.play===true&&!wasPlaying||data.seek!==undefined&&wasRolling)&&
        data.buffered!==false&&this.engine.project?.song&&this.performanceOptions.rolling){
        this.rollWait=0
        this.rolling.start(this.engine.project,this.engine.frame,this.performanceOptions.bufferMs,this.performanceOptions)
      }
      if(data.reset) {
        this.exitRolling('direct')
        this.engine.reset()
        this.awake = false
      }
      if(data.live || data.tap) {
        if(data.live)this.engine.live(data.live.track,data.live.event)
        else this.engine.tap(data.tap,data.velocity)
        this.awake = true
        this.lastSound = currentFrame
      }
      if(this.playing) this.awake = true
      if(data.play===false||data.reset||data.performanceOptions||data.bufferError||data.bufferDetach)
        this.port.postMessage({performanceOnly:true,performance:{...this.rolling.stats(),profile:null,sleeping:0}})
    }
  }
  exitRolling(reason){
    if(!this.rolling.ring)return
    const e=this.engine,frame=this.rolling.frame
    this.rolling.stop(reason)
    e.seek(Math.floor(frame/e.duration))
    e.frame=frame
  }
  watchChroma() {
    const next=new Map()
    if(this.rackMeters&&this.chromaIds.size)for(const row of this.engine.tracks.values()) {
      for(const [id,dsp] of row.units)if(dsp.id==='chroma-v2'&&this.chromaIds.has(id))next.set(id,dsp)
    }
    for(const [id,dsp] of this.chromaUnits)if(next.get(id)!==dsp)dsp.watchSpectrum(false)
    for(const dsp of next.values())dsp.watchSpectrum(true)
    this.chromaUnits=next
  }
  process(inputs,[out]) {
    const e = this.engine
    if(!e.project || !this.awake) return true
    if(out[0].length!==128) throw Error('Unsupported render quantum')
    if(this.rolling.error)this.exitRolling('worker unavailable')
    if(this.rolling.ring){
      const before=this.rolling.ring.count
      this.rolling.render(out)
      this.monitor?.write(out,currentFrame+out[0].length)
      e.frame=this.rolling.frame
      if(this.rolling.mode==='buffering'&&before===this.lastFill)this.rollWait+=out[0].length
      else this.rollWait=0
      this.lastFill=before
      if(this.rollWait>sampleRate*3)this.exitRolling('worker stalled')
      if(currentFrame>=this.next){
        this.next=currentFrame+sampleRate/30
        let peak=0
        for(let i=0;i<out[0].length;i++)peak=Math.max(peak,Math.abs(out[0][i]),Math.abs(out[1][i]))
        const message={position:e.position,elapsed:e.frame/e.duration,levels:{},effects:{},master:peak}
        if(currentFrame>=this.nextPerformance){
          this.nextPerformance=currentFrame+sampleRate/2
          message.performance={...this.rolling.stats(),profile:this.rolling.profile,sleeping:this.rolling.sleeping}
        }
        this.port.postMessage(message)
      }
      return true
    }
    e.render(out,this.playing)
    this.monitor?.write(out,currentFrame+out[0].length)
    if(currentFrame>=this.next) {
      this.next = currentFrame+sampleRate/30
      const levels = {}, effects = {}
      this.spectralFrame=!this.spectralFrame
      for(const [id,row] of e.tracks) {
        levels[id] = row.peak
        for(const [key,dsp] of row.units) {
          if(!this.rackMeters && dsp.id!=='vector-cp2' && dsp.id!=='vector-ld1' && dsp.id!=='dither-bx8')continue
          if(this.rackMeters&&dsp.id==='relay-dl4')effects[key]=dsp.readMonitor()
          if(this.rackMeters&&dsp.id==='nexus-f4'&&dsp.p.schemaVersion===2) {
            const voices=dsp.voices.reduce((n,v)=>n+Number(v.active),0)
            const scope=dsp.scope
            const spectrum=this.spectralFrame?Array.from(scope,(_,i)=>scope[(dsp.scopeAt+i)%scope.length]):null
            const active=dsp.voices.find(v=>v.active)
            const lfo=Array.from(dsp.globalLfoValues,(value,i)=>
              dsp.p['lfo'+(i+1)+'Scope']&&active&&dsp.planCount?active.sources[i+1]:value)
            effects[key]={voices,peak:dsp.peak,rate:sampleRate,spectrum,lfo}
          }
          if(this.rackMeters&&dsp.id==='atlas-s2'&&dsp.p.schemaVersion===2) {
            const voices=dsp.voices.reduce((n,v)=>n+Number(v.active),0)
            const trace=dsp.motionTrace
            const motion=Array.from(trace,(_,i)=>trace[(dsp.motionAt+i)%trace.length])
            effects[key]={voices,x:dsp.x,y:dsp.y,peak:dsp.peak,cutoffA:dsp.values.cutoffA,cutoffB:dsp.values.cutoffB,motion}
          }
          if(this.rackMeters&&dsp.id==='pulse-b1'&&dsp.p.schemaVersion===2) {
            const active=dsp.voices[0].active, start=dsp.scopeAt
            const trace=src=>Array.from(src,(_,i)=>active?src[(start+i)%src.length]:0)
            effects[key]={wave:trace(dsp.scope),motion:trace(dsp.motion),
              cutoff:dsp.cutoff,resonance:dsp.resonance,filterMode:dsp.p.filterMode,
              formant:dsp.formant,peak:dsp.peak}
          }
          if(this.rackMeters&&dsp.id==='morphogen-bz') {
            let morph=0, voices=0
            for(const v of dsp.voices)if(v.active){voices++;morph+=v.data[3]}
            effects[key]={voices,morph:voices?morph/voices:dsp.p.morph}
          }
          if(dsp.id==='vector-cp2'||dsp.id==='vector-ld1'||dsp.id==='dither-bx8') {
            if(this.rackMeters)effects[key]={input:dsp.inputPeak,peak:dsp.displayPeak,reduction:dsp.reductionDb}
            dsp.inputPeak=dsp.displayPeak=0
          }
        }
        row.peak = 0
      }
      const transfer=[]
      if(this.chromaUnits.size&&currentFrame>=this.nextChroma) {
        this.nextChroma=Math.max(currentFrame-sampleRate/15,this.nextChroma)+sampleRate/15
        for(const [id,dsp] of this.chromaUnits) {
          const spectrum=dsp.spectrum()
          if(!spectrum)continue
          effects[id]=spectrum
          for(const trace of spectrum.pre??[])transfer.push(trace.buffer)
          for(const trace of spectrum.post??[])transfer.push(trace.buffer)
        }
      }
      const message={position:e.position,elapsed:e.frame/e.duration,levels,effects,master:e.peak}
      if(currentFrame>=this.nextPerformance){
        this.nextPerformance=currentFrame+sampleRate/2
        message.performance={...this.rolling.stats(),profile:e.profiler?.report(),
          sleeping:[...e.tracks.values()].filter(row=>row.sleeping).length}
      }
      this.port.postMessage(message,transfer)
      if(this.playing || e.peak>0.00001) this.lastSound=currentFrame
      else if(currentFrame-this.lastSound>sampleRate*8) this.awake=false
      e.peak = 0
    }
    return true
  }
}
registerProcessor('muzikmaker',Studio)
