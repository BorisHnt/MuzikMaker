// Analysis of actual PCM. All FFT/encoding work runs outside the audio thread.
const db=x=>x>0?20*Math.log10(x):null
const round=x=>Number.isFinite(x)?Math.round(x*100)/100:null
export function mixMetrics(left,right,rate){
  let ll=0,rr=0,lr=0,peakL=0,peakR=0,clipped=0,mid=0,side=0
  for(let i=0;i<left.length;i++){
    const l=left[i],r=right[i];ll+=l*l;rr+=r*r;lr+=l*r
    peakL=Math.max(peakL,Math.abs(l));peakR=Math.max(peakR,Math.abs(r))
    clipped+=Number(Math.abs(l)>=1)+Number(Math.abs(r)>=1)
    mid+=((l+r)/2)**2;side+=((l-r)/2)**2
  }
  const n=left.length,rms=Math.sqrt((ll+rr)/(2*n)),peak=Math.max(peakL,peakR)
  return {durationSeconds:n/rate,sampleRate:rate,peakDbfs:peak?round(db(peak)):null,
    rmsDbfs:rms?round(db(rms)):null,leftPeakDbfs:peakL?round(db(peakL)):null,rightPeakDbfs:peakR?round(db(peakR)):null,
    crestDb:rms&&peak?round(db(peak/rms)):null,stereoCorrelation:ll&&rr?round(lr/Math.sqrt(ll*rr)):null,
    sideEnergyPercent:mid+side?round(100*side/(mid+side)):null,clippedSamples:clipped,
    silence:peak===0,notes:'Sample peaks, unweighted RMS and stereo correlation; not true peak or LUFS.'}
}
export function fft(re,im){
  const n=re.length
  for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]]}}
  for(let size=2;size<=n;size*=2){
    const half=size/2
    for(let j=0;j<half;j++){
      const angle=-2*Math.PI*j/size,c=Math.cos(angle),s=Math.sin(angle)
      for(let i=j;i<n;i+=size){const k=i+half,ar=re[k]*c-im[k]*s,ai=re[k]*s+im[k]*c;re[k]=re[i]-ar;im[k]=im[i]-ai;re[i]+=ar;im[i]+=ai}
    }
  }
}
export function spectrumMetrics(left,right,rate){
  const n=4096, re=new Float64Array(n),im=new Float64Array(n),power=new Float64Array(n/2+1)
  const windows=Math.min(32,Math.max(1,Math.ceil(left.length/n)))
  let windowPower=0
  const w=Float64Array.from({length:n},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(n-1)))
  for(const x of w)windowPower+=x*x
  for(let k=0;k<windows;k++){
    const at=Math.round(Math.max(0,left.length-n)*k/Math.max(1,windows-1))
    // Sum channel powers rather than mono downmix; preserves anti-phase content.
    for(const channel of [left,right]){
      for(let i=0;i<n;i++){re[i]=(channel[at+i]??0)*w[i];im[i]=0}
      fft(re,im)
      for(let j=0;j<power.length;j++)power[j]+=(re[j]**2+im[j]**2)*(j===0||j===n/2?1:2)/(2*windows*n*windowPower)
    }
  }
  const edges=[0,20,60,120,250,500,1000,2000,4000,8000,16000,rate/2].filter((x,i,a)=>i===0||x>a[i-1]&&x<=rate/2)
  if(edges.at(-1)!==rate/2)edges.push(rate/2)
  const bands=edges.slice(0,-1).map((lo,i)=>({fromHz:lo,toHz:edges[i+1],energy:0}))
  let total=0,weighted=0;const peaks=[]
  for(let j=0;j<power.length;j++){const hz=j*rate/n,v=power[j];total+=v;weighted+=hz*v
    const band=bands.find(b=>hz>=b.fromHz&&(hz<b.toHz||hz===rate/2&&b.toHz===hz));if(band)band.energy+=v
    if(j>0&&j<power.length-1&&v>0&&v>power[j-1]&&v>=power[j+1])peaks.push({hz:round(hz),power:v})
  }
  return {fftSize:n,resolutionHz:rate/n,windows,centroidHz:total?round(weighted/total):null,
    bands:bands.map(({fromHz,toHz,energy})=>({fromHz,toHz,powerDbfs:energy?round(10*Math.log10(energy)):null,percent:total?round(100*energy/total):null})),
    peaks:peaks.sort((a,b)=>b.power-a.power).slice(0,12).map(({hz,power})=>({hz,powerDbfs:round(10*Math.log10(power))})),
    notes:'Hann-windowed mean stereo power, sampled across the excerpt; frequency bins are approximate.'}
}
// Bounded stereo PCM16 WAV. Native rate up to 48k; higher rates use interval averaging.
export function encodeWav(left,right,rate){
  const outputRate=Math.min(48000,rate),ratio=rate/outputRate,n=Math.floor(left.length/ratio)
  const bytes=new Uint8Array(44+n*4),v=new DataView(bytes.buffer)
  const tag=(at,s)=>{for(let i=0;i<s.length;i++)bytes[at+i]=s.charCodeAt(i)}
  tag(0,'RIFF');v.setUint32(4,bytes.length-8,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,2,true)
  v.setUint32(24,outputRate,true);v.setUint32(28,outputRate*4,true);v.setUint16(32,4,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,n*4,true)
  for(let i=0;i<n;i++)for(let ch=0;ch<2;ch++){
    const a=Math.floor(i*ratio),b=Math.max(a+1,Math.floor((i+1)*ratio)),src=ch?right:left
    let x=0;for(let j=a;j<b;j++)x+=src[j];x=Math.max(-1,Math.min(1,x/(b-a)))
    v.setInt16(44+i*4+ch*2,Math.round(x*(x<0?32768:32767)),true)
  }
  let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return {mimeType:'audio/wav',data:btoa(binary),sampleRate:outputRate,channels:2,durationSeconds:n/outputRate}
}
