import { morphogenModes } from '../dsp/src/instruments/morphogen-modes.js'
import { createGenome, crossGenomes, mutateGenome } from '../dsp/src/index.js'
import { track, validate, modules } from './project.js'

export const modes=Object.keys(morphogenModes)

export const pads = [
  ['Brume',73,991,{}],
  ['Verre liquide',157,4621,{fm:.49,cross:.15,granular:.22,modRate:.042,modDepth:.44,attack:1.6,release:6.4,spread:.82},'ethereal'],
  ['Poussière',632,87,{spectral:.31,fm:.08,granular:.94,density:77,grainSize:.21,chaos:.79,attack:.48,release:4.7,feedback:.23},'anomaly'],
  ['Marée noire',71,8128,{spectral:.83,fm:.12,granular:.57,chaos:.51,cross:.07,feedback:.42,modRate:.029,attack:2.4,release:9,spread:.95},'abyss'],
  ['Mousse lente',2718,3141,{chaos:.27,mutation:.44,density:37,grainSize:.225,modRate:.053,modDepth:.58,attack:2.1,release:7.8},'organic']
]

export function applyPad(t,index) {
  const [,a,b,settings,mode='harmonic']=pads[index]
  t.mode=mode
  t.params={...modules.get(t.type).preset,...settings}
  Object.assign(t,{genomes:[createGenome(a),createGenome(b)],parent:0,preview:false,child:null,seed:4218})
}

export const currentGenome=t=>t.preview?t.child:t.genomes[t.parent]

export function genetics(t,act) {
  if(['child','keepA','keepB'].includes(act) && !t.child)throw Error('Generate a child first')
  const p=t.params
  if(act==='parentA' || act==='parentB') {
    t.parent=act==='parentB'?1:0
    p.morph=t.parent
    t.preview=false
  } else if(act==='child') {
    t.preview=true
  } else if(act==='keepA' || act==='keepB') {
    const parent=act==='keepB'?1:0
    t.genomes[parent]=structuredClone(t.child)
    genetics(t,parent?'parentB':'parentA')
  } else {
    const seed=t.seed
    if(act==='cross') t.child=crossGenomes(...t.genomes,seed)
    else if(act==='mutate')t.child=mutateGenome(currentGenome(t),p.mutation,seed)
    else if(act==='generate')t.child=createGenome(seed)
    else throw Error('Unknown operation')
    t.seed=seed===4294967295?1:seed+1
    t.preview=true
  }
}

export function saveGenome(t) {
  const {params,genomes,child,seed,parent,preview,mode='anomaly'}=t
  return JSON.stringify({format:'Morphogen BZ',version:1,params,genomes,child,seed,parent,preview,mode},null,2)
}

export function loadGenome(t,patch) {
  if(patch.format!=='Morphogen BZ'||patch.version!==1)throw Error('Invalid patch')
  const {params,genomes,child,seed,parent,preview,mode='anomaly'}=patch
  const state={params,genomes,child,seed,parent,preview,mode}
  const test={...track('morphogen-bz',1),...state}
  validate({version:1,bpm:120,division:16,length:16,pattern:0,song:false,swing:0,master:0,tracks:[test]})
  Object.assign(t,state)
}

export function laboratory(t) {
  const g=currentGenome(t)
  const slider=(key,min,max,title)=>`<label>${title}<input type="range" min="${min}" max="${max}" step="0.01" value="${g[key]}" data-gene="${key}"><output>${g[key].toFixed(2)}</output></label>`
  return `<section class="lab">
    <div><strong>GENOME / ${t.preview?'CHILD':t.parent?'B':'A'} · ${g.seed}</strong>
      <label>Next seed <input type="number" min="1" max="4294967295" value="${t.seed}" data-seed></label>
      <button data-act="generate">Generate</button>
      <button data-act="child" ${t.child?'':'disabled'} aria-pressed="${t.preview}">Child</button>
      <button data-act="keepA" ${t.child?'':'disabled'}>Child → A</button>
      <button data-act="keepB" ${t.child?'':'disabled'}>Child → B</button>
      <button data-act="loadGenome">Load</button></div>
    <div class="partials">${g.spectrum.map((v,i)=>`<input type="range" min="0" max="1" step=".001" value="${v}" data-partial="${i}" title="Harmonic ${i+1}" aria-label="Harmonic ${i+1}" style="--v:${v*100}%">`).join('')}</div>
    <div class="genes">${slider('ratio',.25,12,'FM ratio')}${slider('index',0,8,'FM index')}${slider('grainPitch',.25,4,'Grain pitch')}</div>
    <div class="genes">${['modRate','modDepth','grainSize'].map((key,i)=>`<label>${['LFO Hz','Morph LFO','Grain size'][i]}
      <input type="range" min="${[.01,0,.015][i]}" max="${[12,1,.25][i]}" step=".001" value="${t.params[key]}" data-param="${key}"><output>${t.params[key]}</output></label>`).join('')}</div>
    <small>Draw harmonics 1–32 · Cross and Mutate create a child. Choose A or B to compare. Morph blends the parents.</small>
  </section>`
}
