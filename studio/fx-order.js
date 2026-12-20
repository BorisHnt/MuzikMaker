import { modules } from './project.js'

// Indices here refer to the final order, not to the gaps between modules.
export function moveEffect(track,from,to) {
  const fx=track.fx
  if(from===to || ![from,to].every(i=>Number.isInteger(i)&&i>=0&&i<fx.length))return false
  fx.splice(to,0,fx.splice(from,1)[0])
  return true
}

// Routing chips can wrap onto several lines. Pick the closest line first,
// then the insertion gap on that line. Rack panels form a single column.
export function dropPosition(rects,from,x,y,rack) {
  let first=0,last=rects.length-1
  if(!rack) {
    let distance=Infinity
    for(const [i,r] of rects.entries()) {
      const d=Math.max(0,r.top-y,y-r.bottom)
      if(d<distance) {first=last=i;distance=d}
      else if(d===distance && Math.abs(r.top-rects[first].top)<1)last=i
    }
  }
  let gap=first
  for(;gap<=last;gap++) {
    const r=rects[gap]
    // A header-to-header drag should work for both tall panels and folded strips.
    const forward=gap>from
    if(rack) {
      const edge=Math.min(16,(r.bottom-r.top)/2)
      if(y<(forward?r.top+edge:r.bottom-edge))break
    } else if(x<(r.left+r.right)/2+(forward?-1:1))break
  }
  return {to:gap>from?gap-1:gap,anchor:Math.min(gap,last),after:gap>last}
}

function handle(target) {
  const item=target.closest('[data-fx]')
  if(!item||target.closest('.rack-tools,.more,select,input,[data-act="bypass"]'))return
  if(item.matches('.route button')||target.closest('.fx-grip,.panel [data-act="fold"]')||
    target.matches('.fx .panel'))return item
}

export function bindEffectOrder(main,getProject,commit) {
  let cancel
  function move(item,to,keyboard=false) {
    const row=+item.closest('[data-row]').dataset.row
    const t=getProject().tracks[row]
    if(!moveEffect(t,+item.dataset.fx,to))return
    commit()
    requestAnimationFrame(()=>{
      const moved=main.querySelector(`[data-row="${row}"] [data-fx="${to}"]`)
      if(!moved)return
      if(keyboard) (moved.querySelector('[data-act="fold"]')||moved).focus({preventScroll:true})
      moved.scrollIntoView({block:'nearest',inline:'nearest'})
      moved.animate([{outline:'2px solid #79cfb7'},{outline:'2px solid transparent'}],400)
    })
  }

  main.addEventListener('keydown',e=>{
    if(!e.altKey || !['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return
    const item=handle(e.target)
    if(!item)return
    e.preventDefault()
    move(item,+item.dataset.fx+(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1),true)
  })

  main.addEventListener('pointerdown',start=>{
    if(start.button!==0||!start.isPrimary||cancel)return
    const item=handle(start.target)
    if(!item)return
    const chain=item.closest('[data-row]'), rack=chain.matches('article')
    const items=[...chain.querySelectorAll('[data-fx]')]
    if(items.length<2)return
    const track=getProject().tracks[+chain.dataset.row],from=+item.dataset.fx
    const name=modules.get(track.fx[from].type).name
    const listeners=new AbortController()
    const {signal}=listeners
    const ghost=document.createElement('div'),mark=document.createElement('div')
    ghost.className='fx-ghost'
    mark.className='fx-insertion'
    let dragging=false,frame,x=start.clientX,y=start.clientY

    function paint() {
      const bounds=chain.getBoundingClientRect()
      const rects=items.map(el=>el.getBoundingClientRect())
      const inside=x>=bounds.left-16 && x<=bounds.right+8 &&
        y>=(rack?rects[0].top-8:bounds.top) && y<=(rack?bounds.bottom+10:bounds.bottom)
      const {to,anchor,after}=dropPosition(rects,from,x,y,rack)
      const r=rects[anchor]
      mark.hidden=!inside||to===from
      ghost.classList.toggle('outside',!inside)
      const label=name+'  ·  '+(inside?track.name+'  /  '+(to+1)+' of '+items.length:'Outside chain')
      if(ghost.textContent!==label)ghost.textContent=label
      ghost.style.left=Math.max(4,Math.min(x+15,innerWidth-ghost.offsetWidth-6))+'px'
      ghost.style.top=Math.max(4,Math.min(y+16,innerHeight-42))+'px'
      const left=rack?r.left:after?r.right+4:r.left-6
      const top=rack?(after?r.bottom+2:r.top-5):r.top-2
      Object.assign(mark.style,{left:left+'px',top:top+'px',width:rack?r.width+'px':'3px',height:rack?'3px':(r.height+4)+'px'})
      return inside?to:from
    }

    function followPointer() {
      if(!item.isConnected)return cancel()
      const edge=54
      const dy=Math.max(-18,Math.min(18,(Math.min(0,y-edge)+Math.max(0,y-innerHeight+edge))*.35))
      if(rack && dy)window.scrollBy(0,dy)
      paint()
      frame=rack && dy?requestAnimationFrame(followPointer):0
    }

    cancel=()=>{
      listeners.abort()
      cancelAnimationFrame(frame)
      ghost.remove()
      mark.remove()
      item.classList.remove('moving-fx')
      document.body.classList.remove('dragging-fx')
      cancel=null
    }
    window.addEventListener('pointermove',e=>{
      if(e.pointerId!==start.pointerId)return
      x=e.clientX;y=e.clientY
      if(dragging) {
        if(!frame)frame=requestAnimationFrame(followPointer)
        return
      }
      if(Math.hypot(x-start.clientX,y-start.clientY)<5)return
      if(!item.isConnected || !(e.buttons&1))return cancel()
      dragging=true
      // Capture on the common container so release cannot click a fold or a route.
      main.setPointerCapture(start.pointerId)
      item.classList.add('moving-fx')
      document.body.classList.add('dragging-fx')
      document.body.append(mark,ghost)
      followPointer()
    },{signal})
    window.addEventListener('scroll',()=>{
      if(dragging&&!frame)frame=requestAnimationFrame(followPointer)
    },{signal})
    window.addEventListener('pointerup',e=>{
      if(e.pointerId!==start.pointerId)return
      x=e.clientX;y=e.clientY
      const to=dragging && item.isConnected?paint():from
      cancel()
      if(to!==from)move(item,to)
    },{signal})
    window.addEventListener('keydown',e=>{
      if(e.key==='Escape' && dragging) {
        e.preventDefault()
        e.stopPropagation()
        cancel()
      }
    },{signal,capture:true})
    window.addEventListener('blur',cancel,{signal})
    for(const type of ['pointercancel','lostpointercapture'])window.addEventListener(type,e=>{
      if(e.pointerId===start.pointerId)cancel()
    },{signal})
  })
  return ()=>cancel?.()
}
