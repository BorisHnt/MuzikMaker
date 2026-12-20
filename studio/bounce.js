import { Engine } from './engine.js'

export function bounce(project, rate=48000) {
  const engine = new Engine(rate)
  // A rehearsal loop never crops or repeats part of the exported song.
  const a=project.arrangement
  engine.update(a?.loop.enabled?{...project,arrangement:{...a,loop:{...a.loop,enabled:false}}}:project)
  const frames = Math.round(engine.duration*engine.steps)
  if(frames>rate*300) throw Error('WAV export is limited to five minutes.')
  const bytes = new ArrayBuffer(44+frames*4)
  const view = new DataView(bytes)
  const label = (at,s) => [...s].forEach((c,i)=>view.setUint8(at+i,c.charCodeAt(0)))
  const u32 = (at,n) => view.setUint32(at,n,true)
  const u16 = (at,n) => view.setUint16(at,n,true)
  label(0,'RIFF'); u32(4,bytes.byteLength-8); label(8,'WAVEfmt ')
  u32(16,16); u16(20,1); u16(22,2); u32(24,rate); u32(28,rate*4)
  u16(32,4); u16(34,16); label(36,'data'); u32(40,frames*4)
  const out = [new Float32Array(128),new Float32Array(128)]
  const latency = engine.limiter.latencyFrames
  for(let base=-latency;base<frames;base+=128) {
    engine.render(out,true)
    for(let i=Math.max(0,-base);i<128 && base+i<frames;i++) {
      for(let ch=0;ch<2;ch++) view.setInt16(44+4*(base+i)+2*ch, Math.round(out[ch][i]*32767),true)
    }
  }
  return bytes
}
