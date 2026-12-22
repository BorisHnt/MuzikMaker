import test from 'node:test'
import assert from 'node:assert/strict'
import {MonitorRing} from './audio-monitor-ring.js'
import {mixMetrics,spectrumMetrics,encodeWav} from './audio-analysis.js'
import {renderExcerpt,inspectPCM} from './audio-monitor-worker.js'
import {demo} from './project.js'
import {upgrade} from './timeline.js'
test('Monitor retains most recent stereo frames across wrap and clears on seek',()=>{
  const r=new MonitorRing(4,1)
  r.write([Float32Array.of(1,2,3),Float32Array.of(4,5,6)],3)
  r.write([Float32Array.of(7,8,9),Float32Array.of(10,11,12)],6)
  const pcm=r.read(1);assert.deepEqual([...pcm.left],[3,7,8,9]);assert.deepEqual([...pcm.right],[6,10,11,12])
  assert.equal(pcm.endFrame,6);assert.deepEqual([...r.read(.5,.25).left],[7,8]);assert.equal(r.status().allocatedBytes,32)
  r.clear();assert.throws(()=>r.read(1),/No audio/)
})
test('Stereo analysis detects sine, anti-phase signal and exact PCM header',()=>{
  const rate=48000,left=Float32Array.from({length:rate},(_,i)=>.5*Math.sin(2*Math.PI*1000*i/rate)),right=Float32Array.from(left,x=>-x)
  const mix=mixMetrics(left,right,rate);assert.equal(mix.peakDbfs,-6.02);assert.equal(mix.rmsDbfs,-9.03);assert.equal(mix.stereoCorrelation,-1)
  assert.equal(mix.sideEnergyPercent,100);assert.equal(mix.clippedSamples,0)
  const spectrum=spectrumMetrics(left,right,rate);assert.ok(Math.abs(spectrum.peaks[0].hz-1000)<rate/4096)
  const wav=encodeWav(left,right,rate);const bytes=Buffer.from(wav.data,'base64')
  assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.readUInt32LE(24),rate);assert.equal(bytes.readUInt32LE(40),rate*4)
  assert.equal(mixMetrics(new Float32Array(2),new Float32Array(2),rate).rmsDbfs,null)
})
test('Offline render isolates a track without editing project and produces stereo audio',()=>{
 const project=upgrade(demo()),original=JSON.stringify(project)
 const result=renderExcerpt({project,track:project.tracks[0].id,step:0,seconds:.25,rate:48000})
 assert.equal(JSON.stringify(project),original);assert.equal(result.left.length,12000);assert.ok(result.left.some(x=>x!==0));assert.ok(result.right.every(Number.isFinite))
 const info=inspectPCM({...result,mode:'audio'});assert.equal(info.audio.mimeType,'audio/wav');assert.equal(info.mix.durationSeconds,.25)
})
