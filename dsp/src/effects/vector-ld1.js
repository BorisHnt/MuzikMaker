import {Effect,P,db,ampDb,smoothCoef} from '../core.js';
// Sample-peak lookahead limiter. Fixed technical delay, stereo-linked monotone max queue.
export default class VectorLD1 extends Effect{
  constructor(){super('vector-ld1',{ceiling:P(-1,-18,0,'dB'),gain:P(0,-24,24,'dB'),release:P(.08,.005,1,'s')});}
  allocate(){this.latencyFrames=Math.max(1,Math.round(.003*this.fs));this.tailFrames=this.latencyFrames;const n=this.latencyFrames+2;this.bufL=new Float32Array(n);this.bufR=new Float32Array(n);this.qI=new Float64Array(n);this.qV=new Float64Array(n);}
  resetState(){this.bufL.fill(0);this.bufR.fill(0);this.head=this.count=this.pos=0;this.gainState=1;this.reductionDb=0;}
  tick(l,r){const L=this.latencyFrames,cap=this.qI.length,idx=this.frame,g=db(this.p.gain),ceiling=db(this.p.ceiling);
    const pos=this.pos,read=(pos-L+cap)%cap;this.dryL=this.bufL[read];this.dryR=this.bufR[read];
    this.bufL[pos]=l;this.bufR[pos]=r;this.pos=(pos+1)%cap;
    // Max of unscaled peaks across inclusive window [frame-L,frame].
    const peak=Math.max(Math.abs(l),Math.abs(r));
    while(this.count&&this.qI[this.head]<idx-L){this.head=(this.head+1)%cap;this.count--;}
    while(this.count&&this.qV[(this.head+this.count-1)%cap]<=peak)this.count--;
    const tail=(this.head+this.count)%cap;this.qI[tail]=idx;this.qV[tail]=peak;this.count++;
    const max=this.qV[this.head]*g,target=Math.min(1,ceiling/Math.max(max,1e-12));
    this.gainState=target<this.gainState?target:target+smoothCoef(this.fs,this.p.release)*(this.gainState-target);
    this.reductionDb=-ampDb(this.gainState);
    this.l=this.dryL*g*this.gainState;this.r=this.dryR*g*this.gainState;}
}
