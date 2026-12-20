import {Effect,P,DelayLine,OnePole,lerp,clamp} from '../core.js';
const times=[.031,.037,.041,.047];
export default class PrismaRoom extends Effect{
  constructor(){super('prisma-room',{size:P(1,.5,2,'ratio',0,.08),decay:P(1.8,.15,12,'s'),preDelay:P(.018,0,.2,'s',0,.03),damping:P(6000,300,15000,'Hz'),mix:P(.3,0,1)});}
  allocate(){this.pre=[new DelayLine(.21*this.fs),new DelayLine(.21*this.fs)];this.lines=times.map(t=>new DelayLine(t*2.1*this.fs));this.damp=times.map(()=>new OnePole());this.values=new Float64Array(4);this.tailFrames=Math.ceil(16*this.fs);}
  resetState(){for(const d of [...this.pre,...this.lines,...this.damp])d.reset();this.values.fill(0);}
  tick(l,r){const p=this.p,d=p.preDelay*this.fs;const x=d<1?l:this.pre[0].read(d),y=d<1?r:this.pre[1].read(d);
    this.pre[0].write(l);this.pre[1].write(r);
    const v=this.values;
    for(let i=0;i<4;i++)v[i]=this.damp[i].low(this.lines[i].read(times[i]*p.size*this.fs),p.damping,this.fs);
    const a=v[0],b=v[1],c=v[2],e=v[3];
    for(let i=0;i<4;i++){const h=i===0?(a+b+c+e)*.5:i===1?(a-b+c-e)*.5:i===2?(a+b-c-e)*.5:(a-b-c+e)*.5;
      const g=Math.pow(10,-3*times[i]*p.size/p.decay);const inj=i===0?x:i===1?y:i===2?-.7*x:.7*y;this.lines[i].write(clamp(.35*inj+g*h,-8,8));}
    this.l=lerp(l,(a+b-c+e)*.5,p.mix);this.r=lerp(r,(a-b+c+e)*.5,p.mix);}
}
