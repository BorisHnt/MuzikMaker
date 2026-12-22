import test from 'node:test'
import assert from 'node:assert/strict'
import {PerformanceLog,performanceSnapshot} from './performance-log.js'
const input={now:2000,active:true,playing:true,position:8,settings:{profileCpu:true},audio:{sampleRate:48000},
  performanceAt:1500,performance:{mode:'rolling',bufferBytes:8192,queuedBytes:4096,profile:{available:true,load:20,units:[{id:'one',load:20}]}},heap:{usedJSHeapSize:1000}}
test('Performance history is bounded, compact and does not fabricate unavailable metrics',()=>{
  const log=new PerformanceLog(3)
  const snapshot=performanceSnapshot(input)
  for(let i=0;i<5;i++)log.append({...snapshot,timestamp:i})
  const report=log.read(snapshot,{limit:2})
  assert.deepEqual(report.history.map(s=>s.timestamp),[3,4])
  assert.deepEqual(log.read(snapshot,{limit:2,offset:1}).history.map(s=>s.timestamp),[2,3])
  assert.equal(report.latest.dsp.units.length,1)
  assert.equal(report.history[0].dsp.units,undefined)
  assert.equal(report.latest.memory.jsHeapUsedBytes,1000)
  assert.equal(report.latest.memory.jsHeapLimitBytes,null)
  assert.equal(report.latest.rolling.bufferBytes,8192)
  assert.equal(log.read(snapshot,{include_modules:false}).latest.dsp.units,undefined)
  assert.throws(()=>log.read(snapshot,{limit:61}))
  assert.throws(()=>log.read(snapshot,{include_modules:'false'}))
  assert.equal(performanceSnapshot({...input,now:5000,heap:null}).dsp,null)
  assert.equal(performanceSnapshot({...input,active:false}).rolling,null)
})
