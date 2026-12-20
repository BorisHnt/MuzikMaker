import {DrumEngine,P,expEnv,TAU} from '../core.js';
const N=12;
export default class AureoleC9 extends DrumEngine {
  constructor(){super('aureole-c9',{size:P(1,.5,2,'ratio'),brightness:P(.65,0,1),decay:P(.75,.15,1.2,'s'),noise:P(.3,0,1),attack:P(.15,0,1)},12);}
  setup(v){for(let i=0;i<N;i++){v.data[i]=450*Math.pow(14000/450,i/(N-1))*(1+.06*this.rng.bipolar());v.phase[i]=this.rng.next();}}
  voice(v){const p=this.p,t=v.t;let sum=0;for(let i=0;i<N;i++){const f=v.data[i]/p.size;if(f>=this.fs*.44)continue;
    const k=i/(N-1),tau=p.decay*(1-.65*k);sum+=Math.sin(TAU*this.phase(v,i,f))*expEnv(t,tau)*Math.pow(.38+.6*p.brightness,k*3);}
    const n=v.high.high(this.rng.bipolar(),3000+5000*p.brightness,this.fs);
    if(t>7*p.decay)v.active=false;
    return .38*(sum/Math.sqrt(N)+p.noise*n*expEnv(t,p.decay*.7)+p.attack*n*expEnv(t,.008))*Math.min(1,t/.002);}
}
