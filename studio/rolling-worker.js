import { Engine } from './engine.js'
import { RenderProfiler } from './performance.js'

export class RollingProducer {
  constructor(send){this.send=send;this.generation=0;this.engine=null;this.block=[new Float32Array(128),new Float32Array(128)]}
  handle(data){
    try {
      if(data.type==='start'){
        this.generation=data.generation
        const e=this.engine=new Engine(data.rate)
        e.profiler=new RenderProfiler(data.rate)
        e.profiler.enabled=!!data.options?.profile
        e.sleepEnabled=!!data.options?.sleep
        e.update(data.project)
        if(data.frame){
          e.seek(Math.floor(data.frame/e.duration));e.frame=data.frame
        }
        this.nextReport=0
      } else if(data.generation===this.generation&&data.type==='stop')this.engine=null
      else if(data.generation===this.generation&&data.type==='need'&&this.engine){
        const e=this.engine,n=data.frames
        if(!Number.isInteger(n)||n<128||n>1024||n%128)throw Error('Invalid render request')
        const left=new Float32Array(n),right=new Float32Array(n)
        for(let i=0;i<n;i+=128){
          e.render(this.block,true);left.set(this.block[0],i);right.set(this.block[1],i)
        }
        let profile
        if(e.frame>=this.nextReport){this.nextReport=e.frame+e.rate/2;profile=e.profiler.report()}
        this.send({type:'pcm',generation:this.generation,left,right,profile,sleeping:[...e.tracks.values()].filter(row=>row.sleeping).length},[left.buffer,right.buffer])
      }
    }catch(error){this.engine=null;this.send({type:'error',generation:data.generation,message:String(error.message||error)})}
  }
}
if(typeof self!=='undefined')self.onmessage=({data})=>{
  if(!data.port)return
  const port=data.port, producer=new RollingProducer((msg,transfer=[])=>port.postMessage(msg,transfer))
  port.onmessage=({data})=>producer.handle(data)
  port.start?.()
}
