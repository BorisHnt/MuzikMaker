const seconds=value=>{
  const n=value??3
  if(typeof n!=='number'||!Number.isFinite(n)||n<.25||n>5)throw Error('seconds must be 0.25–5')
  return n
}
function workerTask(data,transfer=[]){
  const worker=new Worker(new URL('./audio-monitor-worker.js',import.meta.url),{type:'module'})
  let timer,rejectTask
  const promise=new Promise((resolve,reject)=>{
    rejectTask=reject
    timer=setTimeout(()=>{worker.terminate();reject(Error('Audio analysis timed out'))},30000)
    worker.onmessage=({data})=>{clearTimeout(timer);worker.terminate();data.ok?resolve(data.result):reject(Error(data.error))}
    worker.onerror=()=>{clearTimeout(timer);worker.terminate();reject(Error('Audio analysis worker failed'))}
    worker.postMessage(data,transfer)
  })
  return {promise,cancel(){clearTimeout(timer);worker.terminate();rejectTask(Error('Cancelled'))}}
}
export class AudioMonitor {
  constructor(audio){this.audio=audio;this.job=null}
  async monitor(args){
    if(!['start','stop','status'].includes(args.action))throw Error('Invalid monitor action')
    if(args.action==='status'&&!this.audio.node)return {enabled:false}
    return this.audio.monitorRequest(args.action)
  }
  async capture(name,args){
    const offset=args.offset_seconds??0
    if(typeof offset!=='number'||!Number.isFinite(offset)||offset<0||offset>=30)throw Error('offset_seconds must be 0–29.99')
    const pcm=await this.audio.monitorRequest('read',seconds(args.seconds),offset)
    const mode=name==='capture_audio'?'audio':name==='analyze_mix'?'mix':'spectrum'
    const task=workerTask({...pcm,mode},[pcm.left.buffer,pcm.right.buffer])
    const result=await task.promise
    return {source:'live master',offsetSeconds:offset,endAudioFrame:pcm.endFrame,...result}
  }
  render(args,project,playing){
    const action=args.action??'start'
    if(action==='read'||action==='cancel'){
      if(!this.job||args.job_id!==this.job.id)throw Error('Unknown render job')
      const j=this.job
      if(action==='cancel'){if(j.state==='pending')j.task.cancel();this.job=null;return {job_id:j.id,state:'cancelled'}}
      return {job_id:j.id,state:j.state,source:j.source,...(j.result??{}),...(j.error?{error:j.error}:{})}
    }
    if(action!=='start')throw Error('Invalid render action')
    if(playing)throw Error('Pause playback before offline rendering to avoid extra CPU load')
    if(this.job?.state==='pending')throw Error('A render is already running')
    const n=seconds(args.seconds),step=args.start_step??0
    if(!Number.isInteger(step)||step<0)throw Error('Invalid start step')
    if(args.track&&!project.tracks.some(t=>t.id===args.track))throw Error('Unknown track')
    const task=workerTask({project,track:args.track,step,seconds:n,rate:48000,mode:'audio'})
    const job=this.job={id:crypto.randomUUID(),state:'pending',task,source:{type:args.track?'offline solo track':'offline master',track:args.track??null,startStep:step,requestedSeconds:n,notes:'Seek-based render; effect tails from before the start may differ from live playback.'}}
    task.promise.then(result=>{job.state='ready';job.result=result},err=>{job.state='error';job.error=err.message})
    return {job_id:job.id,state:job.state,source:job.source}
  }
}
