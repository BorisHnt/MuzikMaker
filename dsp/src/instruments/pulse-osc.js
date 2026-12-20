import { TAU, clamp, osc, wrap } from '../core.js'

function edge(phase, delta) {
  if(phase<delta) return -((phase/delta-1)**2)
  if(phase>1-delta) return ((phase-1)/delta+1)**2
  return 0
}

export function pulseWave(phase, delta, shape, width=.5) {
  delta=clamp(Math.abs(delta),1e-8,.45)
  if(shape===4||shape===2) {
    const duty=shape===4?clamp(width,delta,1-delta):.5
    // Remove the duty-cycle DC bias before the filter and ring modulator.
    return (phase<duty?1:-1)+edge(phase,delta)-edge(wrap(phase-duty),delta)-(2*duty-1)
  }
  if(shape!==3)return osc(phase,delta,shape)
  // Integrate the smoothed square edges analytically to round the triangle's corners.
  const corner=t=>t<delta?delta*(1-t/delta)**3/3:
    t>1-delta?delta*(1+(t-1)/delta)**3/3:0
  return 1-4*Math.abs(phase-.5)+4*(corner(phase)-corner(wrap(phase+.5)))
}

export function displayWave(phase,shape,width) {
  return pulseWave(phase,.002,shape,width)
}

export function harmonicWave(phase,frequency,rate,gains,mode) {
  let sum=0, total=0
  for(let i=0;i<8;i++) {
    const n=i+1
    if(mode===1&&n%2===0||mode===2&&n%2===1)continue
    const weight=gains[i]*clamp((rate*.45-n*frequency)/(rate*.05),0,1)
    sum+=Math.sin(TAU*n*phase)*weight
    total+=gains[i]
  }
  return sum/Math.max(1,total)
}
