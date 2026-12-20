import {DrumEngine,P,expEnv,TAU} from '../core.js';
export default class NightformSN4 extends DrumEngine {
  constructor(){super('nightform-sn4',{tune:P(1,.5,2,'ratio'),body:P(.65,0,1),wire:P(.8,0,1),decay:P(.12,.025,.5,'s'),snap:P(.22,0,1),tone:P(1400,300,4500,'Hz')},8);}
  voice(v){const p=this.p,t=v.t;
    const tonal=Math.sin(TAU*this.phase(v,0,185*p.tune))*expEnv(t,.085)+.45*Math.sin(TAU*this.phase(v,1,315*p.tune))*expEnv(t,.055);
    const n=this.rng.bipolar(),wire=v.low.low(v.high.high(n,p.tone,this.fs),10000,this.fs);
    if(t>7*Math.max(.085,p.decay))v.active=false;
    return .8*(p.body*tonal+p.wire*wire*1.35*expEnv(t,p.decay)+p.snap*n*expEnv(t,.004))*Math.min(1,t/.0007);
  }
}
