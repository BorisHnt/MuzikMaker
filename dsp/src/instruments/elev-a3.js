import {MonoEngine,P,D,osc,hz,expEnv,db,clamp} from '../core.js';
export default class ElevA3 extends MonoEngine{
  constructor(){super('elev-a3',{shape:D(1,1,2,['saw','square']),tune:P(0,-24,24,'st',1),cutoff:P(280,30,5000,'Hz'),resonance:P(3,.5,14,'Q'),envDepth:P(3,0,6,'oct'),decay:P(.15,.025,1.2,'s'),attack:P(.002,.0005,.1,'s'),release:P(.06,.001,.7,'s'),accent:P(.6,0,1),glide:P(.065,0,.5,'s'),legato:D(0,0,1,['off','on']),drive:P(3,0,18,'dB')});}
  setup(v,e){v.data[0]=e.accent?1:Math.max(0,(v.velocity-.8)*5);}
  legato(v,e){v.data[0]=e.accent?1:0;}
  voice(v){const p=this.p,f=hz(v.note+p.tune);
    const cutoff=clamp(p.cutoff*Math.pow(2,(p.envDepth+.5*p.accent*v.data[0])*expEnv(v.t,p.decay)),20,this.fs*.43);
    if((this.frame&7)===0||v.t===0){v.f1.set('lp',this.fs,cutoff,p.resonance);v.f2.set('lp',this.fs,cutoff,.707);}
    const x=osc(this.phase(v,0,f),f/this.fs,p.shape);const y=v.f2.next(Math.tanh(v.f1.next(x*.72)));
    const a=v.env.next(p.attack,p.decay,.75,p.release,this.fs);if(!v.env.stage)v.active=false;
    return a*Math.tanh(db(p.drive)*y)*(1+(Math.SQRT2-1)*p.accent*v.data[0]);}
}
