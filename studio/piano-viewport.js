export const pitchRows=128
export const topPitch=pitchRows-1
export const baseRowHeight=18
const keyboardWidth=64, rulerHeight=44
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value))

export function savePianoScroll(main,ui) {
  const roll=main.querySelector('.roll')
  if(roll)(ui.pianoScroll??=new Map()).set(roll.dataset.roll,[roll.scrollLeft,roll.scrollTop])
}

export function revealPianoPitch(main,note) {
  const roll=main.querySelector('.roll'),key=roll?.querySelector(`.ivory [data-pitch="${note}"]`)
  if(!key)return
  const bounds=roll.getBoundingClientRect(),row=key.getBoundingClientRect()
  const footer=roll.querySelector('.velocities')?.offsetHeight??0
  if(row.top<bounds.top+rulerHeight||row.bottom>bounds.bottom-footer)
    roll.scrollTop+=row.top-bounds.top-(roll.clientHeight+rulerHeight-footer-row.height)/2
}

export function mountPianoViewport(main,ui) {
  const roll=main.querySelector('.roll')
  if(!roll)return
  const score=roll.querySelector('.score'),steps=+roll.dataset.steps
  const zoom=ui.pianoZoom??={step:23,row:baseRowHeight}
  const fit=()=>Math.max(.25,(roll.clientWidth-keyboardWidth)/steps)
  function apply() {
    roll.style.setProperty('--step-width',zoom.step+'px')
    roll.style.setProperty('--pitch-height',zoom.row+'px')
    roll.style.setProperty('--pitch-scale',zoom.row/baseRowHeight)
  }
  apply()
  const saved=ui.pianoScroll?.get(roll.dataset.roll)
  if(saved)[roll.scrollLeft,roll.scrollTop]=saved
  else roll.scrollTop=(topPitch-Number(roll.dataset.startPitch))*zoom.row

  function resize(axis,factor,point) {
    const horizontal=axis==='x'
    const bounds=roll.getBoundingClientRect()
    const anchor=horizontal
      ?clamp((point?.clientX??bounds.left+(roll.clientWidth+keyboardWidth)/2)-bounds.left-keyboardWidth,0,roll.clientWidth-keyboardWidth)
      :clamp((point?.clientY??bounds.top+roll.clientHeight/2)-bounds.top-rulerHeight,0,roll.clientHeight-rulerHeight)
    if(horizontal) {
      const step=(roll.scrollLeft+anchor)/(score.offsetWidth/steps)
      zoom.step=factor==='fit'?fit():clamp(Math.max(zoom.step,fit())*factor,fit(),160)
      apply()
      roll.scrollLeft=factor==='fit'?0:step*score.offsetWidth/steps-anchor
    }else{
      const row=(roll.scrollTop+anchor)/zoom.row
      zoom.row=clamp(zoom.row*factor,9,40)
      apply()
      roll.scrollTop=row*zoom.row-anchor
    }
  }

  for(const button of main.querySelectorAll('[data-roll-zoom]')) {
    const [axis,direction]=button.dataset.rollZoom.split(':')
    button.onclick=()=>resize(axis,direction==='fit'?'fit':direction==='in'?1.25:.8)
  }
  roll.addEventListener('wheel',e=>{
    if(roll.querySelector('.editing-note,.linking'))return
    if(e.ctrlKey||e.metaKey) {
      e.preventDefault()
      if(e.deltaY)resize(e.shiftKey?'y':'x',e.deltaY<0?1.18:1/1.18,e)
    }else if(e.shiftKey&&e.deltaY&&!e.deltaX) {
      e.preventDefault()
      roll.scrollLeft+=e.deltaY*(e.deltaMode===1?18:e.deltaMode===2?roll.clientWidth:1)
    }
  },{passive:false})
}
