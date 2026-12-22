// Request a little more native audio buffering, without adding a delay to the graph.
// Browsers can ignore latencyHint; report the actual values separately.
export const DEFAULT_LATENCY_MS=25
const PROJECT_UPDATE_MS=1000/30
export function requestedLatency(search='') {
  const ms=Number(new URLSearchParams(search).get('audioLatency'))
  return [10,25,40].includes(ms)?ms/1000:DEFAULT_LATENCY_MS/1000
}

export class Audio {
  async start(project, meter, error) {
    if(this.node && this.context.state==='running')return
    if(!this.context) {
      this.latencyHint=requestedLatency(globalThis.location?.search)
      this.context = new AudioContext({latencyHint:this.latencyHint})
      this.ready = this.context.audioWorklet.addModule(new URL('./processor.js',import.meta.url)).then(()=>{
        this.node = new AudioWorkletNode(this.context,'muzikmaker',{
          numberOfInputs:0, numberOfOutputs:1, outputChannelCount:[2]
        })
        this.node.onprocessorerror = () => error('Audio engine stopped. Reload to restart.')
        this.node.port.onmessage = ({data}) => meter(data)
        this.node.connect(this.context.destination)
      })
    }
    await Promise.all([this.context.resume(),this.ready])
    this.flushProject()
    this.node.port.postMessage({project})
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
