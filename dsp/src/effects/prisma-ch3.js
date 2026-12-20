import {Effect,P,DelayLine,TAU,lerp} from '../core.js';
export default class PrismaCH3 extends Effect{
  constructor(){super('prisma-ch3',{rate:P(.35,.03,8,'Hz'),depth:P(.003,0,.012,'s'),spread:P(.25,0,.5,'cycle'),centre:P(.018,.014,.035,'s'),mix:P(.3,0,1)});}
  allocate(){this.lines=[new DelayLine(.06*this.fs),new DelayLine(.06*this.fs)];this.tailFrames=Math.ceil(.06*this.fs);}
  resetState(){for(const d of this.lines)d.reset();this.phase=0;}
  tick(l,r){const p=this.p,d1=(p.centre+p.depth*Math.sin(TAU*this.phase))*this.fs,d2=(p.centre+p.depth*Math.sin(TAU*(this.phase+p.spread)))*this.fs;
    const a=this.lines[0].read(d1),b=this.lines[1].read(d2);this.lines[0].write(l);this.lines[1].write(r);this.phase=(this.phase+p.rate/this.fs)%1;this.l=lerp(l,a,p.mix);this.r=lerp(r,b,p.mix);}
}
