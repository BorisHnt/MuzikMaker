// Browser adapter. Load via audioContext.audioWorklet.addModule(url).
// Test in actual browser before deployment. All parameter controls are AudioParams.
import {catalog,createModule} from './index.js';
for(const info of catalog){
  class MMProcessor extends AudioWorkletProcessor {
    static get parameterDescriptors(){return Object.entries(info.parameters).map(([name,s])=>({name,defaultValue:s.default,minValue:s.min,maxValue:s.max,automationRate:s.step?'k-rate':'a-rate'}));}
    constructor(options){super();const seed=options.processorOptions?.seed??1;this.core=createModule(info.id,{sampleRate,maxFrames:4096,seed});this.queue=[];this.events=[];this.dropped=0;this.nextMeter=0;
      this.port.onmessage=({data})=>{
        if(data?.type==='schedule'&&Array.isArray(data.events)){for(const e of data.events){if(this.queue.length>=4096){this.dropped++;break;}
          if(!Number.isSafeInteger(e.frame)||e.frame<0||!['noteOn','noteTransition','noteOff','trigger','glide','allNotesOff'].includes(e.type)){this.dropped++;continue;}this.queue.push({...e});}
          this.queue.sort((a,b)=>a.frame-b.frame);
        }else if(data?.type==='reset'){this.queue.length=0;this.core.reset(data.seed??seed);}
        else if(data?.type==='genomes'&&typeof this.core.setGenomes==='function'){try{this.core.setGenomes(data.a,data.b);}catch(e){this.port.postMessage({type:'error',message:String(e)});}}
      };
      this.port.postMessage({type:'ready',id:info.id,latencyFrames:this.core.latencyFrames,tailFrames:this.core.tailFrames});
    }
    process(inputs,outputs,parameters){
      const out=outputs[0];if(!out?.length)return true;const n=out[0].length;this.events.length=0;
      while(this.queue.length&&this.queue[0].frame<currentFrame+n){const e=this.queue.shift();if(e.frame<currentFrame)this.dropped++;e.offset=Math.max(0,e.frame-currentFrame);this.events.push(e);}
      try{this.core.process(inputs,out,this.events,parameters);}
      catch(e){for(const c of out)c.fill(0);this.port.postMessage({type:'error',message:String(e)});return false;}
      if(currentFrame>=this.nextMeter){this.nextMeter=currentFrame+Math.round(sampleRate/20);this.port.postMessage({type:'meter',peak:this.core.peak,reductionDb:this.core.reductionDb??0,lateOrDropped:this.dropped,faults:this.core.faults});}
      return true;
    }
  }
  registerProcessor('mm-'+info.id,MMProcessor);
}
