import {Effect,P,Biquad} from '../core.js';
const F=[90,300,1200,4000,10000],T=['ls','peak','peak','peak','hs'],defs={};
for(let i=0;i<5;i++){defs['freq'+(i+1)]=P(F[i],20,20000,'Hz');defs['gain'+(i+1)]=P(0,-24,24,'dB');if(i>0&&i<4)defs['q'+(i+1)]=P(1,.15,16,'Q');}
export default class ChromaEQ5 extends Effect{
  constructor(){super('chroma-eq5',defs);}
  allocate(){this.filters=Array.from({length:2},()=>Array.from({length:5},()=>new Biquad()));}
  resetState(){for(const c of this.filters)for(const b of c)b.reset();this.update();}
  update(){for(let i=0;i<5;i++)for(let ch=0;ch<2;ch++)this.filters[ch][i].set(T[i],this.fs,this.p['freq'+(i+1)],this.p['q'+(i+1)]??.707,this.p['gain'+(i+1)]);}
  tick(l,r){if((this.frame&15)===0)this.update();for(let i=0;i<5;i++){l=this.filters[0][i].next(l);r=this.filters[1][i].next(r);}this.l=l;this.r=r;}
}
