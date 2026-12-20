import { dimensions } from './arranger.js'
import { byId, endOf, MAX_STEPS, ordered, sourcePeriod } from './timeline.js'
import { canSplitClip, copySelection, pasteClips, duplicateClips, extend, fits, growMidiCycle, insertClip, moveClips, placements, rememberMidiCycle, selection, splitClips, trim, unlinkClip } from './clips.js'
import { mergeMidiClips } from './merge-midi.js'

const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
const grid=(p,ui)=>p.division/Math.min(ui.grid,p.division)
const snap=(x,unit)=>Math.round(x/unit)*unit
const labelWidth=171

export function bindTimeline(main,ui,project,commit,notify,seek,position) {
  Object.assign(ui,{at:0,grid:4,selected:new Set(),wide:false,follow:true,arrFocus:true,cutClips:false})
  const $=s=>main.querySelector(s)
  let cancel,clipboard,previousClick,scroll=0,top=0
  function select(row,clips,open=true) {
    ui.row=row
    ui.selected=new Set(clips.map(c=>c.id))
    ui.clip=clips[0]?.id
    ui.editor=clips.length===1&&open?'clip':null
    ui.arrFocus=true
    ui.note=null
    ui.lane='velocity'
    ui.drumAuto=false
    if(clips.length)ui.at=clips[0].start
  }
  function beforeRender() {
    cancel?.()
    const p=project(),box=$('.arrangement')
    if(box){scroll=box.scrollLeft;top=box.scrollTop}
    if(ui.view!=='arranger')return
    ui.grid=Math.min(ui.grid,p.division)
    ui.barWidth??=dimensions(p,ui).bar
    ui.at=clamp(ui.at,0,MAX_STEPS-1)
    if(ui.editor==='automation'&&!byId(p.tracks[ui.row],ui.clip)) {
      ui.selected.clear()
      ui.clip=null
    }
    const items=selection(p,ui.selected)
    ui.selected=new Set(items.map(x=>x.c.id))
    if(!byId(p.tracks[ui.row],ui.clip)) {
      ui.clip=items[0]?.c.id
      if(items.length)ui.row=items[0].row
      if(ui.editor==='clip'&&!ui.clip)ui.editor=null
    }
  }
  function mount() {
    const box=$('.arrangement')
    if(!box)return
    const p=project(),{px,steps}=dimensions(p,ui)
    const map=$('.map'),view=map.querySelector('i')
    const width=box.clientWidth-labelWidth
    function update() {
      view.style.left=100*box.scrollLeft/(steps*px)+'%'
      view.style.width=100*width/(steps*px)+'%'
      $('.overview small').textContent=+(width/(px*p.division)).toFixed(1)+' bars visible'
    }
    box.scrollLeft=scroll
    box.scrollTop=top
    const marker=box.querySelector('.clip-cut-line')
    if(ui.cutClips) {
      box.onpointermove=e=>{
        const el=e.target.closest('[data-clip]'),hit=el&&clipCut(e,el.closest('.arr-lane'),el)
        marker.hidden=!hit
        if(hit) {
          marker.style.left=labelWidth+hit.at*px+'px'
          marker.style.top=el.closest('.arr-row').offsetTop+'px'
        }
      }
      box.onpointerleave=()=>{marker.hidden=true}
    }
    box.onscroll=()=>{
      marker.hidden=true
      update()
    }
    update()
    box.onwheel=e=>{
      if(!e.ctrlKey&&!e.metaKey)return
      e.preventDefault()
      zoom(e.deltaY<0?'in':'out',e.clientX)
    }
  }
  function cursor(at,playing) {
    const box=$('.arrangement')
    if(!box)return
    const {px,steps}=dimensions(project(),ui)
    $('.play-line').style.transform='translateX('+at*px+'px)'
    $('.time-ruler').style.setProperty('--play-x',at*px+'px')
    $('.map b').style.left=100*at/steps+'%'
    if(!cancel&&playing&&ui.follow&&(at*px<box.scrollLeft||at*px>box.scrollLeft+box.clientWidth-labelWidth-6))
      box.scrollLeft=at*px-30
  }
  function zoom(action,x) {
    const p=project(),box=$('.arrangement'),{bar,px}=dimensions(p,ui)
    const width=box.clientWidth-labelWidth
    const local=x===undefined?width/2:clamp(x-box.getBoundingClientRect().left-labelWidth,0,width)
    const anchor=(box.scrollLeft+local)/px
    ui.barWidth=action==='fit'?Math.min(384,width*p.division/p.arrangement.length):
      clamp(bar*(action==='in'?1.5:1/1.5),Math.min(12,width*p.division/p.arrangement.length),768)
    commit()
    $('.arrangement').scrollLeft=action==='fit'?0:anchor*dimensions(p,ui).px-local
  }
  function reveal() {
    const box=$('.arrangement'),c=$('[data-clip="'+ui.clip+'"]')
    if(!box||!c)return
    const rect=box.getBoundingClientRect(),r=c.getBoundingClientRect()
    if(r.left<rect.left+labelWidth)box.scrollLeft+=r.left-rect.left-labelWidth-12
    else if(r.right>rect.right)box.scrollLeft+=Math.min(r.left-rect.left-labelWidth-1,r.right-rect.right+18)
    if(r.top<rect.top+48||r.bottom>rect.bottom)box.scrollTop+=r.top-rect.top-52
  }
  function create(row,at,length,pattern) {
    const p=project(),t=p.tracks[row]
    if(length===undefined) {
      for(const c of t.clips)if(c.start<=at&&at<endOf(c))at=endOf(c)
    }
    const next=t.clips.find(c=>c.start>=at)
    const size=length??Math.min(pattern===undefined?p.length:sourcePeriod(p,t,pattern),(next?.start??MAX_STEPS)-at)
    select(row,[insertClip(p,t,at,size,pattern)])
  }
  function execute(fn) {
    try {fn()}catch(err){notify(err.message)}
    commit()
    reveal()
  }
  function jump(at) {
    const p=project()
    ui.at=at
    if(at>=p.arrangement.length)extend(p,at+1)
    if(at>=p.arrangement.loop.end)p.arrangement.loop.enabled=false
    seek(Math.min(p.arrangement.length-1,at))
  }
  function section(s) {
    const p=project(),a=p.arrangement
    const start=s?.start??Math.floor(position())
    if(start>=a.length)return
    s??=a.sections.find(x=>x.start===start)
    const name=prompt(s?'Section name · leave blank to remove':'Section name',s?.name??'')
    if(name===null)return
    if(s)a.sections.splice(a.sections.indexOf(s),1)
    if(name.trim())a.sections.push({start,name:name.trim().slice(0,32)})
    a.sections.sort(ordered)
    commit()
  }
  function clipCut(e,lane,el) {
    const p=project(),row=+lane.dataset.laneRow,c=byId(p.tracks[row],el.dataset.clip)
    const unit=e.altKey?1:grid(p,ui)
    const at=snap((e.clientX-lane.getBoundingClientRect().left)/dimensions(p,ui).px,unit)
    if(canSplitClip(c,at))return {c,row,at}
  }
  function action(act,row=ui.row) {
    const p=project(),a=p.arrangement,t=p.tracks[row],c=byId(t,ui.clip)
    const items=selection(p,ui.selected)
    if(act==='copy'||act==='cut') {
      if(!items.length)return
      clipboard=copySelection(p,items)
      if(act==='copy')return notify(items.length+' copied · Click empty space and press Ctrl + V')
      act='delete'
    }
    if(['in','out','fit'].includes(act))return zoom(act)
    if(act==='section')return section()
    execute(()=>{
      switch(act) {
        case 'wide': ui.wide=!ui.wide;ui.barWidth=undefined;break
        case 'follow': ui.follow=!ui.follow;break
        case 'loop':
          a.loop.enabled=!a.loop.enabled
          if(a.loop.enabled)jump(a.loop.start)
          break
        case 'loopSelection':
          if(!items.length){a.loop.enabled=!a.loop.enabled;if(a.loop.enabled)jump(a.loop.start);break}
          a.loop={enabled:true,start:Math.min(...items.map(x=>x.c.start)),end:Math.max(...items.map(x=>endOf(x.c)))}
          jump(a.loop.start);break
        case 'bars':
          extend(p,a.length+4*p.division)
          requestAnimationFrame(()=>{const box=$('.arrangement');if(box)box.scrollLeft=(a.length-4*p.division)*dimensions(p,ui).px})
          break
        case 'crop': {
          const last=Math.max(1,...p.tracks.map(t=>t.clips.length?endOf(t.clips.at(-1)):0),(a.sections.at(-1)?.start??0)+1,
            ...(p.lanes||[]).filter(l=>l.scope==='song').map(l=>l.points.at(-1).at))
          a.length=Math.min(a.length,Math.ceil(last/p.division)*p.division)
          a.loop.end=Math.min(a.length,a.loop.end)
          if(a.loop.start>=a.loop.end)a.loop.start=0
          if(position()>=a.length)jump(0)
          break
        }
        case 'track': select(row,[]);break
        case 'create': create(row,ui.at);break
        case 'edit': ui.editor=ui.editor==='clip'?null:'clip';break
        case 'close': ui.editor=null;break
        case 'automation': ui.editor=ui.editor==='automation'?null:'automation';break
        case 'unlink': unlinkClip(p,t,c);ui.note=null;break
        case 'cutTool': ui.cutClips=!ui.cutClips;break
        case 'split': {
          const at=Math.floor(position()),crossing=items.filter(({c})=>canSplitClip(c,at))
          if(!items.length)break
          const pieces=splitClips(p,crossing,at)
          select(crossing[0].row,pieces)
          break
        }
        case 'merge':
          if(items.length>=2)select(items[0].row,[mergeMidiClips(p,items)])
          break
        case 'paste':
          if(clipboard)select(row,pasteClips(p,clipboard,row,ui.at))
          break
        case 'delete':
          for(const track of p.tracks)track.clips=track.clips.filter(x=>!ui.selected.has(x.id))
          select(row,[]);break
        case 'duplicate':
          if(items.length)select(items[0].row,duplicateClips(p,items))
          break
        case 'left': case 'right':
          if(items.length)select(items[0].row,moveClips(p,items,(act==='left'?-1:1)*grid(p,ui)),!!ui.editor)
          break
      }
    })
  }
  function change(el) {
    const key=el.dataset.arrField,p=project(),t=p.tracks[ui.row],c=byId(t,ui.clip)
    execute(()=>{
      if(key==='snap'){ui.grid=+el.value;return}
      if(key==='insert'){if(el.value!=='')create(ui.row,ui.at,undefined,+el.value);return}
      if(key==='name'){c.name=el.value.trim().slice(0,32)||c.name;return}
      if(!el.value)return
      const value=clamp(Math.round(+el.value),+el.min,+el.max)
      const next={...c,[key]:key==='start'?value-1:value}
      if(key==='length')growMidiCycle(p,t,c,next)
      const periodChanged=next.period!==c.period
      next.offset%=next.period
      if(!fits(t,next,new Set([c.id])))throw Error('This range overlaps another clip or exceeds the timeline')
      Object.assign(c,next)
      if(periodChanged)rememberMidiCycle(t,c)
      t.clips.sort(ordered)
      extend(p,endOf(c))
      ui.at=c.start
    })
  }
  function keydown(e) {
    if(cancel&&e.key==='Escape'){cancel();return true}
    if(ui.cutClips&&ui.arrFocus&&e.key==='Escape'){action('cutTool');return true}
    if(!ui.arrFocus)return false
    const key=e.key.toLowerCase()
    const act=(e.ctrlKey||e.metaKey)?{d:'duplicate',e:'split',j:'merge',l:'loopSelection',c:'copy',x:'cut',v:'paste'}[key]:
      {delete:'delete',backspace:'delete',arrowleft:'left',arrowright:'right','+':'in','-':'out'}[key]
    if(!act)return false
    action(act)
    return true
  }

  function pointer(e) {
    ui.arrFocus=!e.target.closest('.dock')
    const lane=e.target.closest('.arr-lane'),ruler=e.target.closest('.time-ruler'),map=e.target.closest('.map')
    if(!lane&&!ruler&&!map)return false
    if(cancel)return true
    e.preventDefault()
    const p=project(),box=$('.arrangement'),{px,steps}=dimensions(p,ui)
    const row=lane?+lane.dataset.laneRow:ui.row
    const t=p.tracks[row],el=e.target.closest('[data-clip]'),c=byId(t,el?.dataset.clip)
    if(ui.cutClips&&c) {
      const hit=clipCut(e,lane,el)
      if(hit)execute(()=>select(row,splitClips(p,[hit],hit.at),false))
      return true
    }
    const edge=e.target.dataset.edge,copy=e.ctrlKey||e.metaKey
    const items=c&&ui.selected.has(c.id)&&!edge?selection(p,ui.selected):[{c,row}]
    const startX=e.clientX,startY=e.clientY,origin=box.scrollLeft
    const rect=box.getBoundingClientRect(),left=rect.left+labelWidth+1
    const unit=e.altKey?1:grid(p,ui)
    const time=x=>clamp(snap((x-left+box.scrollLeft)/px,unit),0,MAX_STEPS-1)
    const at=time(startX)
    let moved=false,apply,frame,last=e
    const ghosts=[]
    function ghost(i,r,clip,invalid=false) {
      const node=ghosts[i]??=document.createElement('div')
      node.className='arr-ghost'+(invalid?' invalid':'')
      node.style.left=clip.start*px+'px'
      node.style.width=clip.length*px+'px'
      node.textContent=labelTime(clip.start)+' · '+clip.length
      const lane=$('[data-lane-row="'+r+'"]')||ruler
      if(node.parentNode!==lane)lane.append(node)
    }
    function labelTime(at) {return 1+Math.floor(at/p.division)+'.'+(1+at%p.division)}
    function update(ev) {
      last=ev
      if(map) {
        const b=map.getBoundingClientRect()
        box.scrollLeft=(ev.clientX-b.left)/b.width*steps*px-(box.clientWidth-labelWidth)/2
        return
      }
      if(!moved&&Math.hypot(ev.clientX-startX,ev.clientY-startY)<4)return
      moved=true
      const to=time(ev.clientX)
      const delta=snap((ev.clientX-startX+box.scrollLeft-origin)/px,ev.altKey?1:unit)
      if(e.shiftKey&&lane) {
        const over=document.elementFromPoint(clamp(ev.clientX,left+1,rect.right-12),ev.clientY)?.closest('[data-lane-row]')
        const dest=over?+over.dataset.laneRow:row
        const first=Math.min(row,dest),last=Math.max(row,dest)
        const start=Math.min(at,to),length=Math.max(1,Math.abs(to-at))
        for(let i=first;i<=last;i++)ghost(i-first,i,{start,length})
        for(const extra of ghosts.slice(last-first+1))extra.remove()
        apply=()=>{
          const list=[]
          for(let i=first;i<=last;i++)for(const clip of p.tracks[i].clips)
            if(clip.start<start+length&&endOf(clip)>start)list.push({row:i,clip})
          select(list[0]?.row??row,list.map(x=>x.clip))
        }
      } else if(!c) {
        const start=Math.min(at,to),length=Math.max(1,Math.abs(to-at))
        if(ruler) {
          ghost(0,-1,{start,length})
          apply=()=>{
            extend(p,start+length)
            p.arrangement.loop={enabled:true,start,end:start+length}
            jump(start)
          }
        } else {
          ghost(0,row,{start,length},!fits(t,{start,length}))
          apply=()=>create(row,start,length)
        }
      } else if(edge) {
        const next=edge==='left'?trim(c,clamp(c.start+delta,0,endOf(c)-1),endOf(c)):
          trim(c,c.start,clamp(endOf(c)+delta,c.start+1,MAX_STEPS))
        if(edge==='right')growMidiCycle(p,t,c,next)
        const periodChanged=next.period!==c.period
        const valid=fits(t,next,new Set([c.id]))
        ghost(0,row,next,!valid)
        apply=()=>{
          if(!valid)throw Error('There is another clip in the way')
          Object.assign(c,next)
          if(periodChanged)rememberMidiCycle(t,c)
          extend(p,endOf(c))
          select(row,[c])
        }
      } else {
        const over=document.elementFromPoint(clamp(ev.clientX,left+1,rect.right-12),ev.clientY)?.closest('[data-lane-row]')
        const rows=over?+over.dataset.laneRow-row:0
        let valid=true
        try {placements(p,items,delta,rows,copy)}catch{valid=false}
        items.forEach(({c,row},i)=>ghost(i,clamp(row+rows,0,p.tracks.length-1),{...c,start:c.start+delta},!valid))
        apply=()=>select(items[0].row+rows,moveClips(p,items,delta,rows,copy))
      }
    }
    function autoScroll() {
      if(moved) {
        const x=last.clientX
        const dx=Math.min(0,x-left-20)||Math.max(0,x-rect.right+28)
        const old=box.scrollLeft,vertical=box.scrollTop
        box.scrollLeft+=clamp(dx,-16,16)
        if(c&&!edge) {
          const y=last.clientY
          box.scrollTop+=clamp(Math.min(0,y-rect.top-56)||Math.max(0,y-rect.bottom+18),-10,10)
        }
        if(old!==box.scrollLeft||vertical!==box.scrollTop)update(last)
      }
      frame=requestAnimationFrame(autoScroll)
    }
    function cleanup() {
      cancelAnimationFrame(frame)
      ghosts.forEach(g=>g.remove())
      window.removeEventListener('blur',cleanup)
      box.removeEventListener('pointermove',update)
      box.removeEventListener('pointerup',finish)
      box.removeEventListener('lostpointercapture',cleanup)
      if(box.hasPointerCapture(e.pointerId))box.releasePointerCapture(e.pointerId)
      cancel=null
    }
    function finish(ev) {
      update(ev)
      cleanup()
      if(map)return
      if(moved) {
        if(ev.clientY<rect.top||ev.clientY>rect.bottom||ev.clientX<left-10||ev.clientX>rect.right+10)return
        return execute(apply)
      }
      if(ruler) {
        jump(at)
        commit()
        return
      }
      if(c) {
        if(e.shiftKey) {
          if(ui.selected.has(c.id))ui.selected.delete(c.id)
          else ui.selected.add(c.id)
          const list=selection(p,ui.selected)
          select(list[0]?.row??row,list.map(x=>x.c))
        }else select(row,[c])
        commit()
        reveal()
        return
      }
      const now=performance.now()
      const twice=previousClick?.at===at&&previousClick.row===row&&now-previousClick.time<420
      previousClick=twice?null:{at,row,time:now}
      select(row,[])
      ui.at=at
      if(twice)execute(()=>create(row,at))
      else commit()
    }
    cancel=cleanup
    box.setPointerCapture(e.pointerId)
    box.addEventListener('pointermove',update)
    box.addEventListener('pointerup',finish)
    box.addEventListener('lostpointercapture',cleanup)
    window.addEventListener('blur',cleanup)
    if(map)update(e)
    else frame=requestAnimationFrame(autoScroll)
    return true
  }
  main.addEventListener('contextmenu',e=>{
    const track=e.target.closest('[data-arr=track]')
    if(track) {
      e.preventDefault()
      const t=project().tracks[+track.closest('[data-row]').dataset.row]
      t.name=prompt('Track name',t.name)?.trim().slice(0,24)||t.name
      commit()
      return
    }
    const el=e.target.closest('[data-section]')
    if(el){e.preventDefault();section(project().arrangement.sections[+el.dataset.section])}
  })
  function click(el,row) {
    if(el.dataset.section!==undefined){jump(project().arrangement.sections[+el.dataset.section].start);commit();return true}
    if(el.dataset.arr){action(el.dataset.arr,row);return true}
    if(el.dataset.clip){select(row,[byId(project().tracks[row],el.dataset.clip)]);commit();reveal();return true}
    return false
  }
  return {beforeRender,mount,cursor,pointer,click,change,keydown}
}
