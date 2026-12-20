export const routeModes=['Off','PM','FM','Ring']
export const routeKeys=Array.from({length:16},(_,i)=>{
  const src=Math.floor(i/4),dst=i%4, prefix='edge'+(src+1)+(dst+1)
  return {src,dst,mode:prefix+'Mode',amount:prefix+'Amount',delay:prefix+'Delay',hz:prefix+'Hz',frequency:prefix+'Frequency'}
})
export const graphKeys=new Set(routeKeys.flatMap(e=>[e.mode,e.delay]))
const PM=1,FM=2,RM=3
// The patch presets use one-based operator labels.
export const algorithms=[
  ['Deep Chain',[1,2,3,4],[[2,1,1],[3,2,2],[4,3,.5]],[[1,1]]],
  ['Trident',[1,2,3,5],[[2,1,1.2],[3,1,.6],[4,1,.2]],[[1,1]]],
  ['Twin Stacks',[1,2,1,3],[[2,1,1.4],[4,3,.8]],[[1,.85,-.35],[3,.7,.35]]],
  ['Ion Network',[1,2,3,1.5],[[4,2,.7],[3,2,.6,FM],[3,1,.4],[2,1,1.2],[4,4,.28,PM,1]],[[1,1],[2,.25,.24]]],
  ['Forked Carrier',[1,2,4,.5],[[4,2,1],[4,3,.7],[2,1,1.5],[3,1,.4]],[[1,1]]],
  ['Harmonic Quartet',[1,2,3,5],[],[[1,1],[2,.4],[3,.2],[4,.1]]],
  ['Mirror Split',[1,.5,1,2],[[4,1,1.2],[4,3,-1.2],[2,1,.4],[2,3,.4]],[[1,.8,-.52],[3,.62,.52]]],
  ['Inharmonic Glass',[1,1.413,2.618,4.07],[[4,3,.5],[3,1,1.3],[2,1,.3]],[[1,1,-.12],[2,.23,.43]]],
  ['Fractal Return',[1,2,1.5,3],[[4,3,1],[3,2,1],[2,1,1.2],[2,4,.15,PM,1]],[[1,1],[3,.19,.3]]],
  ['Ring Architect',[1,2,1.5,3],[[4,3,1],[2,1,.7],[3,1,.35,RM]],[[1,1],[3,.19,.3]]],
  ['Fixed Resonance',[1,2,3,4],[[4,1,60,FM,0,1],[3,2,.8],[2,1,.65]],[[1,1],[2,.2,.3]],[[3,670],[4,180]]],
  ['Pulse Cascade',[1,2,.5,4],[[4,2,.75],[3,2,1],[2,1,1.25]],[[1,1],[4,.23,.37]]]
]

export function algorithmPatch(index) {
  const definition=algorithms[index]
  if(!definition)throw Error('Unknown Nexus algorithm')
  const [,ratios,edges,carriers,fixed=[]]=definition
  const p={}
  for(const [i,ratio] of ratios.entries()) {
    const n=i+1
    Object.assign(p,{['ratio'+n]:ratio,['op'+n+'Mode']:0,['op'+n+'Output']:0,['op'+n+'Pan']:0})
  }
  for(const e of routeKeys)Object.assign(p,{[e.mode]:0,[e.amount]:0,[e.delay]:0,[e.hz]:0,[e.frequency]:0})
  for(const [src,dst,amount,mode=PM,delay=0,hz=0] of edges) {
    const e=routeKeys[(src-1)*4+dst-1]
    Object.assign(p,{[e.mode]:mode,[e.amount]:hz?0:amount,[e.delay]:delay,[e.hz]:hz,[e.frequency]:hz?amount:0})
  }
  for(const [op,gain,pan=0] of carriers)Object.assign(p,{['op'+op+'Output']:gain,['op'+op+'Pan']:pan})
  for(const [op,hz] of fixed)Object.assign(p,{['op'+op+'Mode']:1,['op'+op+'Hz']:hz})
  return p
}

export function compileNexusGraph(params) {
  const incoming=Array.from({length:4},()=>[])
  const outgoing=Array.from({length:4},()=>[])
  const degree=new Uint8Array(4)
  const returns=new Set()
  for(const edge of routeKeys) {
    const mode=params[edge.mode],delay=params[edge.delay]
    if(!mode)continue
    incoming[edge.dst].push({...edge,type:mode,delayed:delay===1})
    if(delay)returns.add(edge.src)
    else {
      degree[edge.dst]++
      outgoing[edge.src].push(edge.dst)
    }
  }
  const order=[]
  for(let i=3;i>=0;i--)if(!degree[i])order.push(i)
  for(let i=0;i<order.length;i++) {
    for(const dst of outgoing[order[i]])if(!--degree[dst])order.push(dst)
  }
  if(order.length!==4)throw Error('Nexus routing has an instantaneous cycle. Add a one-sample delay to a return.')
  return Object.freeze({order,incoming,returns:[...returns]})
}
