import {VoiceEngine,P,RNG,TAU,hz,clamp,lerp,wrap,smoothCoef} from '../core.js';
const PARTIALS=32,GRAINS=16;
export function createGenome(seed=1){
  const r=new RNG(seed),spectrum=[];
  for(let i=0;i<PARTIALS;i++)spectrum.push((i===0?1:.2+.8*r.next())/Math.pow(i+1,.65+1.1*r.next()));
  return {version:1,seed:seed>>>0,spectrum,ratio:1+5*r.next(),index:.4+4*r.next(),grainPitch:.5+1.5*r.next()};
}
function cleanGenome(g){if(!g||g.version!==1||!Array.isArray(g.spectrum)||g.spectrum.length!==PARTIALS||!g.spectrum.every(Number.isFinite)||![g.ratio,g.index,g.grainPitch].every(Number.isFinite))throw Error('invalid genome');return {version:1,seed:g.seed>>>0,spectrum:g.spectrum.map(x=>clamp(x,0,1)),ratio:clamp(g.ratio,.25,12),index:clamp(g.index,0,8),grainPitch:clamp(g.grainPitch,.25,4)};}
export function crossGenomes(a,b,seed=1){a=cleanGenome(a);b=cleanGenome(b);const r=new RNG(seed);return {version:1,seed:seed>>>0,spectrum:a.spectrum.map((x,i)=>r.next()<.5?x:b.spectrum[i]),ratio:r.next()<.5?a.ratio:b.ratio,index:r.next()<.5?a.index:b.index,grainPitch:r.next()<.5?a.grainPitch:b.grainPitch};}
export function mutateGenome(g,amount=.2,seed=1){g=cleanGenome(g);const r=new RNG(seed),m=clamp(amount,0,1);return cleanGenome({version:1,seed,spectrum:g.spectrum.map(x=>x+m*.4*r.bipolar()),ratio:g.ratio*Math.pow(2,m*r.bipolar()),index:g.index+m*3*r.bipolar(),grainPitch:g.grainPitch*Math.pow(2,m*r.bipolar())});}
export default class MorphogenBZ extends VoiceEngine{
  constructor(){super('morphogen-bz',{morph:P(.35,0,1),chaos:P(.2,0,1),mutation:P(.1,0,1),density:P(30,0,90,'grains/s'),feedback:P(.1,0,.8),spectral:P(.65,0,1),fm:P(.35,0,1),granular:P(.25,0,1),grainSize:P(.06,.015,.25,'s'),attack:P(.045,.002,3,'s'),decay:P(.35,.02,4,'s'),sustain:P(.75,0,1),release:P(.6,.005,5,'s')},1);this.genomeA=createGenome(73);this.genomeB=createGenome(991);}
  voiceAllocate(){this.grains=Array.from({length:GRAINS},()=>({age:0,life:0,pos:0,step:1}));this.grainSource=new Float32Array(4096);
    for(let i=0;i<this.grainSource.length;i++){const t=TAU*i/this.grainSource.length;this.grainSource[i]=.6*Math.sin(t)+.24*Math.sin(3*t)+.12*Math.sin(7*t)+.04*Math.sin(11*t);}
    this.chaosCoef=smoothCoef(this.fs,.035);}
  setGenomes(a,b){this.genomeA=cleanGenome(a);this.genomeB=cleanGenome(b);return this;}
  // Copies source; invoke on control side before rendering, never in process.
  setGrainSource(array){if(!array||array.length<16||array.length>2e6)throw RangeError('grain source');const b=Float32Array.from(array,x=>Number.isFinite(x)?clamp(x,-1,1):0);this.grainSource=b;return this;}
  voiceReset(){for(const g of this.grains)g.life=0;this.nextGrain=0;}
  setup(v){for(const g of this.grains)g.life=0;this.nextGrain=0;for(let i=0;i<PARTIALS;i++)v.phase[i]=this.rng.next();}
  voice(v){const p=this.p,a=this.genomeA,b=this.genomeB;
    if((this.frame&127)===0)v.data[0]=this.rng.bipolar();v.data[1]=v.data[0]+this.chaosCoef*(v.data[1]-v.data[0]);
    const chaos=v.data[1],m=clamp(p.morph+chaos*p.chaos*.24,0,1),f=hz(v.note+chaos*p.chaos*.15);
    let spectral=0,norm=0;
    for(let i=0;i<PARTIALS;i++){const fr=f*(i+1),weight=lerp(a.spectrum[i],b.spectrum[i],m)*clamp((this.fs*.44-fr)/(this.fs*.06),0,1)*(1+p.mutation*.32*chaos*Math.sin(i*2.39));if(weight<=0)continue;
      spectral+=weight*Math.sin(TAU*this.phase(v,i,fr));norm+=weight;}
    spectral/=Math.max(1,norm);
    const ratio=Math.exp(lerp(Math.log(a.ratio),Math.log(b.ratio),m)),index=lerp(a.index,b.index,m);
    const mod=Math.sin(TAU*this.phase(v,32,f*ratio)+p.feedback*v.data[2]);
    const fm=Math.sin(TAU*this.phase(v,33,f)+mod*index*clamp((this.fs*.4/f-1)/18,0,1));
    this.nextGrain-=1;if(this.nextGrain<=0&&p.density>.1){this.nextGrain=this.fs/p.density;for(const g of this.grains)if(!g.life){g.life=Math.max(2,Math.round(p.grainSize*this.fs));g.age=0;g.pos=this.rng.next()*this.grainSource.length;g.step=f*this.grainSource.length/this.fs*Math.exp(lerp(Math.log(a.grainPitch),Math.log(b.grainPitch),m))*(1+.08*chaos*p.chaos);break;}}
    let granular=0,energy=0;const buf=this.grainSource,L=buf.length;
    for(const g of this.grains){if(!g.life)continue;const w=.5-.5*Math.cos(TAU*g.age/g.life);const i=Math.floor(g.pos);granular+=w*lerp(buf[i],buf[(i+1)%L],g.pos-i);energy+=w*w;g.pos=((g.pos+g.step)%L+L)%L;if(++g.age>=g.life)g.life=0;}
    granular/=Math.max(1,Math.sqrt(energy));
    let y=(p.spectral*spectral+p.fm*fm+p.granular*granular)/Math.max(1,p.spectral+p.fm+p.granular);
    y=Math.tanh(y+p.feedback*v.data[2]);const dc=v.low.low(y,12,this.fs);v.data[2]=clamp(y-dc,-1,1);const env=v.env.next(p.attack,p.decay,p.sustain,p.release,this.fs);if(!v.env.stage)v.active=false;
    return y*env;}
}
