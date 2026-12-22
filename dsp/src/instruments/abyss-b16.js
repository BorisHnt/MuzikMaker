import {MonoEngine,TAU,clamp,hz,osc,wrap,db,lerp,smoothCoef} from '../core.js'
import {schema,laneKeys,slotKeys,bandKeys,laneAt,rates} from './abyss-parameters.js'

// Complementary residual crossover. Band sum exactly reconstructs input
// before processing; no unaligned parallel IIR phase rotations.
export class ResidualSplit {
 constructor(){this.z=new Float64Array(6);this.out=new Float64Array(4)}
 reset(){this.z.fill(0)}
 next(x,a,b,c){const z=this.z,o=this.out;
  z[0]+=a*(x-z[0]);z[1]+=a*(z[0]-z[1]);
  z[2]+=b*(x-z[2]);z[3]+=b*(z[2]-z[3]);
  z[4]+=c*(x-z[4]);z[5]+=c*(z[4]-z[5]);
  o[0]=z[1];o[1]=z[3]-z[1];o[2]=z[5]-z[3];o[3]=x-z[5];return o
 }
}
export function engineWave(type,phase,delta,color,mod=0,phase2=phase){
 const a=TAU*phase
 switch(type){
  case 0:return Math.sin(a)
  case 1:return (osc(phase,delta,1)+osc(phase2,delta,1))*.5
  case 2:return Math.sin(a+(color*5+.1)*Math.sin(TAU*phase2)+mod)
  case 3:{let s=0,norm=0;const center=2+color*11;
   for(let h=1;h<=12;h++){if(h*delta>.43)break;const w=.12/h+Math.exp(-((h-center)**2)/5)/3+Math.exp(-((h-center*1.65)**2)/9)/5;s+=Math.sin(a*h)*w;norm+=w}return s/Math.max(1,norm)}
  case 4:return lerp(osc(phase,delta,1),osc(phase,delta,2),color)
  case 5:{let s=0;for(let h=1;h<=10&&h*delta<.44;h++)s+=Math.sin(a*h)*((1-color)**(h-1)*.65+color/h*.35);return s*.67}
  default:return lerp(Math.sin(a),osc(phase,delta,1),color)
 }
}
const fold=x=>1-Math.abs(((x+1)%4+4)%4-2)
export default class AbyssB16 extends MonoEngine{
 constructor(){super('abyss-b16',schema);this.target.level=this.p.level=-6;this.bpm=120}
 voiceAllocate(){super.voiceAllocate();this.splitL=new ResidualSplit();this.splitR=new ResidualSplit();this.mod=new Float64Array(18);this.nextMod=new Float64Array(18);this.co=new Float64Array(3);this.slotL=new Float64Array(4);this.slotR=new Float64Array(4);this.on=new Float64Array(4);this.bandOn=new Float64Array(4);this.smooth=1-smoothCoef(this.fs,.004)}
 voiceReset(){super.voiceReset();this.splitL.reset();this.splitR.reset();this.mod.fill(0);this.nextMod.fill(0);this.on.fill(0);this.bandOn.fill(0);this.powerMix=0;this.control=0;this.preL=this.preR=0}
 legato(v){if(v.glideTotal>0){v.glideTotal=v.glide=Math.max(1,Math.round(v.glideTotal*clamp(1+this.mod[2],.1,2)))}}
 setup(){this.splitL.reset();this.splitR.reset();this.nextMod.fill(0);this.mod.fill(0);this.control=0;this.preL=this.preR=0}
 voice(v){const p=this.p,m=this.mod,tr=this.nextMod,fs=this.fs;
  if((this.control++&15)===0){
   tr.fill(0)
   for(const k of laneKeys){if(!p[k.on])continue;const phase=v.t*this.bpm/60/rates[p[k.rate]]+p[k.phase]/360;const value=laneAt(p,k,phase);const dest=p[k.target];tr[dest]+=(dest===0||dest>=7&&dest<=10?value-1:value*2-1)*p[k.depth]*p.motion}
   this.co[0]=1-Math.exp(-TAU*p.crossover1/fs);this.co[1]=1-Math.exp(-TAU*p.crossover2/fs);this.co[2]=1-Math.exp(-TAU*p.crossover3/fs)
  }
  for(let i=0;i<m.length;i++)m[i]+=(tr[i]-m[i])*.015
  const env=v.env.next(p.attack,.08,1,p.release,fs);if(!v.env.stage){v.active=false;return 0}
  const note=v.note-(p.mpe?0:v.renderedBend);const base=hz(note+clamp(m[1]*12,-24,24));let l=0,r=0,sub=0,previous=0;
  for(let i=0;i<4;i++){
   const k=slotKeys[i],type=p[k.Type],isSub=type===0&&p.subProtect;
   this.on[i]+=(p[k.On]-this.on[i])*this.smooth
   const level=p[k.Level]*this.on[i];if(level<1e-6){previous=0;continue}
   const color=clamp(p[k.Color]+m[14+i]+(type===2?m[3]*.6:type===3?m[6]*.5:m[4]*.4)+m[13]*.35+p.mutate*.12*Math.sin(v.t*.3+p.seed+i),0,1)
   const f=Math.min(fs*.18, (isSub?hz(note):base)*2**(p[k.Oct]+p[k.Fine]/1200)),delta=f/fs;
   const detune=2**((4+color*30)/1200),phase=this.phase(v,i*3,f/(type===1?detune:1)),phase2=this.phase(v,i*3+1,type===1?f*detune:type===2?f*(1+Math.round(color*3)):f);
   const modulation=i>0&&p[slotKeys[i-1].Route]===1?previous*3:0
   let x=engineWave(type,phase,delta,color,modulation,phase2)*level;
   if(i>0&&p[k.Route]===2)x*=previous;
   previous=x;
   if(i<3&&p[k.Route]===1)continue;
   if(isSub)sub+=x*.65;
   else {const pan=p[k.Pan],side=type===1?(osc(phase,delta,1)-osc(phase2,delta,1))*level*.25:0;l+=x*(1-pan)-side;r+=x*(1+pan)+side;}
  }
  const cutoff=clamp(3500*2**(m[5]*3+p.density*1.5),300,fs*.43),a=1-Math.exp(-TAU*cutoff/fs);this.preL+=a*(l-this.preL);this.preR+=a*(r-this.preR);
  const bl=this.splitL.next(this.preL,this.co[0],this.co[1],this.co[2]),br=this.splitR.next(this.preR,this.co[0],this.co[1],this.co[2]);let left=0,right=0,protectedSub=0;
  for(let i=0;i<4;i++){
   const k=bandKeys[i];this.bandOn[i]+=(p[k.On]-this.bandOn[i])*this.smooth
   const drive=clamp(p[k.Drive]+p.pressure*.25+m[11]*.5,0,1),width=i===0?0:clamp(p[k.Width]+m[12]*.5,0,1)
   let mid=(bl[i]+br[i])*.5,side=(br[i]-bl[i])*.5*width
   const gain=1+drive*(i===0?1:7),wet=drive*(i===0?.35:.85)
   if(i===1){mid=lerp(mid,fold(mid*gain)/Math.sqrt(gain),wet);side=lerp(side,fold(side*gain)/Math.sqrt(gain),wet)}else if(i===3){const q=2**(12-drive*8);mid=lerp(mid,Math.round(mid*q)/q,wet);side=lerp(side,Math.round(side*q)/q,wet)}else{mid=lerp(mid,Math.tanh(mid*gain)/Math.sqrt(gain),wet);side=lerp(side,Math.tanh(side*gain)/Math.sqrt(gain),wet)}
   // protected sub is summed after the bus saturation
   const g=p[k.Gain]*this.bandOn[i]*clamp(1+m[7+i],0,2)
   left+=(mid-side)*g;right+=(mid+side)*g;if(i===0)protectedSub=sub*g
  }
  this.powerMix+=(p.power-this.powerMix)*this.smooth
  const gain=env*clamp(1+m[0],0,1.5)*this.powerMix*.7
  const filter=1,density=1+p.density*.7
  left=(Math.tanh(left*density)*.65+protectedSub)*gain*filter;right=(Math.tanh(right*density)*.65+protectedSub)*gain*filter
  v.side=(right-left)*.5;return (left+right)*.5
 }
}
