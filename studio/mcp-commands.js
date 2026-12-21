import { extraOperation, removeTracks } from './mcp-project-ops.js'
import { removeNote, replaceGlideSources } from './voice-leading.js'
import { applyNexusAlgorithm, applyNexusPreset } from './nexus.js'
import { nexusPresetGroups, nexusPresets } from '../dsp/src/instruments/nexus-parameters.js'
import { algorithms as nexusAlgorithms } from '../dsp/src/instruments/nexus-graph.js'
import { applyAtlasPreset, atlasScene } from './atlas.js'
import { atlasPresets } from '../dsp/src/instruments/atlas-parameters.js'
import { replaceInstrument } from './replace-instrument.js'
import { pulsePresets } from '../dsp/src/instruments/pulse-parameters.js'
import { applyPulsePreset } from './pulse.js'
import { applyPad, genetics, loadGenome, modes, pads, saveGenome } from './genome.js'
import { moveEffect } from './fx-order.js'
import { relayAliases, relayLegacyPatch, relayPresetPatch, relayPresets } from '../dsp/src/effects/relay-parameters.js'
import { upgrade, MAX_MIDI_NOTES, MAX_MIDI_STEPS, MAX_PATTERNS, MAX_STEPS, sourcePeriod, songLength, endOf, ordered } from './timeline.js'
import { extend, fits, growMidiCycle, insertClip, moveClips, rememberMidiCycle, splitClip, unlinkClip } from './clips.js'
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
export function catalogInfo(args={}) {
  const available=[...modules.values()].filter(m=>m.kind==='effect'&&(m.id!=='chroma-eq5'||args.module===m.id)||own(instruments,m.id))
  const selected=available.filter(m=>(args.module===undefined||m.id===args.module)&&(args.kind===undefined||m.kind===args.kind))
  if(args.module!==undefined)check(selected.length>0,'Unknown module or kind')
  return selected.map(m=>{
    const about={id:m.id,name:m.name,kind:m.kind}
    if(m.id==='pulse-b1')about.presets=Object.keys(pulsePresets)
    if(m.id==='atlas-s2')about.presets=Object.keys(atlasPresets)
    if(m.id==='relay-dl4') {
      about.presets=Object.keys(relayPresets)
      if(!args.compact)about.preset_parameters=Object.fromEntries(about.presets.map(name=>[name,relayPresetPatch(name)]))
    }
    if(m.id==='nexus-f4')Object.assign(about,{presets:Object.keys(nexusPresets),preset_groups:nexusPresetGroups,algorithms:nexusAlgorithms.map(([name],index)=>({id:index+1,name}))})
    if(m.id==='morphogen-bz')Object.assign(about,{modes,pads:pads.map(([name,,,,mode='harmonic'],index)=>({index,name,mode}))})
    return args.compact?about:{...about,parameters:m.parameters,preset:m.preset}
  })
}

export async function projectInfo(p,args={}) {
  const t=args.track===undefined?null:p.tracks.find(track=>track.id===args.track)
  check(args.track===undefined||t,'Unknown track')
  check(!args.detail||t,'Specify a track UUID for detailed patterns')
  check(args.pattern===undefined||args.detail&&integer(args.pattern,0,MAX_PATTERNS-1),'Specify a track and detail=true to read a pattern')
  const from=args.from??0,to=args.to??MAX_MIDI_STEPS
  check((args.from===undefined&&args.to===undefined)||args.pattern!==undefined&&numeric(from,0,MAX_MIDI_STEPS)&&numeric(to,from,MAX_MIDI_STEPS),
    'Specify a pattern and a valid step range')
  const filtered=!!args.track_only
  check(!filtered||t,'Specify a track UUID')
  const specs=targets(p), row=t?p.tracks.indexOf(t):null
  const destination=id=>specs.get(id)
  const lanes=(p.lanes||[]).filter(l=>!filtered||destination(l.target)?.row===row)
  const result={
    revision:await revision(p),title:p.title??'',bpm:p.bpm,swing:p.swing,length:p.length,division:p.division,master:p.master,pattern:p.pattern,song:p.song,
    slots:Math.ceil(songLength(p)/p.length),arrangement:p.arrangement,
    tracks:(filtered?[t]:p.tracks).map(({patterns,genomes,child,...state})=>{
      const patternCounts=patterns.map(a=>!a?0:isSynth(state)?a.length:a.filter(s=>s.on).length)
      if(!args.compact)return {...state,patternCounts}
      const {params,fx,clips,...summary}=state
      return {...summary,engine_version:params.schemaVersion??1,clipCount:clips.length,fx:fx.map(({id,type,source})=>({id,type,source})),patternCounts}
    }),
    lanes:lanes.map(({points,...l})=>({...l,pointCount:points.length}))
  }
  if(args.include_targets??!args.compact)result.automationTargets=[...specs]
    .filter(([,target])=>!filtered||target.row===row)
    .map(([id,{name,key,spec}])=>({id,name,key,min:spec.min,max:spec.max,step:spec.step}))
  if(args.detail) {
    const notes=t.patterns[args.pattern]
    const events=notes?.filter((n,i)=>{const start=isSynth(t)?n.start:i;return start>=from&&start<to})??null
    const read=args.pattern===undefined?{patterns:t.patterns}:{pattern:args.pattern,period:sourcePeriod(p,t,args.pattern),events}
    result.detail={id:t.id,...read,...(t.genomes?{patch:JSON.parse(saveGenome(t))}:{}),
      lanes:(p.lanes||[]).filter(l=>destination(l.target)?.row===row&&(args.pattern===undefined||l.scope==='song'||l.scope===args.pattern))}
  }
  return result
}

export function readAutomation(p,args={}) {
  const t=args.track===undefined?null:p.tracks.find(track=>track.id===args.track)
  check(args.track===undefined||t,'Unknown track')
  check(args.scope===undefined||args.scope==='song'||integer(args.scope,0,MAX_PATTERNS-1),'Invalid automation scope')
  const specs=targets(p),row=t?p.tracks.indexOf(t):null
  const lanes=(p.lanes||[]).filter(l=>(!args.id||l.id===args.id)&&
    (!args.target||l.target===args.target)&&(args.scope===undefined||l.scope===args.scope)&&
    (row===null||specs.get(l.target)?.row===row))
  return {lanes}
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
  const param=(u,k,v)=>{
    const schema=modules.get(u.type).parameters,s=schema[k]
    check(own(schema,k)&&numeric(v,s.min,s.max)&&(!s.step||Number.isInteger(v)),'Invalid parameter or value: '+k)
    u.params[k]=v
    if(u.type==='relay-dl4'&&own(relayAliases,k)) {
      const {legacyFilter,transition,...patch}=relayLegacyPatch({[k]:v})
      Object.assign(u.params,patch)
    }
    if(k==='morph'&&u.preview)u.preview=false
  }
  const getClip=a=>{
    const t=getTrack(a.track), c=t.clips.find(c=>c.id===resolve(a.clip))
    check(c,'Unknown clip')
    return {t,c,row:p.tracks.indexOf(t)}
  }
  const created=(a,id)=>results.push({op:a.op,id:remember(a.alias,id)})
  const assign=(dest,source,keys)=>{
    for(const key of keys)if(own(source,key))dest[key]=source[key]
  }
  const noteArticulation=['velocity','slide','glide','bend','curve','expression','accent','detune']
  const assignGlideSource=(n,a)=>{
    if(own(a,'glideSources')) {
      check(!own(a,'glideFrom')&&Array.isArray(a.glideSources)&&a.glideSources.length<=MAX_MIDI_NOTES,'Provide a list of glide sources')
      replaceGlideSources(n,[...new Set(a.glideSources.map(resolve))])
    } else if(own(a,'glideFrom'))replaceGlideSources(n,a.glideFrom===null?[]:[resolve(a.glideFrom)])
  }
  const readNote=a=>{
    check(a&&numeric(a.start,0,MAX_MIDI_STEPS-1/64)&&integer(a.note,0,127)&&numeric(a.duration,1/64,MAX_MIDI_STEPS),'Invalid note')
    const n=newNote(a.start,a.note,a.duration)
    assign(n,a,noteArticulation)
    assignGlideSource(n,a)
    return n
  }
  const editStep=(pattern,a)=>{
    check(a&&integer(a.step,0,31)&&typeof a.on==='boolean','Invalid drum step')
    assign(pattern[a.step],a,['on','velocity','probability','timing','ratchet','accent'])
  }
  const ctx={getTrack,getUnit,getClip,created,resolve,bank,assign,readNote,editStep}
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
      case 'remove_track': removeTracks(p,[getTrack(a.track)]);break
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
        const t=getTrack(a.track);check(!isSynth(t),'Not a drum')
        editStep(bank(t,a.pattern),a)
        break
      }
      case 'add_note': {
        const t=getTrack(a.track);check(isSynth(t),'Not a synth')
        const b=bank(t,a.pattern);check(b.length<MAX_MIDI_NOTES&&!b.some(n=>n.start===a.start&&n.note===a.note),'Note limit or duplicate note')
        const n=readNote(a)
        b.push(n);created(a,n.id);break
      }
      case 'edit_note': {
        const t=getTrack(a.track)
        check(isSynth(t),'Not a synth')
        const notes=bank(t,a.pattern), i=notes.findIndex(n=>n.id===resolve(a.id))
        check(i>=0,'Unknown note')
        if(a.remove)removeNote(notes,i)
        else {
          assign(notes[i],a,['start','note','duration',...noteArticulation])
          assignGlideSource(notes[i],a)
        }
        break
      }
      case 'add_clip': {
        const t=getTrack(a.track)
        check(integer(a.start,0,MAX_STEPS-1)&&integer(a.length,1,MAX_STEPS-a.start),'Invalid clip range')
        if(a.pattern!==undefined)bank(t,a.pattern)
        const c=insertClip(p,t,a.start,a.length,a.pattern)
        assign(c,a,['name','period','offset','transpose','velocity'])
        if(isSynth(t)&&a.pattern===undefined)t.midiPeriods[c.pattern]=c.period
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
        if(!own(a,'period')&&!own(a,'pattern'))growMidiCycle(p,t,c,next)
        const periodChanged=next.period!==c.period
        const to=a.destination?getTrack(a.destination):t
        if(to!==t||a.copy) {
          check(!own(a,'pattern'),'Change the pattern in a separate edit after moving or copying')
          const [moved]=moveClips(p,[{row,c}],next.start-c.start,p.tracks.indexOf(to)-row,!!a.copy)
          next.id=moved.id
          next.pattern=moved.pattern
          check(fits(to,next,new Set([moved.id])),'Choose an empty range')
          Object.assign(moved,next)
          if(periodChanged)rememberMidiCycle(to,moved)
          created(a,moved.id)
        } else {
          if(a.pattern!==undefined)bank(t,a.pattern)
          check(fits(t,next,new Set([c.id])),'Choose an empty range')
          Object.assign(c,next)
          if(a.unlink)unlinkClip(p,t,c)
          if(periodChanged)rememberMidiCycle(t,c)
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
        assign(lane,a,['min','max'])
        if(a.alias!==undefined)created(a,lane.id)
        break
      }
      case 'edit_automation': {
        const lane=p.lanes?.find(l=>l.id===resolve(a.id))
        check(lane,'Unknown automation lane')
        assign(lane,a,['enabled','min','max'])
        if(a.remove_at!==undefined) {
          check(Array.isArray(a.remove_at)&&a.remove_at.length<=256,'Invalid point selection')
          const remove=new Set(a.remove_at)
          lane.points=lane.points.filter(pt=>!remove.has(pt.at))
        }
        if(a.points!==undefined) {
          check(Array.isArray(a.points)&&a.points.length<=256,'Invalid automation points')
          const old=new Map(lane.points.map(pt=>[pt.at,pt]))
          const stepped=targets(p).get(lane.target)?.spec.step
          for(const pt of a.points) {
            const previous=old.get(pt.at)
            old.set(pt.at,{at:pt.at,value:pt.value,curve:pt.curve??previous?.curve??(stepped?'step':'linear'),tension:pt.tension??previous?.tension??.65})
          }
          lane.points=[...old.values()].sort((b,c)=>b.at-c.at)
        }
        break
      }
      case 'set_play_mode': p.song=a.song;if(own(a,'pattern')){
        check(integer(a.pattern,0,MAX_PATTERNS-1),'Invalid pattern')
        selectPattern(p,a.pattern)
      }break
      default: if(!extraOperation(p,a,ctx))throw Error('Unsupported operation: '+a.op)
    }
  }
  validate(p)
  return {project:p,results,revision:await revision(p)}
}
