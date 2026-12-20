// Render same core as worklet, with absolute-frame events and optional global automation arrays.
export function render(engine,{frames,blockSize=128,events=[],main=null,sidechain=null,automation={}}){
  if(!Number.isInteger(frames)||frames<0||blockSize>engine.maxFrames||blockSize<1)throw RangeError('render arguments');
  const output=[new Float32Array(frames),new Float32Array(frames)];
  const ordered=events.map((event,i)=>({...event,_order:i})).sort((a,b)=>a.frame-b.frame||a._order-b._order);
  if(ordered.some(e=>!Number.isInteger(e.frame)||e.frame<0||e.frame>=frames))throw RangeError('absolute frame outside render');
  let cursor=0;
  for(let start=0;start<frames;start+=blockSize){
    const end=Math.min(start+blockSize,frames),ev=[],params={};
    while(cursor<ordered.length&&ordered[cursor].frame<end){const e=ordered[cursor++];ev.push({...e,offset:e.frame-start});}
    for(const [k,v] of Object.entries(automation))params[k]=v.length===1?v:v.subarray(start,end);
    engine.process([main?.map(c=>c.subarray(start,end)),sidechain?.map(c=>c.subarray(start,end))],
      output.map(c=>c.subarray(start,end)),ev,params);
  }
  return output;
}
