import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,createModule,createGenome,crossGenomes,mutateGenome} from '../src/index.js';
import {render} from '../src/offline.js';
import {db,ampDb} from '../src/core.js';
import {reductionDb} from '../src/effects/vector-cp2.js';
import {chromaFFTSize,chromaTrace,migrateChroma} from '../src/effects/chroma-v2.js';
import {ParallelFX} from '../src/parallel-fx.js';
function peak(a){let p=0;for(const x of a)p=Math.max(p,Math.abs(x));return p;}
function diff(a,b){let p=0;for(let i=0;i<a.length;i++)p=Math.max(p,Math.abs(a[i]-b[i]));return p;}
function rms(a,start=0,end=a.length){let s=0;for(let i=start;i<end;i++)s+=a[i]*a[i];return Math.sqrt(s/(end-start));}
const pulse=(n,at=0,value=1)=>{const a=new Float32Array(n);a[at]=value;return a;};
const sine=(n,fs,hz=997,amp=.2)=>Float32Array.from({length:n},(_,i)=>amp*Math.sin(2*Math.PI*hz*i/fs));
const fx=(id,params,fs=48000,frames=48000,signal=null,side=null)=>{const e=createModule(id,{sampleRate:fs,maxFrames:256,params});const main=signal??pulse(frames);return render(e,{frames,blockSize:128,main:[main,main],sidechain:side?[side,side]:null});};
for(const m of catalog)test(m.id+' — finite, seeded repeatability, block independence at 44.1/48 kHz',()=>{
  for(const fs of [44100,48000]){
    const frames=Math.round(fs*.65),main=sine(frames,fs),sc=pulse(frames,127,.9);
    const events=m.kind==='instrument'?[{frame:0,type:'noteOn',id:'a',note:57,velocity:.8},{frame:127,type:'noteOn',id:'b',note:64,velocity:.7,open:true},{frame:256,type:'noteOff',id:'b',note:64},{frame:Math.floor(fs*.3),type:'glide',id:'a',note:60,seconds:.07},{frame:Math.floor(fs*.5),type:'noteOff',id:'a',note:57}]:[];
    const options={sampleRate:fs,maxFrames:256,seed:42};
    const run=blockSize=>{const e=createModule(m.id,options);const out=render(e,{frames,blockSize,events,main:m.kind==='effect'?[main,main]:null,sidechain:[sc,sc]});assert.equal(e.faults,0);for(const channel of out){assert.ok(channel.every(Number.isFinite));assert.ok(peak(channel)<16,'unstable amplitude');}return out;};
    const a=run(64),b=run(128),c=run(256);assert.ok(peak(a[0])>1e-5,'no signal');for(let i=0;i<2;i++){assert.ok(diff(a[i],b[i])<1e-6);assert.ok(diff(a[i],c[i])<1e-6);}
  }
});
test('all effects preserve silence at defaults',()=>{for(const m of catalog.filter(x=>x.kind==='effect')){let n=8192;const e=createModule(m.id,{maxFrames:256});const z=new Float32Array(n);const out=render(e,{frames:n,main:[z,z]});assert.equal(peak(out[0]),0,m.id);assert.equal(peak(out[1]),0,m.id);}});
test('limiter sample peaks and latency',()=>{const n=1000,e=createModule('vector-ld1',{maxFrames:256});const a=pulse(n,20,2),b=pulse(n,20,.5);const out=render(e,{frames:n,main:[a,b]});const i=20+e.latencyFrames;assert.equal(e.latencyFrames,144);assert.ok(Math.abs(out[0][i]-db(-1))<2e-6);assert.ok(peak(out[0])<=db(-1)+1e-6);assert.ok(Math.abs(out[1][i]/out[0][i]-.25)<1e-6);assert.equal(out[0][i-1],0);});
test('limiter dynamic ceiling on random signal',()=>{const n=18000,e=createModule('vector-ld1',{maxFrames:256,params:{gain:12,ceiling:-3}});const a=sine(n,48000,809,2);const b=sine(n,48000,1997,1.3);const out=render(e,{frames:n,main:[a,b]});assert.ok(peak(out[0])<=db(-3)+2e-6);assert.ok(peak(out[1])<=db(-3)+2e-6);});
test('compressor static curve and gain',()=>{assert.equal(reductionDb(-6,-18,4,0),9);assert.equal(reductionDb(-30,-18,4,6),0);const a=new Float32Array(48000).fill(db(-6));const out=fx('vector-cp2',{threshold:-18,ratio:4,knee:0,attack:.001,release:.1},48000,a.length,a);assert.ok(Math.abs(ampDb(out[0].at(-1))+15)<.02);});
test('EQ neutral null and +6 dB peak at center frequency',()=>{const n=48000,a=sine(n,48000,1200);const flat=fx('chroma-eq5',{},48000,n,a);assert.ok(diff(flat[0],a)<2e-6);const boost=fx('chroma-eq5',{gain3:6},48000,n,a);assert.ok(Math.abs(ampDb(rms(boost[0],24000)/rms(a,24000))-6)<.08);});
test('Chroma V2 matches the plotted response and isolates the chosen stereo component',()=>{
  const fs=48000,n=48000,signal=sine(n,fs,1200),side=Float32Array.from(signal,x=>-x);
  const settings={enabled16:1,type16:0,freq16:1200,gain16:6};
  const renderMode=(mode,left,right,extra={})=>{
    const unit=createModule('chroma-v2',{sampleRate:fs,params:{...settings,...extra,mode}});
    return render(unit,{frames:n,main:[left,right]});
  };
  const neutral=renderMode(0,signal,side,{enabled16:0});
  assert.equal(diff(neutral[0],signal)+diff(neutral[1],side),0);
  const unit=createModule('chroma-v2',{sampleRate:fs,params:settings});
  assert.ok(Math.abs(chromaTrace(unit.target,fs)(1200).total-6)<1e-8);
  const boosted=renderMode(0,signal,signal);
  assert.ok(Math.abs(ampDb(rms(boosted[0],24000)/rms(signal,24000))-6)<.02);
  const mid=renderMode(3,signal,side);
  assert.ok(diff(mid[0],signal)+diff(mid[1],side)<1e-12);
  const mono=renderMode(4,signal,signal);
  assert.ok(diff(mono[0],signal)+diff(mono[1],signal)<1e-12);
  const wet=renderMode(4,signal,side),stereo=renderMode(0,signal,side);
  assert.ok(diff(wet[0],stereo[0])+diff(wet[1],stereo[1])<1e-12);
  for(const key of ['bypass','power']) {
    const out=renderMode(0,signal,side,{[key]:Number(key==='bypass')});
    assert.ok(diff(out[0],signal)+diff(out[1],side)<1e-12);
  }
  const isolated=renderMode(0,signal,signal,{solo:16});
  assert.ok(Math.abs(ampDb(rms(isolated[0],24000)/rms(signal,24000)))<.02);
});

test('Chroma V2 Butterworth slopes and EQ-5 migration match real signal levels',()=>{
  for(const rate of [44100,48000]) {
    const n=rate, testFreq=1000, input=sine(n,rate,testFreq);
    for(const slope of [0,1,2,3]) {
      const cut={enabled1:1,type1:4,slope1:slope,freq1:testFreq};
      const module=createModule('chroma-v2',{sampleRate:rate,params:cut});
      const trace=chromaTrace(module.target,rate);
      const measured=fx('chroma-v2',cut,rate,n,input)[0];
      assert.ok(Math.abs(trace(testFreq).total+3.0103)<.001);
      assert.ok(Math.abs(ampDb(rms(measured,n/2)/rms(input,n/2))-trace(testFreq).total)<.01);
      const octave=Math.tan(2*Math.PI*testFreq/rate)/Math.tan(Math.PI*testFreq/rate);
      const expected=-10*Math.log10(1+octave**(4*(slope+1)));
      assert.ok(Math.abs(trace(testFreq*2).total-expected)<.01);
    }
    const legacy={...catalog.find(m=>m.id==='chroma-eq5').preset,
      gain1:-5, gain2:6, q2:4.7, gain3:2, gain5:3, freq5:20000};
    const signal=sine(n,rate,19700,.1);
    const original=fx('chroma-eq5',legacy,rate,n,signal)[0];
    const migrated=fx('chroma-v2',migrateChroma(legacy),rate,n,signal)[0];
    assert.ok(diff(original,migrated)<2e-6);
  }
});

test('Chroma V2 analyzes the true input and output of an in-place effect chain',()=>{
  const fs=48000,block=128;
  const unit=createModule('chroma-v2',{sampleRate:fs,params:{pre:1,post:1,output:6}});
  unit.watchSpectrum(true);
  for(let i=0;i<chromaFFTSize+block;i+=block){
    const l=Float32Array.from({length:block},(_,j)=>(i+j)/chromaFFTSize*.1);
    const r=Float32Array.from(l,v=>-v);
    unit.process([[l,r]],[l,r]);
  }
  const {rate,pre,post}=unit.spectrum();
  assert.equal(rate,fs);
  assert.equal(pre[0].length,chromaFFTSize);
  assert.ok(Math.abs(pre[0][0]-block/chromaFFTSize*.1)<1e-8);
  assert.ok(Math.abs(post[0].at(-1)-pre[0].at(-1)*db(6))<1e-7);
  assert.equal(pre[1].at(-1),-pre[0].at(-1));
  assert.equal(post[1].at(-1),-post[0].at(-1));
  unit.watchSpectrum(false);
  assert.equal(unit.spectrum(),null);
});

test('delay first tempo-synchronized echo at 18000 frames',()=>{const n=40000,a=pulse(n);const out=fx('relay-dl4',{mix:1,sync:1,bpm:120,division:.75,feedback:.35,tone:20000},48000,n,a)[0];assert.equal(out[17999],0);assert.ok(Math.abs(out[18000]-1)<1e-6);assert.ok(Math.abs(out[36000])>.3);});
test('chorus centre delay at zero depth',()=>{const n=1600,out=fx('prisma-ch3',{mix:1,depth:0,centre:.018},48000,n,pulse(n));assert.ok(Math.abs(out[0][864]-1)<1e-6);assert.equal(out[0][863],0);});
test('bitcrusher 2-bit quantization and 4 frame hold',()=>{const n=16,a=Float32Array.from({length:n},(_,i)=>i<4?-.5:i<8?.5:i<12?1:-1);const out=fx('dither-bx8',{bits:2,rate:12000},48000,n,a)[0];for(let i=0;i<4;i++){assert.ok(Math.abs(out[i]+1/3)<1e-6);assert.ok(Math.abs(out[i+4]-1/3)<1e-6);assert.equal(out[i+8],1);assert.equal(out[i+12],-1);}});
test('filter LP at cutoff has -3dB nominal',()=>{const n=48000,a=sine(n,48000,1000);let out=fx('atlas-f2',{cutoff:1000,resonance:Math.SQRT1_2,mix:1},48000,n,a)[0];assert.ok(Math.abs(ampDb(rms(out,24000)/rms(a,24000))+3.0103)<.1);});
test('sidechain key isolated from program input; ducking recovers',()=>{const n=48000,key=pulse(n,100,1),zero=new Float32Array(n);const out=fx('pulse-sc1',{},48000,n,zero,key);assert.equal(peak(out[0]),0);const a=new Float32Array(n).fill(.25);const b=fx('pulse-sc1',{},48000,n,a,key)[0];assert.ok(b[1000]<.16);assert.ok(b.at(-1)>.22);});
test('polyphonic note-off ID isolation and per-voice pitch glide',()=>{const e=createModule('atlas-s2',{maxFrames:256});let out=[new Float32Array(128),new Float32Array(128)];
  e.process([],out,[{offset:0,type:'noteOn',id:'one',note:60},{offset:0,type:'noteOn',id:'two',note:60},{offset:127,type:'glide',id:'one',note:72,seconds:.001}]);e.process([],out,[{offset:0,type:'noteOff',id:'two',note:60}]);const one=e.voices.find(v=>v.id==='one'),two=e.voices.find(v=>v.id==='two');assert.ok(Math.abs(one.note-72)<1e-7);assert.notEqual(one.env.stage,4);assert.equal(two.env.stage,4);});
test('mono held-note priority returns to previous key',()=>{const e=createModule('pulse-b1',{maxFrames:256});const out=[new Float32Array(128),new Float32Array(128)];e.process([],out,[{offset:0,type:'noteOn',id:'a',note:60},{offset:50,type:'noteOn',id:'b',note:67},{offset:70,type:'noteOff',id:'b',note:67}]);assert.equal(e.voices[0].id,'a');assert.equal(e.voices[0].target,60);});
test('genome cross/mutate reproducible, values bounded',()=>{const a=createGenome(2),b=createGenome(3);assert.deepEqual(crossGenomes(a,b,78),crossGenomes(a,b,78));let m=mutateGenome(a,1,13);assert.deepEqual(m,mutateGenome(a,1,13));assert.ok(m.spectrum.every(x=>x>=0&&x<=1));assert.notDeepEqual(a,m);});
test('parallel dry + latency path aligns to limiter delay with no gain loss',()=>{const fs=48000,n=768,block=128,a=pulse(n,20,.3),left=new Float32Array(n),right=new Float32Array(n);
  const limiter=createModule('vector-ld1',{maxFrames:block,params:{ceiling:0}});
  const p=new ParallelFX([{id:'dry',gain:.5},{id:'wet',gain:.5,effects:[limiter]}],{sampleRate:fs,maxFrames:block,outputDb:0});
  assert.equal(p.latencyFrames,144);for(let i=0;i<n;i+=block)p.process([a.subarray(i,i+block),a.subarray(i,i+block)],[left.subarray(i,i+block),right.subarray(i,i+block)]);assert.ok(Math.abs(left[164]-.3)<1e-6);assert.equal(peak(left),left[164]);});
test('sample-addressed parameter automation applies exact values and validates length',()=>{const e=createModule('ferrum',{maxFrames:8,params:{mix:0}}),a=new Float32Array(8).fill(.25),o=[new Float32Array(8),new Float32Array(8)];e.process([[a,a]],o,[],{output:Float32Array.from([0,0,0,0,-6,-6,-6,-6])});assert.ok(Math.abs(o[0][3]-.25)<1e-6);assert.ok(Math.abs(o[0][4]-.25*db(-6))<1e-6);assert.throws(()=>e.process([[a]],o,[],{output:[1,2]}));});
test('parameters at both bounds produce finite short renders',()=>{for(const m of catalog){for(const end of ['min','max']){const params=Object.fromEntries(Object.entries(m.parameters).map(([k,s])=>[k,k==='bypass'?0:s[end]]));const e=createModule(m.id,{maxFrames:128,params});const n=4096,a=sine(n,48000,997,.15);const ev=m.kind==='instrument'?[{frame:0,type:'noteOn',note:67,id:'t'}]:[];let o=render(e,{frames:n,events:ev,main:[a,a],sidechain:[a,a]});assert.ok(o[0].every(Number.isFinite),m.id);assert.equal(e.faults,0,m.id);assert.ok(peak(o[0])<64,m.id);}}});
test('clap exact onset frames and hi-hat choke',()=>{let e=createModule('elev-cl4',{maxFrames:128});const o=[new Float32Array(128),new Float32Array(128)];e.process([],o,[{type:'trigger',offset:0,id:'cl'}]);let v=e.voices.find(v=>v.active);assert.deepEqual(Array.from(v.data.subarray(0,4),t=>Math.round(t*48000)),[0,528,1104,1728]);e=createModule('helio-h8',{maxFrames:128});e.process([],o,[{type:'trigger',offset:0,id:'open',open:true}]);e.process([],o,[{type:'trigger',offset:0,id:'closed',open:false}]);assert.ok(e.voices.find(v=>v.id==='open').choke>0);e.process([],o);assert.equal(e.voices.find(v=>v.id==='open').active,false);});
test('reverb impulse has predelay and decaying tail',()=>{const n=144000,a=pulse(n);const out=fx('prisma-room',{mix:1,size:1,decay:1.8,preDelay:.018},48000,n,a)[0];assert.equal(peak(out.subarray(0,2352)),0);assert.ok(peak(out.subarray(2352,16000))>.001);assert.ok(rms(out,120000,144000)<rms(out,4000,28000)*.01);});
test('dry mix null on ferrum before output gain',()=>{const n=1024,a=sine(n,48000);const out=fx('ferrum',{mix:0,output:0},48000,n,a)[0];assert.ok(diff(out,a)<1e-8);});
