import { createModule } from '../dsp/src/index.js'
import { clamp, TAU, db } from '../dsp/src/core.js'
import { reductionDb } from '../dsp/src/effects/vector-cp2.js'

// Only redraw the plot data. Keep the Penpot grids, masks, glow and stroke styles.
function curve(x,width,fn,points=Math.ceil(width/2)) {
  let d=''
  for(let i=0;i<=points;i++){
    const t=i/points
    d+=(i?'L':'M')+(x+width*t).toFixed(2)+','+fn(t).toFixed(2)
  }
  return d
}
const plot=(path,d)=>path.setAttribute('d',d)
const traces=g=>[...g.querySelectorAll('path')].filter(path=>path.style.stroke && path.getAttribute('d').length>250)
function dot(el,x,y) {
  el.setAttribute('cx',x)
  el.setAttribute('cy',y)
}

function preview(u,g,x,y,w,h,seconds) {
  const count=Math.ceil(24000*seconds)
  const dsp=createModule(u.type,{sampleRate:24000,maxFrames:count,params:u.params})
  const signal=new Float32Array(count)
  dsp.process([], [signal], [{type:'trigger',offset:0,velocity:1}])
  let peak=.04
  for(const sample of signal)peak=Math.max(peak,Math.abs(sample))
  const d=curve(x,w,t=>y-h*signal[Math.floor(t*(count-1))]/peak)
  plot(traces(g).at(-1),d)
}

// Complex response of the exact biquad coefficients used by the DSP.
function response(f,hz) {
  const w=TAU*hz/48000, c=Math.cos(w), s=Math.sin(w)
  const magnitude=(a,b,d)=>Math.hypot((a+d)*c+b,(a-d)*s)
  return 20*Math.log10(Math.max(1e-8,magnitude(f.b0,f.b1,f.b2)/magnitude(1,f.a1,f.a2)))
}
const freq=t=>20*1000**t
const place=hz=>Math.log10(hz/20)/3

function equalizer(u,g,panel) {
  const filters=createModule(u.type,{params:u.params}).filters[0]
  const paths=traces(g)
  const dots=g.querySelectorAll('ellipse')
  const y=db=>112.5-clamp(db,-24,24)*1.5
  filters.forEach((f,i)=>{
    const hz=u.params['freq'+(i+1)]
    const x=23+700*place(hz),cy=y(response(f,hz))
    plot(paths[i],curve(23,700,t=>y(response(f,freq(t)))))
    dot(dots[2*i],x,cy)
    dot(dots[2*i+1],x,cy)
    const handle=panel.querySelector('[data-param="gain'+(i+1)+'"]')
    handle.style.left=(x-10)+'px'
    handle.style.top=(cy-10)+'px'
  })
  plot(paths[5],curve(23,700,t=>y(filters.reduce((total,f)=>total+response(f,freq(t)),0))))
}

function filter(u,g) {
  const f=createModule(u.type,{params:u.params}).banks[0][0]
  const y=t=>clamp(99-response(f,freq(t))*1.6,76,178)
  const t=place(u.params.cutoff),x=23+407*t
  const d=curve(23,407,y)
  const line=traces(g).at(-1)
  plot(line,d)
  const area=[...g.querySelectorAll('path')].find(path=>path.style.fillOpacity==='0.26')
  plot(area,d+'L430,179H23Z')
  const marker=[...g.querySelectorAll('path[style*="stroke:"]')].at(-1)
  plot(marker,'M'+x+',72V179')
  for(const el of g.querySelectorAll('ellipse'))dot(el,x,y(t))
  const hatch=[...g.querySelectorAll('path[style*="166, 129"]')]
  hatch.forEach((el,i)=>{
    const start=23+380*i/hatch.length
    const end=start+23
    plot(el,'M'+start+',179L'+end+','+Math.max(y((end-23)/407),108))
  })
}

function compressor(p,g) {
  const y=t=>{
    const level=t*60-60
    return clamp(176-(level+60-reductionDb(level,p.threshold,p.ratio,p.knee))*103/60,73,176)
  }
  const t=1+p.threshold/60,x=23+312*t
  plot(traces(g).at(-1),curve(23,312,y))
  plot([...g.querySelectorAll('path[style*="stroke:"]')].at(-1),'M'+x+',73V176')
  dot(g.querySelector('ellipse'),x,y(t))
}

function reverb(p,g) {
  const delay=p.preDelay/2.5
  const envelope=t=>t<delay?0:Math.exp(-6.908*(t-delay)*2.5/p.decay)
  plot(traces(g).at(-1),curve(27,276,t=>151-62*envelope(t)))
  for(const bar of g.querySelectorAll('rect[fill^="url"]')){
    const x=bar.x.baseVal.value
    const h=envelope((x-27)/276)*60*(.68+.27*Math.sin(x/p.size))
    bar.style.transformOrigin=x+'px 152px'
    bar.style.transform='scaleY('+h/bar.height.baseVal.value+')'
  }
}

function quantize(u,g) {
  const dsp=createModule(u.type,{params:u.params})
  const input=Float32Array.from({length:100},(_,i)=>-.64*Math.sin(i*.126)-.12*Math.sin(i*.42))
  const output=new Float32Array(100)
  dsp.process([[input]],[output])
  const paths=traces(g)
  plot(paths[0],curve(22,250,t=>95-33*input[Math.floor(t*99)]))
  plot(paths[1],Array.from(output,(v,i)=>(i?'V':'M22,')+(95-33*v).toFixed(2)+'h2.5').join(''))
}

export function paintPlot(panel,u,layer,bpm) {
  const p=u.params,g=layer(8)
  switch(u.type){
    case 'pulse-b1': {
      const wave=t=>[Math.sin(TAU*t),2*t-1,t<.5?1:-1,1-4*Math.abs(.5-t)][p.shape]
      plot(traces(g)[0],curve(27,266,t=>105+19*wave(t*4%1)*(1-p.envelope*t*.75),265))
      break
    }
    case 'elev-a3': {
      const center=clamp(Math.log(p.cutoff/20)/Math.log(8000/20),.05,.95)
      const peak=23*Math.sqrt(p.resonance/14)
      const y=t=>101-peak*Math.exp(-((t-center)**2)*180)+Math.min(69,160*Math.max(0,t-center))
      plot(traces(g)[0],curve(23,317,y))
      const marker=g.querySelector('path[stroke-dasharray]').parentElement.nextElementSibling.querySelector('path')
      const x=23+317*center
      plot(marker,'M'+x+',73V171')
      dot(g.querySelector('ellipse'),x,y(center))
      break
    }
    case 'atlas-s2': {
      const paths=g.querySelectorAll('path[style*="stroke:"]')
      const x=303+150*place(p.cutoff)
      plot(paths[paths.length-2],`M295,99H${x-6}L${x},${99-p.resonance}L466,128`)
      const a=535+54*Math.sqrt(p.attack/3), d=a+10+40*Math.sqrt(p.decay/4)
      const sustain=129-39*p.sustain
      plot(paths[paths.length-1],`M530,129L${a},90L${d},${sustain}H${696-48*Math.sqrt(p.release/5)}L705,129`)
      break
    }
    case 'nexus-f4': {
      const waves=g.querySelectorAll('path[style*="stroke-width: 1.5"]')
      waves.forEach((path,i)=>{
        const op=[2,3,4,1][i]
        const x=[75.6,177,278.4,177][i],y=i===3?193:105
        plot(path,curve(x,30,t=>y-(2+6*Math.min(1,p['index'+op]))*Math.sin(t*TAU*p['ratio'+op]),96))
      })
      break
    }
    case 'orbital-k01': preview(u,layer(7),30,132,290,36,clamp(p.decay*3,.16,.55)); break
    case 'nightform-sn4': preview(u,layer(12),28,202,280,6,.45);break
    case 'elev-cl4': {
      const pulses=traces(g)
      const template=pulses[0]
      while(pulses.length<p.voices){
        const copy=template.cloneNode()
        g.append(copy);pulses.push(copy)
      }
      pulses.forEach((el,i)=>{
        el.style.display=i<p.voices?'':'none'
        const start=31+i*88*p.spread/(1+Math.max(0,p.voices-4))
        const x=Math.min(start,322)
        const width=Math.min(349-x,80+220*p.tail)
        plot(el,curve(x,width,t=>115+34*Math.exp(-t*5)*
          Math.sin(318*t+i)*(.55+.45*Math.sin(71*t))*(.6+p.air)))
      })
      break
    }
    case 'chroma-eq5': equalizer(u,g,panel);break
    case 'atlas-f2': filter(u,g);break
    case 'vector-cp2': compressor(p,g);break
    case 'prisma-room': reverb(p,layer(9));break
    case 'dither-bx8': quantize(u,layer(11));break
    case 'relay-dl4': {
      const time=p.sync?60*p.division/bpm:p.time
      const gap=clamp(120*time,8,66)
      g.querySelectorAll('rect[width="4"]').forEach((el,i)=>{
        const h=78*p.feedback**i
        el.setAttribute('x',38+gap*i)
        el.setAttribute('height',h)
        el.setAttribute('y',162.32-h)
        el.style.fill=i%2 && p.pingPong?'#a56b53':'#468281'
      })
      break
    }
    case 'prisma-ch3':
      traces(g).forEach((el,i)=>plot(el,curve(25,385,t=>
        102+i*11+Math.sqrt(p.depth/.012)*22*Math.sin(TAU*(t*(1+p.rate)+i*p.spread*.4)))))
      break
    case 'pulse-sc1': {
      const d=curve(24,406,t=>{
        const dt=t*4%1*60/bpm
        const rise=1-Math.exp(-dt/p.attack)
        const fall=Math.exp(-Math.max(0,dt-p.hold-p.attack)/p.release)
        return 88+94*(1-db(-p.amount*rise*fall))
      },400)
      for(const path of traces(g))plot(path,d)
      const fill=g.querySelector('path[style*="fill-opacity: 0.13"]')
      plot(fill,d+'L430,72H24Z')
    }
  }
}

export function limiterTrace(g) {
  const history=Array.from({length:90},()=>[0,0,0])
  const paths=traces(g)
  return stats=>{
    if(!stats)history.forEach(v=>v.fill(0))
    else {
      history.shift()
      history.push([stats.input,stats.peak,stats.reduction])
    }
    const points=Array.from({length:3},(_,i)=>curve(28,353,t=>{
      const value=history[Math.round(t*89)][i]
      return i===2?151+clamp(value,0,12):142-60*clamp(value,0,1)
    },89))
    paths.forEach((path,i)=>plot(path,points[i===0?0:i<4?1:2]))
  }
}
