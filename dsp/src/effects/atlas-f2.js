import {Effect,P,D,Biquad,TAU,lerp,clamp} from '../core.js';
const types=['lp','hp','bp','notch'];
export default class AtlasF2 extends Effect{
  constructor(){super('atlas-f2',{type:D(0,0,3,['lowpass','highpass','bandpass','notch']),cutoff:P(1000,20,18000,'Hz'),resonance:P(.707106781,.15,16,'Q'),rate:P(.3,.01,20,'Hz'),depth:P(0,0,5,'oct'),mix:P(1,0,1)});}
  allocate(){this.banks=Array.from({length:2},()=>[new Biquad(),new Biquad()]);this.weights=new Float64Array(2);}
  resetState(){for(const b of this.banks)for(const f of b)f.reset();this.current=0;this.mode=this.p.type;this.pending=this.mode;this.fade=0;this.phase=0;this.update();}
  update(){const p=this.p,fc=clamp(p.cutoff*Math.pow(2,p.depth*Math.sin(TAU*this.phase)),20,this.fs*.45);
    for(const f of this.banks[this.current])f.set(types[this.mode],this.fs,fc,p.resonance);
    if(this.fade)for(const f of this.banks[1-this.current])f.set(types[this.pending],this.fs,fc,p.resonance);}
  tick(l,r){const p=this.p;if(p.type!==this.mode&&!this.fade){this.pending=p.type;this.fade=this.fadeTotal=Math.max(1,Math.round(.01*this.fs));for(const f of this.banks[1-this.current])f.reset();this.update();}
    if((this.frame&15)===0)this.update();this.phase=(this.phase+p.rate/this.fs)%1;
    let a=this.banks[this.current][0].next(l),b=this.banks[this.current][1].next(r);
    if(this.fade){const f=1-this.fade/this.fadeTotal;a=lerp(a,this.banks[1-this.current][0].next(l),f);b=lerp(b,this.banks[1-this.current][1].next(r),f);if(!--this.fade){this.current=1-this.current;this.mode=this.pending;}}
    this.l=lerp(l,a,p.mix);this.r=lerp(r,b,p.mix);}
}
