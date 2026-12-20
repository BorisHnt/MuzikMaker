// Static topology prototype. Each branch may be dry (empty effects).
// Rebuild outside audio rendering if order changes. No feedback paths.
import {DelayLine,clamp,lerp,db,smoothCoef} from './core.js';
const pair=n=>[new Float32Array(n),new Float32Array(n)];
export class ParallelFX{
  constructor(branches,{sampleRate=48000,maxFrames=128,mix=1,outputDb=-6}={}){
    if(!Array.isArray(branches)||!branches.length||branches.length>8)throw RangeError('1-8 branches');
    this.fs=sampleRate;this.maxFrames=maxFrames;
    const instances=new Set();
    this.branches=branches.map((b,i)=>{
      const effects=b.effects??[];for(const e of effects){if(e.kind!=='effect'||e.fs!==sampleRate||e.maxFrames<maxFrames||instances.has(e))throw Error('effects must be unique, initialized, same sample rate');instances.add(e);}
      return {id:b.id??'branch-'+i,effects,gain:b.gain??1,pan:b.pan??0,enabled:b.enabled!==false,solo:!!b.solo,latency:effects.reduce((n,e)=>n+e.latencyFrames,0),a:pair(maxFrames),b:pair(maxFrames),gainState:0};
    });
    this.latencyFrames=Math.max(...this.branches.map(b=>b.latency));
    for(const b of this.branches){b.comp=this.latencyFrames-b.latency;b.delay=[new DelayLine(b.comp+2),new DelayLine(b.comp+2)];}
    this.dry=[new DelayLine(this.latencyFrames+2),new DelayLine(this.latencyFrames+2)];
    this.mix=mix;this.mixState=mix;this.outputDb=outputDb;this.outputState=db(outputDb);this.bypass=false;this.alpha=smoothCoef(this.fs,.005);
    this.reset();
  }
  reset(seed=1){for(const b of this.branches){for(const e of b.effects)e.reset(seed);for(const d of b.delay)d.reset();b.gainState=b.enabled?b.gain:0;}for(const d of this.dry)d.reset();this.mixState=this.bypass?0:this.mix;this.outputState=db(this.outputDb);}
  process(main,output,sidechain=null){
    const n=output[0].length;if(n>this.maxFrames)throw RangeError('block too large');const solo=this.branches.some(b=>b.solo&&b.enabled);
    output[0].fill(0);output[1].fill(0);
    for(const b of this.branches){
      let src=main;
      for(let j=0;j<b.effects.length;j++){const dest=(j&1?b.b:b.a).map(c=>c.subarray(0,n));b.effects[j].process([src,sidechain],dest);src=dest;}
      const active=b.enabled&&(!solo||b.solo),target=active?clamp(b.gain,0,4):0;
      const lpan=clamp(1-b.pan,0,1),rpan=clamp(1+b.pan,0,1);
      for(let i=0;i<n;i++){let x=src[0][i],y=(src[1]??src[0])[i];if(b.comp){const a=b.delay[0].read(b.comp),c=b.delay[1].read(b.comp);b.delay[0].write(x);b.delay[1].write(y);x=a;y=c;}b.gainState=target+this.alpha*(b.gainState-target);output[0][i]+=x*b.gainState*lpan;output[1][i]+=y*b.gainState*rpan;}
    }
    const target=this.bypass?0:clamp(this.mix,0,1),g=db(clamp(this.outputDb,-60,12));this.peak=0;
    for(let i=0;i<n;i++){let x=main[0][i],y=(main[1]??main[0])[i];if(this.latencyFrames){const a=this.dry[0].read(this.latencyFrames),b=this.dry[1].read(this.latencyFrames);this.dry[0].write(x);this.dry[1].write(y);x=a;y=b;}
      this.mixState=target+this.alpha*(this.mixState-target);this.outputState=g+this.alpha*(this.outputState-g);
      output[0][i]=lerp(x,output[0][i],this.mixState)*this.outputState;output[1][i]=lerp(y,output[1][i],this.mixState)*this.outputState;this.peak=Math.max(this.peak,Math.abs(output[0][i]),Math.abs(output[1][i]));}
  }
}
