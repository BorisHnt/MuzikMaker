// Run from any path: node examples/render-demo.js
// Reproducible 4-bar loop (120 BPM, 48 kHz), original synthesized sounds only.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createModule} from '../src/index.js';
import {render} from '../src/offline.js';
import {ParallelFX} from '../src/parallel-fx.js';
const SR=48000,block=128,frames=384000;
const kickEvents=[],snareEvents=[],hatEvents=[],bassEvents=[];
for(let i=0;i<16;i++){
  const t=i*24000;kickEvents.push({frame:t,type:'trigger',id:'k'+i,note:36,velocity:1});
  if(i%2===1)snareEvents.push({frame:t,type:'trigger',id:'s'+i,velocity:.7});
  for(let j=0;j<2;j++)hatEvents.push({frame:t+j*12000,type:'trigger',id:'h'+i+'-'+j,velocity:j?.48:.35,open:j===1&&i%4===3});
  const notes=[36,36,39,34,36,43,39,34],note=notes[i%notes.length];
  bassEvents.push({frame:t+12000,type:'noteOn',id:'b'+i,note,velocity:.65},{frame:t+22400,type:'noteOff',id:'b'+i,note});
}
function track(id,events,params){return render(createModule(id,{sampleRate:SR,maxFrames:block,params,seed:197}),{frames,blockSize:block,events});}
const kick=track('orbital-k01',kickEvents,{level:-6,drive:3});
const snare=track('nightform-sn4',snareEvents,{level:-14});
const hat=track('helio-h8',hatEvents,{level:-17});
const bass=track('pulse-b1',bassEvents,{level:-12,cutoff:450});
const drum=[new Float32Array(frames),new Float32Array(frames)];for(let c=0;c<2;c++)for(let i=0;i<frames;i++)drum[c][i]=kick[c][i]+snare[c][i]+hat[c][i];
const group=new ParallelFX([{id:'dry',gain:.65},{id:'punch',gain:.2,effects:[createModule('vector-cp2',{params:{threshold:-18,ratio:6,attack:.004,release:.08,makeup:5}})]},{id:'drive',gain:.15,effects:[createModule('ferrum',{params:{drive:9,mix:1,tone:7000}})]}],{sampleRate:SR,maxFrames:block,outputDb:-3});
const mixed=[new Float32Array(frames),new Float32Array(frames)];
for(let i=0;i<frames;i+=block){const end=Math.min(frames,i+block);group.process(drum.map(a=>a.subarray(i,end)),mixed.map(a=>a.subarray(i,end)));}
const duck=render(createModule('pulse-sc1',{params:{amount:6}}),{frames,main:bass,sidechain:kick});
for(let c=0;c<2;c++)for(let i=0;i<frames;i++){const fade=Math.min(1,(frames-1-i)/480);mixed[c][i]=(mixed[c][i]+duck[c][i])*fade;}
const limiter=createModule('vector-ld1',{params:{ceiling:-1,gain:2}});
const padded=mixed.map(a=>{let b=new Float32Array(frames+limiter.latencyFrames);b.set(a);return b;});
const limited=render(limiter,{frames:padded[0].length,main:padded}).map(a=>a.subarray(limiter.latencyFrames));
const n=limited[0].length,buf=Buffer.alloc(44+n*4);
buf.write('RIFF',0);buf.writeUInt32LE(buf.length-8,4);buf.write('WAVEfmt ',8);buf.writeUInt32LE(16,16);buf.writeUInt16LE(1,20);buf.writeUInt16LE(2,22);buf.writeUInt32LE(SR,24);buf.writeUInt32LE(SR*4,28);buf.writeUInt16LE(4,32);buf.writeUInt16LE(16,34);buf.write('data',36);buf.writeUInt32LE(n*4,40);
let peak=0;for(let i=0;i<n;i++)for(let c=0;c<2;c++){let s=limited[c][i];peak=Math.max(peak,Math.abs(s));buf.writeInt16LE(Math.round(Math.min(1,Math.max(-1,s))*32767),44+i*4+c*2);}
const path=fileURLToPath(new URL('../examples/reference-loop.wav',import.meta.url));fs.writeFileSync(path,buf);console.log(JSON.stringify({frames:n,sampleRate:SR,bpm:120,peakDbFS:20*Math.log10(peak),durationSeconds:n/SR,path},null,2));
