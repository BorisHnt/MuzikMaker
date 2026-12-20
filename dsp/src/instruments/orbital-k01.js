import {DrumEngine,P,expEnv,TAU,db} from '../core.js';
export default class OrbitalK01 extends DrumEngine {
  constructor(){super('orbital-k01',{tune:P(52,30,100,'Hz'),sweep:P(115,0,240,'Hz'),pitchDecay:P(.026,.005,.1,'s'),decay:P(.19,.02,.8,'s'),click:P(.12,0,.8),drive:P(0,0,24,'dB'),attack:P(.0005,0,.01,'s')},4);}
  noteOn(e){for(const v of this.voices)if(v.active)this.choke(v,.003);super.noteOn(e);}
  voice(v){const p=this.p,t=v.t;const f=p.tune+p.sweep*expEnv(t,p.pitchDecay);
    const body=Math.sin(TAU*this.phase(v,0,f))*expEnv(t,p.decay)*(p.attack?Math.min(1,t/p.attack):1);
    const click=p.click*v.high.high(this.rng.bipolar(),2000,this.fs)*expEnv(t,.003);
    if(t>7*p.decay+.01)v.active=false;
    const s=body+click;return p.drive<.001?s:Math.tanh(db(p.drive)*s);}
}
