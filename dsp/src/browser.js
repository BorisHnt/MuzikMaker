// Optional main-thread helper. Caller owns AudioContext resume and routing.
import {registry} from './index.js';
const loaded=new WeakMap();
export async function makeAudioNode(context,id,options={}){
  const entry=registry[id];if(!Object.hasOwn(registry,id))throw RangeError('unknown module '+id);
  if(!loaded.has(context))loaded.set(context,context.audioWorklet.addModule(new URL('./worklet.js',import.meta.url)));
  await loaded.get(context);
  const numberOfInputs=entry.kind==='instrument'?0:id==='pulse-sc1'?2:1;
  const node=new AudioWorkletNode(context,'mm-'+id,{numberOfInputs,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{seed:options.seed??1},parameterData:options.params??{}});
  return node;
}
export function schedule(node,context,events){node.port.postMessage({type:'schedule',events:events.map(({time,...e})=>({...e,frame:Math.round(time*context.sampleRate)}))});}
