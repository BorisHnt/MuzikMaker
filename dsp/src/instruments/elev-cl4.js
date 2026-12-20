import {DrumEngine,P,expEnv,clamp} from '../core.js';
const TIMES=[0,.011,.023,.036];
export default class ElevCL4 extends DrumEngine {
  constructor(){super('elev-cl4',{spread:P(1,0,3,'ratio'),humanize:P(0,0,.002,'s'),tone:P(1100,300,4500,'Hz'),tail:P(.095,.02,.6,'s'),body:P(.85,0,1),air:P(.35,0,1)},8);}
  setup(v){for(let i=0;i<4;i++)v.data[i]=Math.max(0,TIMES[i]*this.p.spread+(i?this.rng.bipolar()*this.p.humanize:0));v.data[4]=Math.max(...v.data.subarray(0,4));}
  voice(v){const p=this.p,t=v.t;let pulse=0;for(let i=0;i<4;i++)pulse+=expEnv(t-v.data[i],.006)*Math.min(1,Math.max(0,(t-v.data[i])/.0005));
    if((Math.floor(t*this.fs)&15)===0)v.f1.set('bp',this.fs,p.tone,.8);
    const n=this.rng.bipolar(),body=v.f1.next(n),tail=v.high.high(n,p.tone*.6,this.fs);
    if(t>v.data[4]+7*p.tail)v.active=false;
    return .65*(p.body*body*clamp(pulse,0,1.8)+p.air*tail*expEnv(t-v.data[4],p.tail));}
}
