import {DrumEngine,P,D,osc,expEnv} from '../core.js';
const freqs=[205,304,369,522,540,800];
export default class HelioH8 extends DrumEngine {
  constructor(){super('helio-h8',{metal:P(.65,0,1),noise:P(.35,0,1),brightness:P(5500,2500,10000,'Hz'),open:D(0,0,1,['closed','open']),closedDecay:P(.032,.008,.15,'s'),openDecay:P(.26,.06,1.2,'s'),accent:P(.2,0,1)},8);}
  noteOn(e){if(!(e.open??this.p.open))for(const v of this.voices)if(v.active&&v.data[0])this.choke(v,.004);super.noteOn(e);}
  setup(v,e){v.data[0]=(e.open??this.p.open)?1:0;v.data[1]=e.accent?1:0;}
  voice(v){const p=this.p;let metal=0;for(let i=0;i<6;i++)metal+=osc(this.phase(v,i,freqs[i]),freqs[i]/this.fs,2)/6;
    const src=p.metal*metal+p.noise*this.rng.bipolar();
    const s=v.low.low(v.high.high(src,p.brightness,this.fs),13000,this.fs);
    const decay=v.data[0]?p.openDecay:p.closedDecay;if(v.t>7*decay)v.active=false;
    return 2.4*s*expEnv(v.t,decay)*Math.min(1,v.t/.0009)*(1+p.accent*v.data[1]);}
}
