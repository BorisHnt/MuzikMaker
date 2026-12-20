import {MonoEngine,P,D,osc,hz,db} from '../core.js';
export default class PulseB1 extends MonoEngine{
  constructor(){super('pulse-b1',{shape:D(1,0,3,['sine','saw','square','triangle']),sub:P(-9,-36,0,'dB'),envelope:P(0,0,1),cutoff:P(350,20,6000,'Hz'),resonance:P(.8,.3,12,'Q'),attack:P(.005,0,.2,'s'),decay:P(.12,.01,2,'s'),sustain:P(.7,0,1),release:P(.08,.001,2,'s'),glide:P(.055,0,1,'s'),legato:D(1,0,1,['off','on']),drive:P(0,0,12,'dB')});}
  voice(v){const p=this.p,f=hz(v.note);const raw=osc(this.phase(v,0,f),f/this.fs,p.shape)+db(p.sub)*osc(this.phase(v,1,f*.5),f*.5/this.fs,0);
    if((this.frame&15)===0||v.t===0)v.f1.set('lp',this.fs,p.cutoff*2**(p.envelope*v.env.value*4),p.resonance);
    const a=v.env.next(p.attack,p.decay,p.sustain,p.release,this.fs);if(!v.env.stage)v.active=false;
    const y=v.f1.next(raw);return a*(p.drive<.001?y:Math.tanh(db(p.drive)*y));}
}
