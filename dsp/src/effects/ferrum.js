import {Effect,P,db,lerp,DCBlock,OnePole} from '../core.js';
export default class Ferrum extends Effect {
  constructor(){super('ferrum',{drive:P(12,0,36,'dB'),asymmetry:P(0,-.8,.8),tone:P(6000,200,18000,'Hz'),mix:P(1,0,1),output:P(0,-24,12,'dB')});}
  allocate(){this.dc=[new DCBlock(this.fs),new DCBlock(this.fs)];this.lp=[new OnePole(),new OnePole()];}
  resetState(){for(const d of this.dc)d.reset();for(const d of this.lp)d.reset();}
  wet(x,i){const p=this.p,n=p.asymmetry;return this.lp[i].low(this.dc[i].next(Math.tanh(db(p.drive)*x+n)-Math.tanh(n)),p.tone,this.fs);}
  tick(l,r){const p=this.p,g=db(p.output);this.l=lerp(l,this.wet(l,0),p.mix)*g;this.r=lerp(r,this.wet(r,1),p.mix)*g;}
}
