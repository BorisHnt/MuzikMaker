import {Engine} from './engine.js'
import {mixMetrics,spectrumMetrics,encodeWav} from './audio-analysis.js'
export function renderExcerpt({project,track,step,seconds,rate}){
  if(track){
    if(!project.tracks.some(t=>t.id===track))throw Error('Unknown track')
    project={...project,tracks:project.tracks.map(t=>({...t,solo:t.id===track,mute:t.id===track?false:t.mute}))}
  }
  if(project.arrangement?.loop.enabled)project={...project,arrangement:{...project.arrangement,loop:{...project.arrangement.loop,enabled:false}}}
  const engine=new Engine(rate);engine.update(project)
  if(!Number.isInteger(step)||step<0||step>=engine.steps)throw Error('Start step outside project')
  const count=Math.min(Math.round(rate*seconds),Math.floor((engine.steps-step)*engine.duration))
  const left=new Float32Array(count),right=new Float32Array(count),out=[new Float32Array(128),new Float32Array(128)]
  engine.seek(step)
  const latency=engine.limiter.latencyFrames
  for(let at=-latency;at<count;at+=128){
    engine.render(out,true)
    for(let i=Math.max(0,-at);i<128&&at+i<count;i++){left[at+i]=out[0][i];right[at+i]=out[1][i]}
  }
  return {left,right,rate}
}
export function inspectPCM({left,right,rate,mode}){
  const result={mix:mixMetrics(left,right,rate)}
  if(mode!=='mix')result.spectrum=spectrumMetrics(left,right,rate)
  if(mode==='audio')result.audio=encodeWav(left,right,rate)
  return result
}
if(typeof self!=='undefined')self.onmessage=({data})=>{
  try{const pcm=data.project?renderExcerpt(data):data;self.postMessage({ok:true,result:inspectPCM({...pcm,mode:data.mode})})}
  catch(e){self.postMessage({ok:false,error:String(e.message||e)})}
}
