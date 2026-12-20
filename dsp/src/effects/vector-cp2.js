import {Effect,P,db,ampDb,smoothCoef} from '../core.js';
export function reductionDb(level,threshold,ratio,knee=0){
  const d=level-threshold,s=1-1/Math.max(1,ratio);
  if(knee<=0)return Math.max(0,d)*s;
  if(d<=-knee/2)return 0;if(d>=knee/2)return d*s;return s*(d+knee/2)**2/(2*knee);
}
export default class VectorCP2 extends Effect{
  constructor(){super('vector-cp2',{threshold:P(-18,-60,0,'dB'),ratio:P(4,1,30,'ratio'),attack:P(.018,.0001,.3,'s'),release:P(.12,.005,2,'s'),knee:P(6,0,24,'dB'),makeup:P(0,-12,24,'dB'),mix:P(1,0,1)});}
  resetState(){this.reductionDb=0;}
  tick(l,r){const p=this.p,x=reductionDb(ampDb(Math.max(Math.abs(l),Math.abs(r))),p.threshold,p.ratio,p.knee);
    this.reductionDb=x+smoothCoef(this.fs,x>this.reductionDb?p.attack:p.release)*(this.reductionDb-x);
    const g=1-p.mix+p.mix*db(p.makeup-this.reductionDb);this.l=l*g;this.r=r*g;}
}
