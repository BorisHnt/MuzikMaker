// Request a little more native audio buffering, without adding a delay to the graph.
// Browsers can ignore latencyHint; report the actual values separately.
import { readAudioSettings, latencyMs, validLatencyMs } from './settings.js'

export const DEFAULT_LATENCY_MS=25
const PROJECT_UPDATE_MS=1000/30
export function requestedLatency(search='') {
  return latencyMs(readAudioSettings(search))/1000
}

export class Audio {
  constructor(latency) {
    this.preferredMs=validLatencyMs(latency)?latency:latencyMs(readAudioSettings(globalThis.location?.search))
  }

  async start(project, meter, error) {
    if(this.closing)throw Error('Audio is restarting')
    if(this.starting)return this.starting
    if(this.node && this.context.state==='running')return
    this.starting=this.open(project,meter,error)
    try {await this.starting}finally{this.starting=null}
  }

  async open(project, meter, error) {
    try {
      if(!this.context) {
        this.latencyHint=this.preferredMs/1000
        this.context = new AudioContext({latencyHint:this.latencyHint})
        this.ready = this.context.audioWorklet.addModule(new URL('./processor.js',import.meta.url)).then(()=>{
          this.node = new AudioWorkletNode(this.context,'muzikmaker',{
            numberOfInputs:0, numberOfOutputs:1, outputChannelCount:[2]
          })
          this.node.onprocessorerror = () => error('Audio engine stopped. Reload to restart.')
          this.node.port.onmessage = ({data}) => {
            if(data.monitorReply){const pending=this.monitorPending?.get(data.monitorReply);if(pending){this.monitorPending.delete(data.monitorReply);clearTimeout(pending.timer);data.error?pending.reject(Error(data.error)):pending.resolve(data.value)}}
            else meter(data)
          }
          this.node.connect(this.context.destination)
        })
      }
      await Promise.all([this.context.resume(),this.ready])
      this.flushProject()
      this.node.port.postMessage({project})
    } catch(error) {
      // A failed activation must be retryable without a page reload.
      await this.dispose().catch(()=>{})
      throw error
    }
  }

  async dispose() {
    if(this.projectTimer!==undefined)clearTimeout(this.projectTimer)
    this.projectTimer=undefined
    this.pendingProject=undefined
    for(const pending of this.monitorPending?.values()??[]){clearTimeout(pending.timer);pending.reject(Error("Audio restarted"))}
    this.monitorPending?.clear()
    const node=this.node, context=this.context
    this.node=this.context=this.ready=null
    this.monitorEnabled=false
    this.worker?.terminate();this.worker=null;this.performanceConfig=null
    if(node) {
      node.port.onmessage=null
      node.onprocessorerror=null
      node.disconnect()
      node.port.close()
    }
    if(context&&context.state!=='closed')await context.close()
  }

  async setLatency(ms) {
    if(!validLatencyMs(ms))throw RangeError('Latency must be 5–200 ms')
    if(this.closing||this.starting)throw Error('Wait for audio activation to finish')
    if(ms===this.preferredMs)return false
    this.closing=true
    try {
      await this.dispose()
      this.preferredMs=ms
      return true
    } finally {this.closing=false}
  }

  configurePerformance(options) {
    if(!this.node)return
    const signature=JSON.stringify(options)
    if(this.performanceConfig===signature)return
    this.performanceConfig=signature
    this.flushProject()
    this.node.port.postMessage({performanceOptions:options})
    if(!options.rolling){
      this.worker?.terminate();this.worker=null
      // Worklet drops its port when the producer is intentionally disabled.
      this.node.port.postMessage({bufferDetach:true})
      return
    }
    if(this.worker)return
    try {
      const worker=new Worker(new URL('./rolling-worker.js',import.meta.url),{type:'module'})
      const channel=new MessageChannel()
      this.worker=worker
      worker.onerror=()=>{
        if(this.worker!==worker)return
        worker.terminate();this.worker=null;this.performanceConfig=null
        this.node?.port.postMessage({bufferError:true})
      }
      worker.postMessage({port:channel.port1},[channel.port1])
      this.node.port.postMessage({bufferPort:channel.port2},[channel.port2])
    }catch(error){
      this.worker?.terminate();this.worker=null
      this.node.port.postMessage({bufferError:true})
    }
  }

  // Coalesce consecutive full project previews, e.g. a rapidly dragged knob.
  // Never reorder note, seek, transport or other control messages after a preview.
  flushProject() {
    if(this.projectTimer!==undefined)clearTimeout(this.projectTimer)
    this.projectTimer=undefined
    if(this.pendingProject!==undefined) {
      this.node?.port.postMessage({project:this.pendingProject})
      this.pendingProject=undefined
    }
  }

  send(data) {
    if(!this.node)return
    if(data.project && Object.keys(data).length===1) {
      this.pendingProject=data.project
      if(this.projectTimer===undefined)
        this.projectTimer=setTimeout(()=>this.flushProject(),PROJECT_UPDATE_MS)
    } else {
      this.flushProject()
      this.node.port.postMessage(data)
    }
  }

  monitorRequest(action,seconds,offset) {
    if(!this.node||this.context?.state!=='running')throw Error('Enable Audio on first')
    this.monitorPending??=new Map()
    const id=crypto.randomUUID()
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.monitorPending.delete(id);reject(Error('Audio monitor timed out'))},2500)
      this.monitorPending.set(id,{resolve:value=>{if(action!=='read')this.monitorEnabled=!!value.enabled;resolve(value)},reject,timer})
      this.node.port.postMessage({monitor:{id,action,seconds,offset}})
    })
  }

  diagnostics() {
    const c=this.context
    if(!c)return null
    const ms=n=>Number.isFinite(n)?n*1000:null
    // Experimental API: unsupported browsers must report unknown, not zero.
    const stats=c.playbackStats
    return {
      requestedMs:ms(this.latencyHint),baseMs:ms(c.baseLatency),outputMs:ms(c.outputLatency),
      sampleRate:c.sampleRate,underruns:Number.isFinite(stats?.underrunEvents)?stats.underrunEvents:null,
      underrunMs:ms(stats?.underrunDuration)
    }
  }
}
