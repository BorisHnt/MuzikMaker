import { applyNexusAlgorithm, applyNexusPreset } from './nexus.js'
import { nexusPresets } from '../dsp/src/instruments/nexus-parameters.js'
import { algorithms as nexusAlgorithms } from '../dsp/src/instruments/nexus-graph.js'
import { applyAtlasPreset, atlasScene } from './atlas.js'
import { atlasPresets } from '../dsp/src/instruments/atlas-parameters.js'
import { replaceInstrument } from './replace-instrument.js'
import { pulsePresets } from '../dsp/src/instruments/pulse-parameters.js'
import { applyPulsePreset } from './pulse.js'
import { applyPad, genetics, loadGenome, modes, pads, saveGenome } from './genome.js'
import { moveEffect } from './fx-order.js'
import { upgrade, MAX_PATTERNS, MAX_STEPS, songLength, endOf, ordered } from './timeline.js'
import { extend, fits, insertClip, moveClips, splitClip, unlinkClip } from './clips.js'
import { validate, selectPattern, blankPattern, instruments, modules, track, makeModule, isSynth, uid, MAX_TRACKS } from './project.js'
import { newNote } from './piano.js'
import { targets, makeLane } from './automation.js'

const check = (v,message) => {if(!v)throw Error(message)}
const own = (o,k) => Object.hasOwn(o,k)
const nameOk = s => typeof s==='string' && s.trim() && s.length<=24 && !/[<>&"'\u0000-\u001f]/.test(s)
const integer = (n,min,max) => Number.isInteger(n)&&n>=min&&n<=max
const numeric = (n,min,max) => Number.isFinite(n)&&n>=min&&n<=max
export async function revision(p) {
  const b = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(p)))
  return Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('')
}
export function catalogInfo() {
  return [...modules.values()].filter(m=>m.kind==='effect'||own(instruments,m.id)).map(m=>({id:m.id,name:m.name,kind:m.kind,parameters:m.parameters,preset:m.preset,...(m.id==='pulse-b1'?{presets:Object.keys(pulsePresets)}:m.id==='atlas-s2'?{presets:Object.keys(atlasPresets)}:m.id==='nexus-f4'?{presets:Object.keys(nexusPresets),algorithms:nexusAlgorithms.map(([name],index)=>({id:index+1,name}))}:m.id==='morphogen-bz'?{modes,pads:pads.map(([name,,,,mode='harmonic'],index)=>({index,name,mode}))}:{})}))
}
export async function projectInfo(p,args={}) {
  const t = args.track===undefined?null:p.tracks.find(t=>t.id===args.track)
  check(args.track===undefined||t,'Unknown track')
  check(!args.detail||t,'Specify a track UUID for detailed patterns')
  return {
    revision:await revision(p),bpm:p.bpm,swing:p.swing,length:p.length,division:p.division,master:p.master,pattern:p.pattern,song:p.song,slots:Math.ceil(songLength(p)/p.length),arrangement:p.arrangement,
    tracks:p.tracks.map(({patterns,genomes,child,...t})=>({...t,patternCounts:patterns.map(a=>!a?0:isSynth(t)?a.length:a.filter(s=>s.on).length)})),
    automationTargets:[...targets(p)].map(([id,{name,key,spec}])=>({id,name,key,min:spec.min,max:spec.max,step:spec.step})),
    lanes:(p.lanes||[]).map(({points,...l})=>({...l,pointCount:points.length})),
    ...(args.detail?{detail:{id:t.id,patterns:t.patterns,...(t.genomes?{patch:JSON.parse(saveGenome(t))}:{}),lanes:(p.lanes||[]).filter(l=>targets(p).get(l.target)?.row===p.tracks.indexOf(t))}}:{})
  }
}
export async function editProject(current,args) {
  check(args.revision===await revision(current),'Project changed since get_project; reread before editing')
  check(Array.isArray(args.operations)&&args.operations.length>0&&args.operations.length<=64,'Expected 1–64 operations')
  const p=upgrade(structuredClone(current)), aliases=new Map(), results=[]
  const resolve=id=>aliases.get(id)||id
  const getTrack=id=>{const t=p.tracks.find(t=>t.id===resolve(id));check(t,'Unknown track: '+id);return t}
  const getUnit=id=>{const u=p.tracks.flatMap(t=>[t,...t.fx]).find(u=>u.id===resolve(id));check(u,'Unknown unit: '+id);return u}
  const remember=(alias,id)=>{if(alias!==undefined){check(typeof alias==='string'&&/^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/.test(alias)&&!aliases.has(alias),'Invalid/duplicate alias');aliases.set(alias,id)}return id}
  const bank=(t,a)=>{
    check(integer(a,0,MAX_PATTERNS-1),'Invalid pattern')
    while(t.patterns.length<=a)t.patterns.push(null)
    return t.patterns[a]??=blankPattern(t)
  }
  const automationTarget=value=>{
    check(typeof value==='string','Invalid automation target')
    const slash=value.lastIndexOf('/')
    check(slash>0,'Invalid automation target')
    const unit=value.slice(0,slash)
    const id=unit.startsWith('mix:')?'mix:'+resolve(unit.slice(4)):resolve(unit)
    return id+value.slice(slash)
  }
  const param=(u,k,v)=>{const s=modules.get(u.type).parameters[k];check(own(modules.get(u.type).parameters,k)&&numeric(v,s.min,s.max)&&(!s.step||Number.isInteger(v)),'Invalid parameter or value: '+k);u.params[k]=v;if(k==='morph'&&u.preview)u.preview=false}
  const getClip=a=>{
    const t=getTrack(a.track), c=t.clips.find(c=>c.id===resolve(a.clip))
    check(c,'Unknown clip')
    return {t,c,row:p.tracks.indexOf(t)}
  }
  const created=(a,id)=>results.push({op:a.op,id:remember(a.alias,id)})
  const assign=(dest,source,keys)=>{
    for(const key of keys)if(own(source,key))dest[key]=source[key]
  }
  for(const a of args.operations) {
    check(a&&typeof a==='object','Invalid operation')
    switch(a.op) {
      case 'set_tempo': check(numeric(a.bpm,40,240),'Invalid BPM');p.bpm=Math.round(a.bpm*10)/10;break
      case 'add_track': {
        check(p.tracks.length<MAX_TRACKS,`Maximum ${MAX_TRACKS} tracks`)
        check(own(instruments,a.type),'Unknown instrument')
        const t=track(a.type,0)
        bank(t,p.pattern)
        if(a.name!==undefined){check(nameOk(a.name),'Invalid track name');t.name=a.name}
        p.tracks.push(t);results.push({op:a.op,id:remember(a.alias,t.id)});break
      }
      case 'add_effect': {
        const t=getTrack(a.track);check(t.fx.length<8&&modules.get(a.type)?.kind==='effect','Unknown effect or 8-effect limit')
        const fx=makeModule(a.type)
        if(a.type==='pulse-sc1'){const s=a.source!==undefined?getTrack(a.source):p.tracks.find(s=>s!==t);check(s&&s!==t,'Sidechain needs a different source');fx.source=s.id}
        t.fx.push(fx);results.push({op:a.op,id:remember(a.alias,fx.id)});break
      }
      case 'set_nexus_preset': applyNexusPreset(getTrack(a.track),a.preset);break
      case 'set_nexus_algorithm':
        check(integer(a.algorithm,1,nexusAlgorithms.length),'Unknown Nexus algorithm')
        applyNexusAlgorithm(getTrack(a.track),a.algorithm-1)
        break
      case 'set_atlas_preset': applyAtlasPreset(getTrack(a.track),a.preset);break
      case 'atlas_scene': atlasScene(getTrack(a.track),a.scene,a.action);break
      case 'set_pulse_preset': applyPulsePreset(getTrack(a.track),a.preset);break
      case 'set_morphogen': {
        const t=getTrack(a.track)
        check(t.type==='morphogen-bz','Expected a Morphogen BZ track')
        if(own(a,'patch'))loadGenome(t,a.patch)
        if(own(a,'preset')){
          check(integer(a.preset,0,pads.length-1),'Unknown pad preset')
          applyPad(t,a.preset)
        }
        assign(t,a,['mode','seed'])
        if(own(a,'mode'))check(modes.includes(t.mode),'Unknown Morphogen mode')
        check(integer(t.seed,1,4294967295),'Invalid seed')
        if(a.genome){
          const {which,harmonic,amplitude}=a.genome
          check(['a','b','child'].includes(which),'Choose genome a, b or child')
          const g=which==='child'?t.child:t.genomes[which==='a'?0:1]
          check(g,'Generate a child first')
          assign(g,a.genome,['ratio','index','grainPitch','spectrum'])
          if(harmonic!==undefined||amplitude!==undefined) {
            check(integer(harmonic,1,32)&&numeric(amplitude,0,1)&&Array.isArray(g.spectrum),'Invalid harmonic edit')
            g.spectrum[harmonic-1]=amplitude
          }
        }
        if(a.action){
          check(['parentA','parentB','child','keepA','keepB','cross','mutate','generate'].includes(a.action),'Unknown genome action')
          genetics(t,a.action)
        }
        break
      }
      case 'rename_track': {
        check(nameOk(a.name),'Invalid track name')
        getTrack(a.track).name=a.name
        break
      }
      case 'replace_instrument':
        replaceInstrument(p,getTrack(a.track).id,a.type,{convert:a.convert===true})
        break
      case 'remove_track': {
        const t=getTrack(a.track)
        check(p.tracks.length>1,'Keep at least one track')
        p.tracks=p.tracks.filter(row=>row!==t)
        for(const row of p.tracks)row.fx=row.fx.filter(f=>f.source!==t.id)
        const validTargets=targets(p)
        if(p.lanes)p.lanes=p.lanes.filter(l=>validTargets.has(l.target))
        break
      }
      case 'edit_effect': {
        const t=getTrack(a.track), index=t.fx.findIndex(f=>f.id===resolve(a.effect))
        check(index>=0,'Unknown effect on this track')
        const fx=t.fx[index]
        if(a.remove){
          t.fx.splice(index,1)
          if(p.lanes)p.lanes=p.lanes.filter(l=>!l.target.startsWith(fx.id+'/'))
        } else {
          if(own(a,'source')){
            check(fx.type==='pulse-sc1','This effect has no sidechain')
            fx.source=getTrack(a.source).id
          }
          if(own(a,'index')){
            check(integer(a.index,0,t.fx.length-1),'Invalid effect index')
            moveEffect(t,index,a.index)
          }
        }
        break
      }
      case 'set_parameter': param(getUnit(a.unit),a.parameter,a.value);break
      case 'set_parameters': {
        const unit=getUnit(a.unit)
        check(Array.isArray(a.parameters)&&a.parameters.length>=1&&a.parameters.length<=64,'Expected 1–64 parameters')
        for(const entry of a.parameters)param(unit,entry.parameter,entry.value)
        break
      }
      case 'set_swing':
        check(integer(a.swing,0,60),'Invalid swing')
        p.swing=a.swing
        break
      case 'set_mix': {
        const t=getTrack(a.track)
        for(const k of ['gain','pan','mute','solo'])if(own(a,k))t[k]=a[k]
        break
      }
      case 'set_master': p.master=a.gain;break
      case 'set_step': {
        const t=getTrack(a.track);check(!isSynth(t)&&integer(a.step,0,31),'Not a drum or invalid step')
        const s=bank(t,a.pattern)[a.step]
        check(typeof a.on==='boolean','on must be boolean')
        for(const k of ['on','velocity','probability','timing','ratchet','accent'])if(own(a,k))s[k]=a[k]
        break
      }
      case 'add_note': {
        const t=getTrack(a.track);check(isSynth(t),'Not a synth')
        const b=bank(t,a.pattern);check(b.length<256&&!b.some(n=>n.start===a.start&&n.note===a.note),'Note limit or duplicate note')
        check(numeric(a.start,0,32-1/64)&&integer(a.note,12,119)&&numeric(a.duration,1/64,32),'Invalid note')
        const n=newNote(a.start,a.note,a.duration)
        assign(n,a,['velocity','slide','glide','bend','curve','expression','accent','detune'])
        b.push(n);created(a,n.id);break
      }
      case 'edit_note': {
        const t=getTrack(a.track)
        check(isSynth(t),'Not a synth')
        const notes=bank(t,a.pattern), i=notes.findIndex(n=>n.id===resolve(a.id))
        check(i>=0,'Unknown note')
        if(a.remove)notes.splice(i,1)
        else assign(notes[i],a,['start','note','duration','velocity','slide','glide','bend','curve','expression','accent','detune'])
        break
      }
      case 'add_clip': {
        const t=getTrack(a.track)
        check(integer(a.start,0,MAX_STEPS-1)&&integer(a.length,1,MAX_STEPS-a.start),'Invalid clip range')
        if(a.pattern!==undefined)bank(t,a.pattern)
        const c=insertClip(p,t,a.start,a.length,a.pattern)
        assign(c,a,['name','period','offset','transpose','velocity'])
        created(a,c.id)
        break
      }
      case 'edit_clip': {
        const {t,c,row}=getClip(a)
        if(a.remove){t.clips.splice(t.clips.indexOf(c),1);break}
        const changes=['start','length','name','period','offset','transpose','velocity','pattern']
        const next={...c}
        assign(next,a,changes)
        check(integer(next.start,0,MAX_STEPS-1)&&integer(next.length,1,MAX_STEPS-next.start),'Invalid clip range')
        const to=a.destination?getTrack(a.destination):t
        if(to!==t||a.copy) {
          check(!own(a,'pattern'),'Change the pattern in a separate edit after moving or copying')
          const [moved]=moveClips(p,[{row,c}],next.start-c.start,p.tracks.indexOf(to)-row,!!a.copy)
          next.id=moved.id
          next.pattern=moved.pattern
          check(fits(to,next,new Set([moved.id])),'Choose an empty range')
          Object.assign(moved,next)
          created(a,moved.id)
        } else {
          if(a.pattern!==undefined)bank(t,a.pattern)
          check(fits(t,next,new Set([c.id])),'Choose an empty range')
          Object.assign(c,next)
          if(a.unlink)unlinkClip(p,t,c)
        }
        to.clips.sort(ordered)
        extend(p,endOf(next))
        break
      }
      case 'split_clip': {
        const {t,c}=getClip(a)
        check(integer(a.at,c.start+1,endOf(c)-1),'Split inside the clip')
        created(a,splitClip(p,t,c,a.at).id)
        break
      }
      case 'set_loop':
        assign(p.arrangement.loop,a,['start','end','enabled'])
        break
      case 'set_section': {
        check(integer(a.start,0,p.arrangement.length-1),'Invalid section start')
        const sections=p.arrangement.sections
        const index=sections.findIndex(s=>s.start===a.start)
        if(index!==-1)sections.splice(index,1)
        if(!a.remove)sections.push({start:a.start,name:a.name})
        sections.sort(ordered)
        break
      }
      case 'remove_automation':
        check(p.lanes?.some(l=>l.id===resolve(a.id)),'Unknown automation lane')
        p.lanes=p.lanes.filter(l=>l.id!==resolve(a.id))
        break
      case 'set_clip': {
        const t=getTrack(a.track),start=a.slot*p.length
        check(integer(a.slot,0,Math.ceil(songLength(p)/p.length)-1)&&integer(a.pattern,-1,MAX_PATTERNS-1),'Invalid clip')
        const length=Math.min(p.length,songLength(p)-start)
        const overlaps=t.clips.filter(c=>c.start<start+length&&endOf(c)>start)
        check(overlaps.every(c=>c.start===start&&c.length===length),'Free-form clips occupy this slot')
        if(overlaps.length)t.clips.splice(t.clips.indexOf(overlaps[0]),1)
        if(a.pattern!==-1){
          bank(t,a.pattern)
          insertClip(p,t,start,length,a.pattern)
        }
        break
      }
      case 'add_slot':
        check(songLength(p)+p.length<=MAX_STEPS,'Timeline full')
        p.arrangement.length+=p.length
        break
      case 'set_automation': {
        const target=automationTarget(a.target), spec=targets(p).get(target)?.spec
        check(spec,'Unknown automation target')
        check((a.scope==='song'||integer(a.scope,0,MAX_PATTERNS-1))&&Array.isArray(a.points)&&a.points.length>0&&a.points.length<=256,'Invalid automation')
        p.lanes??=[]
        let lane=p.lanes.find(l=>l.target===target&&l.scope===a.scope)
        if(!lane){lane=makeLane(p,target,a.scope);p.lanes.push(lane)}
        lane.points=a.points.map(pt=>({at:pt.at,value:pt.value,curve:pt.curve??(spec.step?'step':'linear'),tension:pt.tension??.65}))
        lane.enabled=a.enabled??true
        break
      }
      case 'set_play_mode': p.song=a.song;if(own(a,'pattern')){
        check(integer(a.pattern,0,MAX_PATTERNS-1),'Invalid pattern')
        selectPattern(p,a.pattern)
      }break
      default: throw Error('Unsupported operation: '+a.op)
    }
  }
  validate(p)
  return {project:p,results,revision:await revision(p)}
}
