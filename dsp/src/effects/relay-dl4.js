import {Effect,P,D,DelayLine,OnePole,lerp,clamp} from '../core.js';
export default class RelayDL4 extends Effect{
  constructor(){super('relay-dl4',{sync:D(1,0,1,['free','sync']),bpm:P(120,30,300,'BPM'),division:P(.75,.0625,4,'beat'),time:P(.375,.001,4,'s',0,.04),feedback:P(.35,0,.95),tone:P(5000,100,20000,'Hz'),mix:P(.25,0,1),pingPong:P(0,0,1)});}
  allocate(){this.lines=[new DelayLine(8*this.fs),new DelayLine(8*this.fs)];this.f=[new OnePole(),new OnePole()];this.tailFrames=Math.ceil(8*this.fs*135);}
  resetState(){for(const x of [...this.lines,...this.f])x.reset();this.delay=(this.p.sync?60/this.p.bpm*this.p.division:this.p.time)*this.fs;}
  tick(l,r){const p=this.p,d=clamp((p.sync?60/p.bpm*p.division:p.time)*this.fs,1,8*this.fs);this.delay+=clamp(d-this.delay,-.5,.5);
    const a=this.lines[0].read(this.delay),b=this.lines[1].read(this.delay);const fa=this.f[0].low(a,p.tone,this.fs),fb=this.f[1].low(b,p.tone,this.fs);
    this.lines[0].write(l+p.feedback*lerp(fa,fb,p.pingPong));this.lines[1].write(r+p.feedback*lerp(fb,fa,p.pingPong));this.l=lerp(l,a,p.mix);this.r=lerp(r,b,p.mix);}
}
