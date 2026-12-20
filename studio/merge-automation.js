import { automationIndex, interpolate, MAX_AUTOMATION_POINTS, targets } from './automation.js'
import { endOf } from './timeline.js'
import { uid } from './project.js'

const constant=(at,value,bypass=false)=>({at,value,curve:'step',tension:0,...(bypass?{bypass:true}:{})})

function copyWindow(points,lane,at,from,to) {
  let index=automationIndex(lane,from),left=from
  while(left<to) {
    const a=lane.points[index],b=lane.points[index+1]
    const edge=left<a.at?a.at:b?.at??to
    const right=Math.min(to,edge)
    const position=at+left-from
    if(left<a.at||!b||a.curve==='step'||a.bypass)points.push(constant(position,a.value,a.bypass))
    else {
      const t=(left-a.at)/(b.at-a.at),u=(right-a.at)/(b.at-a.at)
      const [lo,hi]=a.range??[0,1]
      const point={at:position,value:interpolate(a,b,t),curve:a.curve,tension:a.tension,toValue:interpolate(a,b,u)}
      if(t!==0||u!==1||a.range)point.range=[lo+(hi-lo)*t,lo+(hi-lo)*u]
      points.push(point)
    }
    if(points.length>=MAX_AUTOMATION_POINTS)throw Error('The merged clip has too many automation points')
    if(b&&right===b.at)index++
    left=right
  }
}

export function mergePatternAutomation(p,clips,row,{start,length,pattern}) {
  const references=new Set(clips.map(c=>c.pattern)),specs=targets(p),groups=new Map()
  for(const lane of p.lanes??[])if(lane.enabled&&references.has(lane.scope)&&specs.get(lane.target)?.row===row) {
    if(!groups.has(lane.target))groups.set(lane.target,new Map())
    groups.get(lane.target).set(lane.scope,lane)
  }
  if((p.lanes?.length??0)+groups.size>128)throw Error('The merge would exceed 128 automation lanes')
  const lanes=[]
  for(const [target,bank] of groups) {
    const {value,spec}=specs.get(target),points=[]
    let position=start
    for(const clip of clips) {
      if(position<clip.start)points.push(constant(position-start,value,true))
      const lane=bank.get(clip.pattern)
      if(!lane)points.push(constant(clip.start-start,value,true))
      else for(let at=0,offset=clip.offset;at<clip.length;offset=0) {
        const duration=Math.min(clip.period-offset,clip.length-at)
        copyWindow(points,lane,clip.start-start+at,offset,offset+duration)
        at+=duration
      }
      position=endOf(clip)
    }
    const last=points.at(-1)
    points.push(constant(length,last.toValue??last.value,last.bypass))
    lanes.push({id:uid(),target,scope:pattern,enabled:true,min:spec.min,max:spec.max,points})
  }
  return lanes
}
