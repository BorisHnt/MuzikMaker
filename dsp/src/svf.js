import { clamp } from './core.js'

export class SVF {
  constructor() { this.reset() }
  reset() { this.ic1=this.ic2=this.low=this.band=this.high=0 }
  set(rate,cutoff,q) {
    const g=Math.tan(Math.PI*clamp(cutoff,20,rate*.45)/rate)
    this.k=1/q
    this.a1=1/(1+g*(g+this.k))
    this.a2=g*this.a1
    this.a3=g*this.a2
  }
  next(x) {
    const v3=x-this.ic2
    const v1=this.a1*this.ic1+this.a2*v3
    const v2=this.ic2+this.a2*this.ic1+this.a3*v3
    this.ic1=2*v1-this.ic1
    this.ic2=2*v2-this.ic2
    this.low=v2
    this.band=this.k*v1
    this.high=x-this.band-v2
  }
}
