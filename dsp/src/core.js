// MuzikMaker DSP v0.1. Independent original JavaScript, no DOM or dependencies.
// Seconds, Hz, dB, MIDI fractional semitones, normalized mixes.
export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const db = x => Math.pow(10, x / 20);
export const ampDb = x => 20 * Math.log10(Math.max(1e-9, Math.abs(x)));
export const hz = note => 440 * Math.pow(2, (note - 69) / 12);
export const wrap = p => p - Math.floor(p);
export const expEnv = (t, tau) => t < 0 ? 0 : Math.exp(-t / Math.max(1e-5, tau));
export const smoothCoef = (fs, t) => t <= 0 ? 0 : Math.exp(-1 / (fs * t));
export const lerp = (a,b,t) => a+(b-a)*t;
export const smoothstep = t => {t=clamp(t,0,1);return t*t*(3-2*t);};
export const P = (value,min,max,unit='',step=0, smoothing=.005) =>
  Object.freeze({default:value,min,max,unit,step,automatable:true,smoothing});
export const D = (value,min,max,labels) =>
  Object.freeze({default:value,min,max,unit:'enum',step:1,labels,automatable:true,smoothing:0});
export class RNG {
  constructor(seed=1){this.reset(seed);}
  reset(seed=1){this.state=(seed>>>0)||1;}
  next(){let x=this.state; x^=x<<13; x^=x>>>17; x^=x<<5;this.state=x>>>0;return this.state/4294967296;}
  bipolar(){return this.next()*2-1;}
}
// PolyBLEP oscillators. Smooth discontinuity at period boundaries, not a perfect brickwall.
function blep(t,dt){if(t<dt){t/=dt;return t+t-t*t-1;}if(t>1-dt){t=(t-1)/dt;return t*t+t+t+1;}return 0;}
export function osc(phase,delta,shape=0){
  delta=clamp(delta,1e-8,.49);
  if(shape===1) return 2*phase-1-blep(phase,delta);
  if(shape===2) return (phase<.5?1:-1)+blep(phase,delta)-blep(wrap(phase+.5),delta);
  if(shape===3) return 1-4*Math.abs(phase-.5); // continuous triangle; residual aliasing
  return Math.sin(TAU*phase);
}
export class OnePole {
  constructor(){this.z=0;}
  reset(){this.z=0;}
  low(x,fc,fs){let a=1-Math.exp(-TAU*clamp(fc,5,fs*.45)/fs);return this.z+=a*(x-this.z);}
  high(x,fc,fs){return x-this.low(x,fc,fs);}
}
// RBJ-style biquad, normalized direct form II transposed. Type: LP HP BP notch peak LS HS.
export class Biquad {
  constructor(){this.b0=1;this.b1=0;this.b2=0;this.a1=0;this.a2=0;this.z1=0;this.z2=0;}
  reset(){this.z1=this.z2=0;}
  set(type,fs,frequency,q=.707106781,gain=0,options){
    const w=TAU*clamp(frequency,5,fs*(options?.frequencyLimit??.45))/fs,c=Math.cos(w),s=Math.sin(w),alpha=s/(2*clamp(q,.1,options?.maxQ??24)),A=db(gain/2);
    let b0,b1,b2,a0=1+alpha,a1=-2*c,a2=1-alpha;
    switch(type){
      case 'hp':b0=(1+c)/2;b1=-(1+c);b2=b0;break;
      case 'bp':b0=alpha;b1=0;b2=-alpha;break;
      case 'notch':b0=1;b1=-2*c;b2=1;break;
      case 'peak':b0=1+alpha*A;b1=-2*c;b2=1-alpha*A;a0=1+alpha/A;a2=1-alpha/A;break;
      case 'ls':{const k=(options?.shelfQ?1/clamp(q,.1,options.maxQ??24):Math.SQRT2)*Math.sqrt(A)*s;
        b0=A*((A+1)-(A-1)*c+k);b1=2*A*((A-1)-(A+1)*c);b2=A*((A+1)-(A-1)*c-k);
        a0=(A+1)+(A-1)*c+k;a1=-2*((A-1)+(A+1)*c);a2=(A+1)+(A-1)*c-k;break;}
      case 'hs':{const k=(options?.shelfQ?1/clamp(q,.1,options.maxQ??24):Math.SQRT2)*Math.sqrt(A)*s;
        b0=A*((A+1)+(A-1)*c+k);b1=-2*A*((A-1)+(A+1)*c);b2=A*((A+1)+(A-1)*c-k);
        a0=(A+1)-(A-1)*c+k;a1=2*((A-1)-(A+1)*c);a2=(A+1)-(A-1)*c-k;break;}
      default:b0=(1-c)/2;b1=1-c;b2=b0;
    }
    this.b0=b0/a0;this.b1=b1/a0;this.b2=b2/a0;this.a1=a1/a0;this.a2=a2/a0;
  }
  next(x){const y=this.b0*x+this.z1;this.z1=this.b1*x-this.a1*y+this.z2;this.z2=this.b2*x-this.a2*y;
    if(!Number.isFinite(y)){this.reset();return 0;}return Math.abs(y)<1e-25?0:y;}
}
export class DCBlock {
  constructor(fs){this.r=Math.exp(-TAU*12/fs);this.reset();}
  reset(){this.x=this.y=0;}
  next(x){const y=x-this.x+this.r*this.y;this.x=x;this.y=Math.abs(y)<1e-25?0:y;return this.y;}
}
export class DelayLine {
  constructor(frames){this.buf=new Float32Array(Math.max(4,Math.ceil(frames)+2));this.pos=0;}
  reset(){this.buf.fill(0);this.pos=0;}
  read(delay){let d=clamp(delay,1,this.buf.length-2);let p=this.pos-d;if(p<0)p+=this.buf.length;let i=Math.floor(p);return lerp(this.buf[i],this.buf[(i+1)%this.buf.length],p-i);}
  write(x){this.buf[this.pos]=x;this.pos=(this.pos+1)%this.buf.length;}
}
export class ADSR {
  constructor(){this.reset();}
  reset(){this.stage=0;this.value=0;this.elapsed=0;this.start=0;}
  on(){this.stage=1;this.elapsed=0;this.start=this.value;}
  off(){if(this.stage>0&&this.stage!==4){this.stage=4;this.elapsed=0;this.start=this.value;}}
  next(a,d,s,r,fs){
    if(!this.stage)return 0;this.elapsed+=1/fs;
    if(this.stage===1){const u=a<=0?1:clamp(this.elapsed/a,0,1);this.value=lerp(this.start,1,u);if(u===1){this.stage=2;this.elapsed=0;}}
    else if(this.stage===2){const u=d<=0?1:clamp(this.elapsed/d,0,1);this.value=lerp(1,s,u);if(u===1){this.stage=3;}}
    else if(this.stage===3)this.value=s;
    else {const u=r<=0?1:clamp(this.elapsed/r,0,1);this.value=this.start*(1-u);if(u===1)this.reset();}
    return this.value;
  }
}
export const FX={bypass:D(0,0,1,['active','bypass'])};
export const INST={level:P(-9,-60,6,'dB')};
const isParameterEvent=e=>e.type==='param';
export class Module {
  constructor(id,kind,schema){this.id=id;this.kind=kind;this.schema=Object.freeze(schema);this.keys=Object.keys(schema);this.renderKeys=new Array(this.keys.length);this.p={};this.target={};this.coeff={};this.fs=48000;this.maxFrames=128;this.stepFrames=6000;this.channels=2;this.latencyFrames=0;this.tailFrames=0;this.rng=new RNG();this.ready=false;this.peak=0;this.frame=0;this.l=this.r=0;this.dryL=this.dryR=0;this.bypassMix=0;this.faults=0;
    for(const k of this.keys){this.p[k]=this.target[k]=schema[k].default;}}
  init(fs=48000,maxFrames=128,channels=2){if(!Number.isFinite(fs)||fs<8000||fs>192000||!Number.isInteger(maxFrames)||maxFrames<1||![1,2].includes(channels))throw new RangeError('init(fs,maxFrames,channels)');
    this.fs=fs;this.maxFrames=maxFrames;this.channels=channels;for(const k of this.keys)this.coeff[k]=smoothCoef(fs,this.schema[k].smoothing);this.bypassCoef=smoothCoef(fs,.005);this.allocate();this.ready=true;this.reset(1);return this;}
  allocate(){}
  reset(seed=1){this.rng.reset(seed);this.frame=0;this.peak=0;this.faults=0;for(const k of this.keys)this.p[k]=this.target[k];this.bypassMix=this.p.bypass||0;this.resetState();this.l=this.r=0;return this;}
  resetState(){}
  setParam(key,value){if(!Object.hasOwn(this.schema,key)||!Number.isFinite(value))throw new RangeError('Invalid parameter '+key);this.target[key]=this.sanitize(key,value);return this;}
  sanitize(k,x){const s=this.schema[k];return clamp(s.step?Math.round(x/s.step)*s.step:x,s.min,s.max);}
  preset(values){for(const [k,v] of Object.entries(values))this.setParam(k,v);return this;}
  onEvent(e){if(e.type==='param')this.setParam(e.key,e.value);}
  tick(){this.l=this.r=0;}
  // inputs: [mainBus, sidechainBus], each a channel array. outputs: [left,right] (or mono).
  // Events sorted by integer block-relative offset, in [0,N). Automation arrays of size 1 or N.
  process(inputs,outputs,events=[],automation={}){
    if(!this.ready)throw new Error('call init first');
    const ol=outputs[0],or=outputs[1],n=ol?.length??0;
    if(n>this.maxFrames||(!ol)||(or&&or.length!==n))throw new RangeError('output block size');
    let prev=-1;for(let i=0;i<events.length;i++){const o=events[i].offset;if(!Number.isInteger(o)||o<prev||o<0||o>=n)throw new RangeError('event offsets');prev=o;}
    for(const k of Object.keys(automation)){const a=automation[k];if(!Object.hasOwn(this.schema,k)||!a||![1,n].includes(a.length))throw new RangeError('automation '+k);}
    const main=inputs?.[0],sc=inputs?.[1],il=main?.[0],ir=main?.[1]??il,sl=sc?.[0],sr=sc?.[1]??sl;
    // Large synth schemas have many static controls. Only visit moving parameters at audio rate.
    const writes=events.some(isParameterEvent), moving=this.renderKeys;
    let count=0;
    for(const k of this.keys) {
      const curve=automation[k];
      if(curve?.length===1) {
        if(Number.isFinite(curve[0]))this.p[k]=this.sanitize(k,curve[0]);
      } else if(curve||writes||this.p[k]!==this.target[k]) moving[count++]=k;
    }
    let ev=0,peak=0;
    for(let i=0;i<n;i++){
      // A trigger reads this sample's automated switches and envelopes.
      if(ev<events.length && events[ev].offset===i) {
        for(const k in automation) {
          const a=automation[k],value=a[a.length===1?0:i];
          if(Number.isFinite(value))this.p[k]=this.sanitize(k,value);
        }
        while(ev<events.length&&events[ev].offset===i)this.onEvent(events[ev++]);
      }
      for(let j=0;j<count;j++){const k=moving[j],a=automation[k];if(a){const v=a[i];if(Number.isFinite(v)){this.p[k]=this.sanitize(k,v);}}else {const target=this.target[k],before=this.p[k],after=target+this.coeff[k]*(before-target);this.p[k]=after===before?target:after;}}
      const x=Number.isFinite(il?.[i])?il[i]:0,y=Number.isFinite(ir?.[i])?ir[i]:0;
      const c=Number.isFinite(sl?.[i])?sl[i]:0,d=Number.isFinite(sr?.[i])?sr[i]:0;
      this.dryL=x;this.dryR=y;this.tick(x,y,c,d);
      if(this.kind==='effect'){const bypass=this.bypassTarget??this.p.bypass;this.bypassMix=bypass+this.bypassCoef*(this.bypassMix-bypass);this.l=lerp(this.l,this.dryL,this.bypassMix);this.r=lerp(this.r,this.dryR,this.bypassMix);}
      if(!Number.isFinite(this.l)||!Number.isFinite(this.r)){this.faults++;this.l=this.r=0;}
      if(or){ol[i]=this.l;or[i]=this.r;}else ol[i]=(this.l+this.r)*.5;
      peak=Math.max(peak,Math.abs(this.l),Math.abs(this.r));this.frame++;
    }
    this.peak=peak;return true;
  }
}
function makeVoice(){return {active:false,pan:0,side:0,id:null,note:60,target:60,glide:0,glideTotal:0,glideStart:60,velocity:1,t:0,phase:new Float64Array(48),data:new Float64Array(96),f1:new Biquad(),f2:new Biquad(),low:new OnePole(),high:new OnePole(),env:new ADSR(),fenv:new ADSR(),lastL:0,lastR:0,fadeL:0,fadeR:0,fade:0,choke:0,chokeTotal:0,level:0};}
// All voice banks allocate identical state. Copy into the spare voice's own
// buffers so its filters, oscillators and envelopes evolve independently.
function copyVoiceState(to,from) {
  for(const key of Object.keys(from)) {
    const value=from[key];
    if(ArrayBuffer.isView(value))to[key].set(value);
    else if(value&&typeof value==='object'&&!Object.isFrozen(value))copyVoiceState(to[key],value);
    else to[key]=value;
  }
}
export class VoiceEngine extends Module {
  constructor(id,schema,poly=8){super(id,'instrument',{...schema,...INST});this.poly=poly;}
  allocate(){this.voices=Array.from({length:this.poly},()=>makeVoice());this.voiceAllocate();this.glideGainFrames=Math.max(1,Math.round(.004*this.fs));this.tailFrames=Math.ceil((this.schema.release?.max??0)*this.fs);}
  voiceAllocate(){}
  resetState(){for(const v of this.voices){v.active=false;v.id=null;v.fade=0;v.level=0;v.lastL=v.lastR=0;v.transitionFrame=-1;}this.voiceReset();}
  voiceReset(){}
  startVoice(v,e){const oldL=v.active?v.lastL:0,oldR=v.active?v.lastR:0;v.active=true;v.pan=v.side=0;v.id=e.id??e.note??60;v.note=v.target=clamp(Number.isFinite(e.note)?e.note:60,-24,156);v.velocity=clamp(Number.isFinite(e.velocity)?e.velocity:1,0,1);v.t=0;v.glide=v.glideTotal=0;v.choke=v.chokeTotal=0;v.phase.fill(0);v.data.fill(0);v.f1.reset();v.f2.reset();v.low.reset();v.high.reset();v.env.reset();v.fenv.reset();v.env.on();v.fenv.on();v.fadeL=oldL;v.fadeR=oldR;v.fade=(oldL!==0||oldR!==0)?Math.round(.003*this.fs):0;v.lastL=v.lastR=0;v.level=0;this.articulation(v,e);this.setup(v,e);
    v.transitionFrame=-1;
    if(Number.isFinite(e.glideStart)&&e.glideSteps>v.ageSteps) {
      v.glideStart=clamp(e.glideStart,-24,156);
      v.glideSteps=e.glideSteps;
      v.glideElapsed=v.ageSteps;
    }
  }
  articulation(v,e) {
    v.ageSteps=e.elapsedSteps??0; v.duration=e.duration||0; v.expression=e.expression??1; v.bend=e.bend||0;
    v.articulationDelay=e.articulationDelaySteps??0;
    v.curve=e.curve??1; v.glideSteps=0;
    v.renderedBend=0;v.renderedGain=v.velocity;v.velocityRamp=0;
  }
  setup(v,e){}
  noteOn(e){let v=this.voices.find(x=>!x.active);if(!v){v=this.voices[0];for(let i=1;i<this.voices.length;i++){
    const q=this.voices[i],release=q.env.stage===4,released=v.env.stage===4;
    if(e.preferRelease&&release!==released?release:q.t>0&&(v.t===0||q.level<v.level))v=q;
  }}this.startVoice(v,e);}
  noteOff(e){for(const v of this.voices)if(v.active&&v.id===(e.id??e.note??60)){v.env.off();v.fenv.off();}}
  glideVoice(v,note,seconds,event={}){
    v.glideStart=v.note;v.target=clamp(note,-24,156);v.curve=event.curve??1;
    v.glideSteps=event.glideSteps??0;v.glideElapsed=0;
    v.glide=v.glideTotal=event.glideSteps===undefined?Math.max(0,Math.round(seconds*this.fs)):0;
    if(!v.glide&&!v.glideSteps)v.note=v.target;
  }
  allowsVoiceTransition(){return true;}
  voiceLimit(){return this.voices.length;}
  transition(e) {
    if(!this.allowsVoiceTransition()){this.noteOn(e);return;}
    let v=this.voices.find(v=>v.active&&!v.choke&&v.env.stage!==4&&v.id===e.fromId);
    let from,gain;
    if(v) {
      from=v.note+v.renderedBend;
      gain=v.renderedGain;
      v.transitionFrame=this.frame;
      v.transitionId=e.fromId;
      v.transitionPitch=from;
    }else{
      const source=this.voices.find(v=>v.active&&v.transitionFrame===this.frame&&v.transitionId===e.fromId);
      if(!source){this.noteOn(e);return;}
      const limit=this.voiceLimit();
      v=this.voices.find((v,i)=>i<limit&&!v.active)||
        this.voices.find((v,i)=>i<limit&&v.env.stage===4);
      if(!v)return;
      copyVoiceState(v,source);
      v.transitionFrame=-1;
      v.fade=0;
      from=source.transitionPitch;
      gain=0;
    }
    v.id=e.id;
    v.velocity=clamp(Number.isFinite(e.velocity)?e.velocity:1,0,1);
    this.articulation(v,e);
    v.note=from;
    v.velocityFrom=gain;
    v.velocityRamp=this.glideGainFrames;
    this.glideVoice(v,e.note,0,e);
  }
  onEvent(e){if(e.type==='noteOn'||e.type==='trigger')this.noteOn(e);else if(e.type==='noteTransition')this.transition(e);else if(e.type==='noteOff')this.noteOff(e);else if(e.type==='glide'&&Number.isFinite(e.note)){for(const v of this.voices)if(v.active&&v.id===e.id)this.glideVoice(v,e.note,clamp(Number.isFinite(e.seconds)?e.seconds:.055,0,30),e);}else if(e.type==='allNotesOff'){for(const v of this.voices){v.env.off();v.fenv.off();}}else super.onEvent(e);}
  voice(v){return 0;}
  tick(){let l=0,r=0;for(const v of this.voices){if(!v.active)continue;if(v.glideSteps || v.glide>0){
      const t=v.glideSteps?Math.min(1,(v.glideElapsed+=1/this.stepFrames)/v.glideSteps):1-(--v.glide)/v.glideTotal;
      v.note=lerp(v.glideStart,v.target,lerp(t,smoothstep(t),v.curve));
      if(t>=1)v.glideSteps=0;
    }
    const progress=v.duration>v.articulationDelay
      ?clamp(((v.ageSteps+=1/this.stepFrames)-v.articulationDelay)/(v.duration-v.articulationDelay),0,1):0;
    const base=v.note;
    v.renderedBend=v.bend*lerp(progress,smoothstep(progress),v.curve);
    v.note+=v.renderedBend;
    const targetGain=v.velocity*lerp(1,v.expression,progress);
    v.renderedGain=v.velocityRamp?lerp(targetGain,v.velocityFrom,v.velocityRamp--/this.glideGainFrames):targetGain;
    const s=this.voice(v);
    v.note=base;let a=1;if(v.choke){a=v.choke/v.chokeTotal;if(!--v.choke)v.active=false;}
    const mono=s*a*v.renderedGain;let x=mono*(1-v.pan),y=mono*(1+v.pan);if(v.side){const side=v.side*a*v.renderedGain;x-=side;y+=side;}if(v.fade){const f=v.fade/Math.max(1,Math.round(.003*this.fs));x=x*(1-f)+v.fadeL*f;y=y*(1-f)+v.fadeR*f;v.fade--;}
    v.lastL=x;v.lastR=y;v.level=Math.max(Math.abs(x),v.level*.998);l+=x;r+=y;v.t+=1/this.fs;
  }const g=db(this.p.level);this.l=l*g;this.r=r*g;}
  phase(v,index,f){const p=v.phase[index];v.phase[index]=wrap(p+clamp(f,0,this.fs*.45)/this.fs);return p;}
  choke(v,seconds){v.choke=v.chokeTotal=Math.max(1,Math.round(seconds*this.fs));}
}
export class DrumEngine extends VoiceEngine {
  allocate(){super.allocate();const maxSeconds={'orbital-k01':5.61,'nightform-sn4':3.5,'helio-h8':8.4,'elev-cl4':4.31,'orbital-t02':8.05,'aureole-c9':8.4};this.tailFrames=Math.ceil((maxSeconds[this.id]??10)*this.fs);}
  noteOff(){} // one-shots
  onEvent(e){if(e.type==='allNotesOff'){for(const v of this.voices)if(v.active)this.choke(v,.004);}else super.onEvent(e);}
}
// Monophonic last-note priority. Bounded preallocated key stack, stable external note IDs.
export class MonoEngine extends VoiceEngine {
  constructor(id,schema,poly=1){super(id,schema,poly);}
  voiceAllocate(){this.held=Array.from({length:32},()=>({id:null,note:0,velocity:0,accent:false}));this.heldCount=0;}
  voiceReset(){this.heldCount=0;}
  allowsVoiceTransition(){return false;}
  noteOn(e){const id=e.id??e.note??60,note=Number.isFinite(e.note)?e.note:60,velocity=clamp(Number.isFinite(e.velocity)?e.velocity:1,0,1);let k=this.heldCount;
    for(let i=0;i<k;i++)if(this.held[i].id===id){for(let j=i;j<k-1;j++)Object.assign(this.held[j],this.held[j+1]);k--;break;}
    if(k===32){for(let j=0;j<31;j++)Object.assign(this.held[j],this.held[j+1]);k--;}
    const h=this.held[k];h.id=id;h.note=note;h.velocity=velocity;h.accent=!!e.accent;this.heldCount=k+1;
    const v=this.voices[0];if(v.active&&k>0&&(e.slide??this.legatoEnabled())){v.id=id;v.velocity=velocity;this.articulation(v,e);this.glideVoice(v,note,this.p.glide,e);this.legato(v,e);}
    else this.startVoice(v,e);
  }
  legatoEnabled(){return this.p.legato;}
  legato(){}
  resumeHeld(){}
  noteOff(e){const id=e.id??e.note??60;let k=this.heldCount,i=0;while(i<k&&this.held[i].id!==id)i++;if(i===k)return;for(let j=i;j<k-1;j++)Object.assign(this.held[j],this.held[j+1]);this.heldCount=--k;
    const v=this.voices[0];if(v.id!==id)return;if(k){const h=this.held[k-1];v.id=h.id;v.velocity=h.velocity;this.glideVoice(v,h.note,this.p.glide);this.resumeHeld(v,h);}else{v.env.off();v.fenv.off();}}
  onEvent(e){if(e.type==='allNotesOff')this.heldCount=0;super.onEvent(e);}
}
export class Effect extends Module {constructor(id,schema){super(id,'effect',{...schema,...FX});}}
