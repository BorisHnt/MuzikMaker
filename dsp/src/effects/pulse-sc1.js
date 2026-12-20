import {Effect,P,D,ampDb,db,smoothCoef} from '../core.js';
export default class PulseSC1 extends Effect{
  constructor(){super('pulse-sc1',{mode:D(0,0,1,['audio trigger','envelope follower']),threshold:P(-26,-70,0,'dB'),amount:P(9,0,36,'dB'),attack:P(.004,.0005,.15,'s'),hold:P(.028,0,.5,'s'),release:P(.21,.005,2,'s')});}
  resetState(){this.reductionDb=0;this.remain=0;this.above=false;this.fire=false;this.env=0;}
  onEvent(e){if(e.type==='trigger')this.fire=true;else super.onEvent(e);}
  tick(l,r,sl,sr){const p=this.p,level=ampDb(Math.max(Math.abs(sl),Math.abs(sr)));const above=level>=p.threshold;
    if(this.fire||(above&&!this.above)){this.remain=Math.ceil((p.attack+p.hold)*this.fs);this.fire=false;}this.above=above;
    let target;if(p.mode===0){target=this.remain>0?p.amount:0;if(this.remain>0)this.remain--;}
    else target=Math.min(p.amount,Math.max(0,level-p.threshold));
    const a=smoothCoef(this.fs,target>this.reductionDb?p.attack:p.release);this.reductionDb=target+a*(this.reductionDb-target);const gain=db(-this.reductionDb);
    this.l=l*gain;this.r=r*gain; // control signal never enters output
  }
}
