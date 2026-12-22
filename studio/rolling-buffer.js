// Bounded stereo PCM ring. Frames are committed atomically on the receiving thread.
export class StereoRing {
  constructor(capacity){
    this.capacity=capacity;this.left=new Float32Array(capacity);this.right=new Float32Array(capacity)
    this.readAt=this.writeAt=this.count=0
  }
  write(left,right){
    if(left.length!==right.length||left.length>this.capacity-this.count)return false
    for(let i=0;i<left.length;i++){
      this.left[this.writeAt]=left[i];this.right[this.writeAt]=right[i]
      this.writeAt=(this.writeAt+1)%this.capacity
    }
    this.count+=left.length;return true
  }
  read(out){
    const n=out[0].length
    if(this.count<n)return false
    for(let i=0;i<n;i++){
      out[0][i]=this.left[this.readAt];out[1][i]=this.right[this.readAt]
      this.readAt=(this.readAt+1)%this.capacity
    }
    this.count-=n;return true
  }
}
export const rollingFrames=(ms,rate)=>Math.max(128,Math.ceil(ms*rate/128000)*128)
export class RollingPlayback {
  constructor(rate){
    this.rate=rate;this.generation=0;this.mode='direct';this.underruns=0;this.underrunFrames=0
  }
  attach(port){
    this.port?.close();this.port=port
    port.onmessage=({data})=>this.receive(data)
    port.start?.()
  }
  start(project,frame,ms,options){
    if(!this.port)return false
    this.generation++;this.frame=frame;this.mode='buffering';this.error=null
    this.target=rollingFrames(ms,this.rate);this.ring=new StereoRing(this.target)
    this.chunk=Math.min(1024,Math.max(128,Math.floor(this.target/512)*128))
    this.inFlight=0;this.profile=null;this.sleeping=0;this.hasPlayed=false;this.underrunning=false
    this.port.postMessage({type:'start',generation:this.generation,project,frame,rate:this.rate,options})
    this.pump();return true
  }
  pump(){
    if(!this.ring||!this.port||this.inFlight)return
    const space=this.target-this.ring.count
    if(this.mode==='rolling'&&space<this.chunk)return
    const count=Math.min(this.chunk,space)
    if(count<128)return
    this.inFlight=count
    this.port.postMessage({type:'need',generation:this.generation,frames:count})
  }
  receive(data){
    if(data.generation!==this.generation||!this.ring)return
    if(data.type==='error'){this.error=data.message;return}
    if(data.type!=='pcm')return
    const count=this.inFlight
    this.inFlight=0
    if(data.left.length!==count||!this.ring.write(data.left,data.right)){
      this.error='Invalid rolling PCM block';return
    }
    if(data.profile)this.profile=data.profile
    this.sleeping=data.sleeping
    this.pump()
  }
  render(out){
    out[0].fill(0);out[1].fill(0)
    if(!this.ring)return false
    if(this.mode==='buffering'&&this.ring.count>=this.target){this.mode='rolling';this.underrunning=false}
    if(this.mode==='rolling'){
      if(this.ring.read(out)){this.frame+=out[0].length;this.hasPlayed=true;this.pump();return true}
      this.mode='buffering';this.underrunning=true;this.underruns++
    }
    if(this.underrunning)this.underrunFrames+=out[0].length
    this.pump();return false
  }
  stop(reason='direct'){
    if(this.ring)this.port?.postMessage({type:'stop',generation:this.generation})
    this.generation++;this.ring=null;this.inFlight=0;this.mode=reason;this.profile=null;this.error=null
  }
  stats(){return {mode:this.mode,fillMs:this.ring?this.ring.count*1000/this.rate:0,
    targetMs:this.ring?this.target*1000/this.rate:0,bufferBytes:this.ring?this.ring.left.byteLength+this.ring.right.byteLength:0,queuedBytes:this.ring?this.ring.count*8:0,underruns:this.underruns,underrunMs:this.underrunFrames*1000/this.rate}}
}
