// The FFT runs in the UI. The worklet only fills a fixed ring buffer.
export function spectrumAnalyzer(size=1024) {
  const re=new Float64Array(size),im=new Float64Array(size)
  const window=Float64Array.from({length:size},(_,i)=>(1-Math.cos(2*Math.PI*i/(size-1)))*.5)
  const bins=new Float32Array(size/2+1)
  return function analyze(samples,rate) {
    for(let i=0,j=0;i<size;i++) {
      re[j]=samples[i]*window[i]
      im[j]=0
      let bit=size>>1
      while(bit&&(j&bit)){j^=bit;bit>>=1}
      j^=bit
    }
    for(let len=2;len<=size;len*=2) {
      const half=len/2,w=-2*Math.PI/len,c=Math.cos(w),s=Math.sin(w)
      for(let start=0;start<size;start+=len) {
        let xr=1,xi=0
        for(let i=start;i<start+half;i++) {
          const j=i+half,rr=re[j]*xr-im[j]*xi,ii=re[j]*xi+im[j]*xr
          re[j]=re[i]-rr
          im[j]=im[i]-ii
          re[i]+=rr
          im[i]+=ii
          const next=xr*c-xi*s
          xi=xr*s+xi*c
          xr=next
        }
      }
    }
    let energy=0,high=0,magnitude=0,weighted=0
    for(let i=0;i<bins.length;i++) {
      const mag=Math.hypot(re[i],im[i])*(i===0||i===size/2?2:4)/(size-1)
      bins[i]=Math.max(-94,20*Math.log10(Math.max(1e-8,mag)))
      if(!i)continue
      const hz=i*rate/size
      magnitude+=mag
      weighted+=mag*hz
      energy+=mag*mag
      if(hz>=2000)high+=mag*mag
    }
    return {bins,centroid:energy>1e-9?weighted/magnitude:0,brightness:energy>1e-9?high/energy:0}
  }
}
