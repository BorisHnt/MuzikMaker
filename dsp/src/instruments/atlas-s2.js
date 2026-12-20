import {VoiceEngine,P,D,hz,osc,clamp} from '../core.js';
export default class AtlasS2 extends VoiceEngine{
  constructor(){super('atlas-s2',{shape1:D(1,0,3,['sine','saw','square','triangle']),shape2:D(2,0,3,['sine','saw','square','triangle']),mix:P(.5,0,1),detune:P(5,0,50,'cent'),octave2:D(0,-2,2,['-2','-1','0','+1','+2']),cutoff:P(800,20,16000,'Hz'),resonance:P(.8,.3,14,'Q'),envDepth:P(2,-3,6,'oct'),attack:P(.01,0,3,'s'),decay:P(.18,.005,4,'s'),sustain:P(.65,0,1),release:P(.25,.005,5,'s'),filterAttack:P(.01,0,3,'s'),filterDecay:P(.18,.005,4,'s'),filterSustain:P(.2,0,1),filterRelease:P(.25,.005,5,'s'),lfoRate:P(.3,.01,20,'Hz'),lfoDepth:P(0,0,3,'oct')},8);}
  voice(v){const p=this.p,f=hz(v.note),f1=f*Math.pow(2,-p.detune/1200),f2=f*Math.pow(2,p.octave2+p.detune/1200);
    const raw=osc(this.phase(v,0,f1),f1/this.fs,p.shape1)*(1-p.mix)+osc(this.phase(v,1,f2),f2/this.fs,p.shape2)*p.mix;
    const fe=v.fenv.next(p.filterAttack,p.filterDecay,p.filterSustain,p.filterRelease,this.fs);
    const fc=clamp(p.cutoff*Math.pow(2,p.envDepth*fe+p.lfoDepth*Math.sin(2*Math.PI*v.t*p.lfoRate)),20,this.fs*.44);
    if((this.frame&15)===0||v.t===0)v.f1.set('lp',this.fs,fc,p.resonance);
    const a=v.env.next(p.attack,p.decay,p.sustain,p.release,this.fs);if(!v.env.stage)v.active=false;
    return .7*v.f1.next(raw)*a;}
}
