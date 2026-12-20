import { upgrade, MAX_PATTERNS, MAX_STEPS, songLength, endOf } from './timeline.js'
import { insertClip } from './clips.js'
import { validate, selectPattern, blankPattern, instruments, modules, track, makeModule, isSynth, uid } from './project.js'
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
  return [...modules.values()].filter(m=>m.kind==='effect'||own(instruments,m.id)).map(m=>({id:m.id,name:m.name,kind:m.kind,parameters:m.parameters,preset:m.preset}))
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
    ...(args.detail?{detail:{id:t.id,patterns:t.patterns,lanes:(p.lanes||[]).filter(l=>targets(p).get(l.target)?.row===p.tracks.indexOf(t))}}:{})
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
  const param=(u,k,v)=>{const s=modules.get(u.type).parameters[k];check(own(modules.get(u.type).parameters,k)&&numeric(v,s.min,s.max)&&(!s.step||Number.isInteger(v)),'Invalid parameter or value: '+k);u.params[k]=v;if(k==='morph'&&u.preview)u.preview=false}
  for(const a of args.operations) {
    check(a&&typeof a==='object','Invalid operation')
    switch(a.op) {
      case 'set_tempo': check(numeric(a.bpm,40,240),'Invalid BPM');p.bpm=Math.round(a.bpm*10)/10;break
      case 'add_track': {
        check(p.tracks.length<16&&own(instruments,a.type),'Unknown instrument or 16-track limit')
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
      case 'set_parameter': param(getUnit(a.unit),a.parameter,a.value);break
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
        for(const k of ['velocity','slide','glide','bend','curve','expression'])if(own(a,k))n[k]=a[k]
        b.push(n);results.push({op:a.op,id:n.id});break
      }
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
        check(targets(p).has(a.target),'Unknown automation target')
        check((a.scope==='song'||integer(a.scope,0,MAX_PATTERNS-1))&&Array.isArray(a.points)&&a.points.length>0&&a.points.length<=256,'Invalid automation')
        p.lanes??=[]
        let lane=p.lanes.find(l=>l.target===a.target&&l.scope===a.scope)
        if(!lane){lane=makeLane(p,a.target,a.scope);p.lanes.push(lane)}
        lane.points=a.points.map(pt=>({at:pt.at,value:pt.value,curve:pt.curve??(targets(p).get(a.target).spec.step?'step':'linear'),tension:pt.tension??.65}))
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
