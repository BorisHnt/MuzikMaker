import OrbitalK01 from './instruments/orbital-k01.js';
import NightformSN4 from './instruments/nightform-sn4.js';
import HelioH8 from './instruments/helio-h8.js';
import ElevCL4 from './instruments/elev-cl4.js';
import OrbitalT02 from './instruments/orbital-t02.js';
import AureoleC9 from './instruments/aureole-c9.js';
import AbyssB16 from './instruments/abyss-b16.js';
import PulseB1 from './instruments/pulse-b1.js';
import ElevA3 from './instruments/elev-a3.js';
import NexusF4 from './instruments/nexus-f4.js';
import AtlasS2 from './instruments/atlas-s2.js';
import MorphogenBZ from './instruments/morphogen-bz.js';
import Ferrum from './effects/ferrum.js';
import VectorLD1 from './effects/vector-ld1.js';
import PrismaRoom from './effects/prisma-room.js';
import DitherBX8 from './effects/dither-bx8.js';
import ChromaEQ5 from './effects/chroma-eq5.js';
import ChromaV2 from './effects/chroma-v2.js';
import VectorCP2 from './effects/vector-cp2.js';
import RelayDL4 from './effects/relay-dl4.js';
import AtlasF2 from './effects/atlas-f2.js';
import PrismaCH3 from './effects/prisma-ch3.js';
import PulseSC1 from './effects/pulse-sc1.js';
const entries=[
  ['orbital-k01','Orbital K-01','instrument',OrbitalK01],['nightform-sn4','Nightform SN-4','instrument',NightformSN4],
  ['helio-h8','Helio H-8','instrument',HelioH8],['elev-cl4','ELEV CL-4','instrument',ElevCL4],
  ['orbital-t02','Orbital T-02','instrument',OrbitalT02],['aureole-c9','Aureole C-9','instrument',AureoleC9],
  ['abyss-b16','Abyss B-16','instrument',AbyssB16],['pulse-b1','Pulse B-1','instrument',PulseB1],['elev-a3','ELEV A-3','instrument',ElevA3],
  ['nexus-f4','Nexus F-4','instrument',NexusF4],['atlas-s2','Atlas S-2','instrument',AtlasS2],
  ['morphogen-bz','Morphogen BZ','instrument',MorphogenBZ],['ferrum','Ferrum','effect',Ferrum],
  ['vector-ld1','Vector LD-1','effect',VectorLD1],['prisma-room','Prisma Room','effect',PrismaRoom],
  ['dither-bx8','Dither Lab BX-8','effect',DitherBX8],['chroma-eq5','Chroma EQ-5','effect',ChromaEQ5],
  ['chroma-v2','Chroma V2','effect',ChromaV2],
  ['vector-cp2','Vector CP-2','effect',VectorCP2],['relay-dl4','Relay DL-4 V2','effect',RelayDL4],
  ['atlas-f2','Atlas F-2','effect',AtlasF2],['prisma-ch3','Prisma CH-3','effect',PrismaCH3],['pulse-sc1','Pulse SC-1','effect',PulseSC1]
];
export const registry=Object.freeze(Object.fromEntries(entries.map(([id,name,kind,ctor])=>[id,Object.freeze({id,name,kind,ctor})])));
export const catalog=Object.freeze(entries.map(([id,name,kind,ctor])=>{const x=new ctor();return Object.freeze({id,name,kind,version:id==='relay-dl4'?2:1,parameters:x.schema,preset:Object.freeze({...x.target})});}));
export function createModule(id,options={}){if(!Object.hasOwn(registry,id))throw RangeError('unknown module: '+id);const e=new registry[id].ctor();e.init(options.sampleRate??48000,options.maxFrames??128,options.channels??2);if(options.params)e.preset(options.params);return e.reset(options.seed??1);}
export {OrbitalK01,NightformSN4,HelioH8,ElevCL4,OrbitalT02,AureoleC9,AbyssB16,PulseB1,ElevA3,NexusF4,AtlasS2,MorphogenBZ,Ferrum,VectorLD1,PrismaRoom,DitherBX8,ChromaEQ5,ChromaV2,VectorCP2,RelayDL4,AtlasF2,PrismaCH3,PulseSC1};
export {createGenome,crossGenomes,mutateGenome} from './instruments/morphogen-bz.js';
