// Fixed-capacity stereo PCM history, independent of the playback buffer.
export class MonitorRing {
  constructor(rate, seconds=30){
    this.rate=rate;this.capacity=Math.ceil(rate*seconds)
    this.left=new Float32Array(this.capacity);this.right=new Float32Array(this.capacity)
    this.clear()
  }
  clear(){this.at=0;this.length=0;this.endFrame=null}
  write(out,endFrame){
    const n=out[0].length
    if(n>this.capacity)return
    const a=Math.min(n,this.capacity-this.at)
    if(a===n){this.left.set(out[0],this.at);this.right.set(out[1],this.at)}
    else{this.left.set(out[0].subarray(0,a),this.at);this.right.set(out[1].subarray(0,a),this.at)}
    if(a<n){this.left.set(out[0].subarray(a),0);this.right.set(out[1].subarray(a),0)}
    this.at=(this.at+n)%this.capacity;this.length=Math.min(this.capacity,this.length+n);this.endFrame=endFrame
  }
  status(){return {enabled:true,availableSeconds:this.length/this.rate,capacitySeconds:this.capacity/this.rate,allocatedBytes:this.left.byteLength+this.right.byteLength}}
  read(seconds,offset=0){
    const skip=Math.round(offset*this.rate)
    const n=Math.min(this.length-skip,Math.round(seconds*this.rate))
    if(n<1)throw Error('No audio captured yet; play or audition first')
    const left=new Float32Array(n),right=new Float32Array(n),from=(this.at-n-skip+this.capacity)%this.capacity,a=Math.min(n,this.capacity-from)
    left.set(this.left.subarray(from,from+a));right.set(this.right.subarray(from,from+a))
    if(a<n){left.set(this.left.subarray(0,n-a),a);right.set(this.right.subarray(0,n-a),a)}
    return {left,right,rate:this.rate,endFrame:this.endFrame-skip}
  }
}
