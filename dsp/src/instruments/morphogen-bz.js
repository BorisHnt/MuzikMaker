import { morphogenModes, isMorphogenMode } from './morphogen-modes.js';
import {VoiceEngine,P,RNG,TAU,hz,clamp,lerp,wrap,smoothCoef} from '../core.js';
const PARTIALS=32,GRAINS=16;
const sine=Float64Array.from({length:4097},(_,i)=>Math.sin(TAU*i/4096));
const drift=Float64Array.from({length:PARTIALS},(_,i)=>Math.sin(i*2.39));
export function createGenome(seed=1){
  const r=new RNG(seed),spectrum=[];
  for(let i=0;i<PARTIALS;i++)spectrum.push((i===0?1:.2+.8*r.next())/Math.pow(i+1,.65+1.1*r.next()));
  return {version:1,seed:seed>>>0,spectrum,ratio:1+5*r.next(),index:.4+4*r.next(),grainPitch:.5+1.5*r.next()};
}
function cleanGenome(g){if(!g||g.version!==1||!Array.isArray(g.spectrum)||g.spectrum.length!==PARTIALS||!g.spectrum.every(Number.isFinite)||![g.ratio,g.index,g.grainPitch].every(Number.isFinite))throw Error('invalid genome');return {version:1,seed:g.seed>>>0,spectrum:g.spectrum.map(x=>clamp(x,0,1)),ratio:clamp(g.ratio,.25,12),index:clamp(g.index,0,8),grainPitch:clamp(g.grainPitch,.25,4)};}
export function crossGenomes(a,b,seed=1){a=cleanGenome(a);b=cleanGenome(b);const r=new RNG(seed);return {version:1,seed:seed>>>0,spectrum:a.spectrum.map((x,i)=>r.next()<.5?x:b.spectrum[i]),ratio:r.next()<.5?a.ratio:b.ratio,index:r.next()<.5?a.index:b.index,grainPitch:r.next()<.5?a.grainPitch:b.grainPitch};}
export function mutateGenome(g,amount=.2,seed=1){g=cleanGenome(g);const r=new RNG(seed),m=clamp(amount,0,1);return cleanGenome({version:1,seed,spectrum:g.spectrum.map(x=>x+m*.4*r.bipolar()),ratio:g.ratio*Math.pow(2,m*r.bipolar()),index:g.index+m*3*r.bipolar(),grainPitch:g.grainPitch*Math.pow(2,m*r.bipolar())});}
export default class MorphogenBZ extends VoiceEngine{
  constructor(){
    super('morphogen-bz',{
      morph:P(.43,0,1), chaos:P(.35,0,1), mutation:P(.2,0,1), density:P(50,0,90,'grains/s'),
      feedback:P(.12,0,.8), cross:P(0,0,1), modRate:P(.073,.01,12,'Hz'), modDepth:P(.36,0,1),
      spectral:P(.78,0,1), fm:P(.18,0,1), granular:P(.42,0,1), grainSize:P(.156,.015,.25,'s'),
      spread:P(.54,0,1), attack:P(.78,.002,8,'s'), decay:P(1.7,.02,8,'s'),
      sustain:P(.84,0,1), release:P(3.8,.005,15,'s')
    },8);
    this.setMode('anomaly');
    this.genomeA=createGenome(73);this.genomeB=createGenome(991);
  }
  voiceAllocate(){for(const v of this.voices){
      v.weights=new Float64Array(PARTIALS);
      v.grains=Array.from({length:GRAINS},()=>({age:0,life:0,pos:0,ratio:1}));
    }
    this.grainSource=new Float32Array(4096);
    for(let i=0;i<this.grainSource.length;i++){const t=TAU*i/this.grainSource.length;this.grainSource[i]=.6*Math.sin(t)+.24*Math.sin(3*t)+.12*Math.sin(7*t)+.04*Math.sin(11*t);}
    this.chaosCoef=smoothCoef(this.fs,.035);}
  setMode(mode){
    if(!isMorphogenMode(mode))throw Error('Unknown Morphogen mode');
    if(this.profile===morphogenModes[mode])return this;
    this.profile=morphogenModes[mode];
    this.tilt=Float64Array.from({length:PARTIALS},(_,i)=>Math.pow(i+1,-this.profile.tilt));
    return this;
  }
  setGenomes(a,b){this.genomeA=cleanGenome(a);this.genomeB=cleanGenome(b);return this;}
  // Copies source; invoke on control side before rendering, never in process.
  setGrainSource(array){if(!array||array.length<16||array.length>2e6)throw RangeError('grain source');const b=Float32Array.from(array,x=>Number.isFinite(x)?clamp(x,-1,1):0);this.grainSource=b;return this;}
  setup(v){for(const g of v.grains)g.life=0;v.nextGrain=0;for(let i=0;i<PARTIALS;i++)v.phase[i]=this.rng.next();v.phase[34]=this.rng.next();v.phase[35]=this.rng.next();v.phase[36]=v.phase[32];}
  voice(v){const p=this.p,a=this.genomeA,b=this.genomeB,mode=this.profile;
    if((this.frame&127)===0)v.data[0]=this.rng.bipolar();v.data[1]=v.data[0]+this.chaosCoef*(v.data[1]-v.data[0]);
    const chaos=v.data[1],m=clamp(p.morph+chaos*p.chaos*.24+p.modDepth*Math.sin(TAU*this.phase(v,34,p.modRate*mode.motion)),0,1),f=hz(v.note+chaos*p.chaos*.15*mode.drift);
    v.data[3]=m;
    v.pan=.75*p.spread*Math.sin(TAU*this.phase(v,35,.017+p.modRate*.37));
    // Update spectral amplitudes at control rate. Each voice retains continuous
    // phase, including partials that fade back into the audible band.
    if(v.t===0 || (this.frame&15)===0) {
      let norm=0;
      for(let i=0;i<PARTIALS;i++){
        const band=clamp((this.fs*.44-f*(i+1))/(this.fs*.06),0,1);
        norm+=v.weights[i]=lerp(a.spectrum[i],b.spectrum[i],m)*band*this.tilt[i]*(1+p.mutation*.32*chaos*drift[i]);
      }
      v.data[4]=1/Math.max(1,norm);
    }
    let spectral=0;
    for(let i=0;i<PARTIALS;i++){
      const pos=4096*this.phase(v,i,f*(i+1)),k=Math.floor(pos);
      spectral+=v.weights[i]*lerp(sine[k],sine[k+1],pos-k);
    }
    spectral*=v.data[4];
    const fb=p.feedback*mode.feedback*v.data[2];
    let mod;
    if(mode.ratio===null){
      const ratio=Math.exp(lerp(Math.log(a.ratio),Math.log(b.ratio),m));
      mod=Math.sin(TAU*this.phase(v,32,f*ratio)+fb)*lerp(a.index,b.index,m);
    }else{
      // Crossfade two tuned modulators. Ratio interpolation would sweep through inharmonic sidebands.
      const tuned=ratio=>clamp(Math.round(ratio/2)+mode.ratio-1,1,8);
      const modA=Math.sin(TAU*this.phase(v,32,f*tuned(a.ratio))+fb)*a.index;
      const modB=Math.sin(TAU*this.phase(v,36,f*tuned(b.ratio))+fb)*b.index;
      mod=lerp(modA,modB,m);
    }
    const fm=Math.sin(TAU*this.phase(v,33,f)+mod*clamp((this.fs*.4/f-1)/18,0,1));
    v.nextGrain-=1;if(v.nextGrain<=0&&p.density>.1){v.nextGrain=this.fs/p.density;for(const g of v.grains)if(!g.life){g.life=Math.max(2,Math.round(p.grainSize*this.fs));g.age=0;g.pos=this.rng.next()*this.grainSource.length;const logPitch=lerp(Math.log(a.grainPitch),Math.log(b.grainPitch),m);
      const grainRatio=mode.grainPitch===null?Math.exp(logPitch):mode.grainPitch*2**clamp(Math.round(logPitch/Math.LN2),-1,1);
      g.ratio=grainRatio*(1+.08*chaos*p.chaos*mode.drift);break;}}
    let granular=0,energy=0;const buf=this.grainSource,L=buf.length;
    const grainStep=f*L/this.fs;
    for(const g of v.grains){if(!g.life)continue;const w=.5-.5*Math.cos(TAU*g.age/g.life);const i=Math.floor(g.pos);granular+=w*lerp(buf[i],buf[(i+1)%L],g.pos-i);energy+=w*w;g.pos=(g.pos+grainStep*g.ratio)%L;if(++g.age>=g.life)g.life=0;}
    granular/=Math.max(1,Math.sqrt(energy));
    const fmLevel=p.fm*mode.fm,grainLevel=p.granular*mode.grains;
    let y=(p.spectral*spectral+fmLevel*fm+grainLevel*granular)/Math.max(1,p.spectral+fmLevel+grainLevel);
    // Bipolar cross-modulation adds sidebands independently of the dry mix.
    y=lerp(y,2*spectral*fm,p.cross*mode.cross);
    y=Math.tanh(y+p.feedback*mode.feedback*v.data[2]);const dc=v.low.low(y,12,this.fs);v.data[2]=clamp(y-dc,-1,1);const env=v.env.next(p.attack,p.decay,p.sustain,p.release,this.fs);if(!v.env.stage)v.active=false;
    return y*env;}
}
