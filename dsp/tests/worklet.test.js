import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog} from '../src/index.js';
test('worklet adapter wiring in simulated AudioWorklet scope (not real browser)',async()=>{
  const processors=new Map();
  globalThis.sampleRate=48000;globalThis.currentFrame=0;
  globalThis.registerProcessor=(id,ctor)=>processors.set(id,ctor);
  globalThis.AudioWorkletProcessor=class{constructor(){this.messages=[];this.port={postMessage:m=>this.messages.push(m),onmessage:null};}};
  await import('../src/worklet.js');
  assert.equal(processors.size,catalog.length);
  for(const item of catalog){
    globalThis.currentFrame=0;
    const ctor=processors.get('mm-'+item.id),node=new ctor({processorOptions:{seed:22}});
    const parameters=Object.fromEntries(ctor.parameterDescriptors.map(p=>[p.name,new Float32Array([p.defaultValue])]));
    if(item.kind==='instrument')node.port.onmessage({data:{type:'schedule',events:[{frame:0,type:'noteOn',note:57,velocity:.8,id:'a'},{frame:256,type:'noteOff',note:57,id:'a'}]}});
    let max=0;
    for(let i=0;i<256;i++){
      globalThis.currentFrame=i*128;
      const a=Float32Array.from({length:128},(_,j)=>.2*Math.sin((i*128+j)*2*Math.PI*997/48000)),out=[new Float32Array(128),new Float32Array(128)];
      assert.equal(node.process(item.kind==='effect'?[[a,a]]:[],[out],parameters),true,item.id);
      for(const ch of out)for(const v of ch){assert.ok(Number.isFinite(v));max=Math.max(max,Math.abs(v));}
    }
    assert.ok(max>1e-5,item.id+' rendered no audio');
    assert.ok(node.messages.some(m=>m.type==='ready'));
    assert.equal(node.messages.filter(m=>m.type==='error').length,0);
  }
  globalThis.currentFrame=0;
  const Atlas=processors.get('mm-atlas-s2'),atlas=new Atlas({});
  atlas.port.onmessage({data:{type:'schedule',events:[
    {frame:0,type:'noteOn',id:'held',note:57},
    {frame:64,type:'noteTransition',fromId:'held',id:'up',note:69,glideSteps:1}
  ]}});
  atlas.process([],[[new Float32Array(128),new Float32Array(128)]],{});
  const voice=atlas.core.voices.find(v=>v.id==='up');
  assert.equal(atlas.dropped,0);
  assert.ok(voice.note>57&&voice.note<69);
  delete globalThis.registerProcessor;delete globalThis.AudioWorkletProcessor;delete globalThis.sampleRate;delete globalThis.currentFrame;
});
