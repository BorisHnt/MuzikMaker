import { createModule } from '../dsp/src/index.js'

export class Audio {
  async start(project, meter, error) {
    if(!this.context) {
      this.context = new AudioContext({latencyHint:'interactive'})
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
    this.send({project})
  }
  send(data) { this.node?.port.postMessage(data) }
}

// Preview the actual dry hit at a fixed rate, independent of the live graph.
export function scope(canvas,track) {
  const size = 4800
  const dsp = createModule(track.type,{sampleRate:24000,maxFrames:size,params:track.params})
  const signal = new Float32Array(size)
  dsp.process([], [signal], [{type:'trigger',offset:0,velocity:1}])
  const ctx=canvas.getContext('2d')
  const {width:w,height:h}=canvas
  ctx.clearRect(0,0,w,h)
  ctx.strokeStyle=getComputedStyle(canvas).getPropertyValue('--c')
  ctx.lineWidth=1.6
  ctx.beginPath()
  for(let x=0;x<w;x++){
    let lo=1, hi=-1
    for(let i=Math.floor(x*size/w);i<(x+1)*size/w;i++) {
      lo=Math.min(lo,signal[i]); hi=Math.max(hi,signal[i])
    }
    ctx.lineTo(x,h*(.5-lo)); ctx.lineTo(x,h*(.5-hi))
  }
  ctx.stroke()
}
