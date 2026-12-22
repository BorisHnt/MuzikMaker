import test from 'node:test'
import assert from 'node:assert/strict'
import {createModule} from '../src/index.js'
import {render} from '../src/offline.js'
import {ResidualSplit} from '../src/instruments/abyss-b16.js'
import {presets,laneKeys,defaults} from '../src/instruments/abyss-parameters.js'
const peak=x=>x.reduce((p,v)=>Math.max(p,Math.abs(v)),0)
const note=(fs,params,bpm=80)=>{const unit=createModule('abyss-b16',{sampleRate:fs,params});unit.bpm=bpm;return render(unit,{frames:fs*2,events:[{frame:0,type:'noteOn',id:'n',note:36,velocity:1},{frame:fs*1.5,type:'noteOff',id:'n'}]})}
test('Abyss residual crossover sums exactly to input',()=>{const s=new ResidualSplit();for(let i=0;i<8000;i++){const x=Math.sin(i*.1)+Math.sin(i*.65);const b=s.next(x,.015,.05,.22);assert.ok(Math.abs(b[0]+b[1]+b[2]+b[3]-x)<1e-12)}})
test('Abyss protected pure sub stays mono, centered and audible',()=>{for(const fs of [44100,48000]){const [l,r]=note(fs,presets['PURE / Sub Foundation']);assert.ok(peak(l)>.05);assert.deepEqual(l,r);assert.ok(peak(l)<1);assert.ok(peak(l.slice(-1000))<1e-5)}})
test('All Abyss presets remain finite and sustain notes at two sample rates',()=>{for(const fs of [44100,48000])for(const [name,params] of Object.entries(presets)){const out=note(fs,params);assert.ok(out[0].every(Number.isFinite),name);assert.ok(peak(out[0])<1,name);assert.ok(peak(out[0].slice(fs,fs*1.4))>.015,name)}})
test('Abyss lane edits audibly alter output and destinations are valid',()=>{const a=note(48000,{});const edits={lane4On:1,lane4Depth:1,lane4Target:3};for(const k of laneKeys[4].points)edits[k]=1;const b=note(48000,edits);assert.ok(a[0].some((x,i)=>Math.abs(x-b[0][i])>.02));assert.equal(laneKeys.length,16);assert.equal(Object.keys(defaults).length,Object.keys(createModule('abyss-b16').schema).length)})
