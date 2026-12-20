export class Audio {
  async start(project, meter, error) {
    if(this.node && this.context.state==='running')return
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
