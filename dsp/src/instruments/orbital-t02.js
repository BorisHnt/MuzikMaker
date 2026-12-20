import {DrumEngine,P,expEnv,TAU} from '../core.js';
const ratios=[1,1.51,2.08],weights=[1,.4,.18],taus=[.23,.135,.08];
export default class OrbitalT02 extends DrumEngine {
  constructor(){super('orbital-t02',{tune:P(125,45,300,'Hz'),tension:P(1,.75,1.5,'ratio'),pitchDrop:P(.15,0,.7),pitchDecay:P(.035,.005,.2,'s'),damping:P(1,.2,3,'ratio'),attack:P(.12,0,.7)},8);}
  voice(v){let s=0;const p=this.p,t=v.t;const f=p.tune*p.tension*(1+p.pitchDrop*expEnv(t,p.pitchDecay));
    for(let i=0;i<3;i++)s+=weights[i]*Math.sin(TAU*this.phase(v,i,f*ratios[i]))*expEnv(t,taus[i]/p.damping);
    if(t>7*taus[0]/p.damping)v.active=false;
    return .8*(s*Math.min(1,t/.0008)+p.attack*v.high.high(this.rng.bipolar(),1500,this.fs)*expEnv(t,.003));}
}
