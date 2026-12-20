import {VoiceEngine,P,D,hz,TAU,clamp} from '../core.js';
const operators={};for(let i=1;i<=4;i++){operators['ratio'+i]=P(i===1?1:i===2?2:i,0.25,16,'ratio');operators['index'+i]=P(i===1?1:i===2?1.5:i===3?.5:0,0,i===1?1:8,i===1?'':'rad');operators['decay'+i]=P(.6,.02,4,'s');}
export default class NexusF4 extends VoiceEngine{
  constructor(){super('nexus-f4',{...operators,algorithm:D(0,0,2,['chain','parallel modulators','two stacks']),feedback:P(0,0,.85),attack:P(.01,0,1,'s'),decay:P(.3,.02,4,'s'),sustain:P(.75,0,1),release:P(.25,.005,4,'s')},8);}
  voice(v){const p=this.p,f=hz(v.note),band=clamp((this.fs*.42/f-1)/18,0,1);
    const a=TAU*this.phase(v,0,f*p.ratio1),b=TAU*this.phase(v,1,f*p.ratio2),c=TAU*this.phase(v,2,f*p.ratio3),d=TAU*this.phase(v,3,f*p.ratio4);
    const i2=p.index2*band*Math.exp(-v.t/p.decay2),i3=p.index3*band*Math.exp(-v.t/p.decay3),i4=p.index4*band*Math.exp(-v.t/p.decay4);
    const op4=Math.sin(d+p.feedback*v.data[0]);v.data[0]=op4;
    let y;if(p.algorithm===0)y=Math.sin(a+i2*Math.sin(b+i3*Math.sin(c+i4*op4)));
    else if(p.algorithm===1)y=Math.sin(a+i2*Math.sin(b)+i3*Math.sin(c)+i4*op4);
    else y=.5*(Math.sin(a+i2*Math.sin(b))+Math.sin(c+i4*op4)*Math.min(1,p.index3));
    const env=v.env.next(p.attack,p.decay,p.sustain,p.release,this.fs);if(!v.env.stage)v.active=false;
    return .6*y*env*Math.min(1,p.index1)*Math.exp(-v.t/(p.decay1*4));}
}
