import {Effect,P,D,clamp,lerp} from '../core.js';
export default class DitherBX8 extends Effect{
  constructor(){super('dither-bx8',{bits:D(8,1,16),rate:P(12000,100,96000,'Hz'),mix:P(1,0,1),silenceGate:D(1,0,1,['off','on']),dither:P(0,0,1)});}
  resetState(){this.phase=1;this.holdL=this.holdR=0;}
  quant(x){const n=Math.pow(2,this.p.bits)-1;const d=this.p.dither?(this.rng.next()-this.rng.next())*this.p.dither/n:0;return 2*Math.round((clamp(x+d,-1,1)+1)*n/2)/n-1;}
  tick(l,r){if(this.phase>=1-1e-9){this.phase=Math.max(0,this.phase-1);this.holdL=this.p.silenceGate&&l===0?0:this.quant(l);this.holdR=this.p.silenceGate&&r===0?0:this.quant(r);}
    this.phase+=Math.min(1,this.p.rate/this.fs);this.l=lerp(l,this.holdL,this.p.mix);this.r=lerp(r,this.holdR,this.p.mix);}
}
