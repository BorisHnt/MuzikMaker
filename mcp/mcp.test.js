import test from 'node:test'
import assert from 'node:assert/strict'
import { issue,verify,hash,oauth } from './auth.js'
import { protocol } from './protocol.js'
import { demo,validate,makeModule } from '../studio/project.js'
import { catalogInfo,projectInfo,editProject,readAutomation } from '../studio/mcp-commands.js'

const env={OWNER_KEY:'local-test-only-not-a-real-secret-0123456789',PUBLIC_ORIGIN:'https://mcp.example.test'}
const url=env.PUBLIC_ORIGIN
const used=new Set()
const bridge={consumeCode:async id=>{if(used.has(id))return false;used.add(id);return true},status:async()=>({online:false,studios:[]})}
const post=(path,data,form=false)=>new Request(url+path,{method:'POST',headers:{'Content-Type':form?'application/x-www-form-urlencoded':'application/json'},body:form?new URLSearchParams(data):JSON.stringify(data)})
test('signed browser/access/refresh credentials are purpose and key bound',async()=>{
  const access=await issue(env,'access',{aud:url+'/mcp'},3600)
  assert.equal((await verify(env,access,'access')).aud,url+'/mcp')
  assert.equal(await verify(env,access,'browser'),null)
  assert.equal(await verify({...env,OWNER_KEY:env.OWNER_KEY+'x'},access,'access'),null)
  assert.equal(await verify(env,access+'x','access'),null)
  assert.equal(await verify({},access,'access'),null)
})
test('OAuth ChatGPT redirect, PKCE, one-time code and persistent refresh',async()=>{
  const redirect='https://chatgpt.com/connector_platform_oauth_redirect'
  const register=await oauth(post('/oauth/register',{redirect_uris:[redirect],token_endpoint_auth_method:'none'}),env,bridge)
  assert.equal(register.status,201);const client=(await register.json()).client_id
  const rejected=await oauth(post('/oauth/register',{redirect_uris:['https://attacker.example/callback']}),env,bridge)
  assert.equal(rejected.status,400)
  const verifier='a'.repeat(43), challenge=await hash(verifier)
  const query=new URLSearchParams({client_id:client,redirect_uri:redirect,response_type:'code',code_challenge:challenge,code_challenge_method:'S256',state:'test-state',scope:'studio:control',resource:url+'/mcp'})
  const page=await oauth(new Request(url+'/oauth/authorize?'+query),env,bridge)
  assert.equal(page.status,200)
  const ticket=(await page.text()).match(/name="ticket" value="([^"]+)"/)[1]
  assert.equal((await oauth(post('/oauth/authorize',{ticket,owner_key:'wrong'},true),env,bridge)).status,401)
  const login=await oauth(post('/oauth/authorize',{ticket,owner_key:env.OWNER_KEY},true),env,bridge)
  assert.equal(login.status,303);const target=new URL(login.headers.get('Location'))
  assert.equal(target.origin,'https://chatgpt.com');assert.equal(target.searchParams.get('iss'),url)
  const data={grant_type:'authorization_code',code:target.searchParams.get('code'),client_id:client,redirect_uri:redirect,code_verifier:verifier,resource:url+'/mcp'}
  assert.equal((await oauth(post('/oauth/token',{...data,code_verifier:'b'.repeat(43)},true),env,bridge)).status,400)
  const tok=await oauth(post('/oauth/token',data,true),env,bridge);assert.equal(tok.status,200)
  const creds=await tok.json();assert.ok(await verify(env,creds.access_token,'access'))
  assert.equal((await oauth(post('/oauth/token',data,true),env,bridge)).status,400)
  const refresh=await oauth(post('/oauth/token',{grant_type:'refresh_token',client_id:client,refresh_token:creds.refresh_token},true),env,bridge)
  assert.equal(refresh.status,200);assert.equal((await refresh.json()).refresh_token,creds.refresh_token)
})
test('MCP initialization, list and offline tool call',async()=>{
  const call=(method,params={})=>protocol(post('/mcp',{jsonrpc:'2.0',id:1,method,params}),bridge)
  const init=await (await call('initialize',{protocolVersion:'2025-11-25'})).json()
  assert.equal(init.result.protocolVersion,'2025-11-25')
  const listing=await (await call('tools/list')).json()
  assert.deepEqual(listing.result.tools.map(t=>t.name),['studio_status','list_modules','get_project','get_automation','session_info','get_performance','audio_monitor','capture_audio','analyze_mix','analyze_spectrum','render_audio','edit_project','history','transport','audition','focus'])
  const status=await (await call('tools/call',{name:'studio_status'})).json()
  assert.equal(JSON.parse(status.result.content[0].text).online,false)
})
test('MCP can add Chroma V2, edit its bands and automate sound parameters',async()=>{
  const [chroma]=catalogInfo({module:'chroma-v2'});
  assert.equal(chroma.kind,'effect');
  for(let band=1;band<=16;band++)for(const key of ['enabled','type','freq','gain','q'])
    assert.ok(chroma.parameters[key+band]);
  const p=demo(),{revision}=await projectInfo(p),track=p.tracks[0].id;
  const {project}=await editProject(p,{revision,operations:[
    {op:'add_effect',track,type:'chroma-v2',alias:'eq'},
    {op:'set_parameters',unit:'eq',parameters:[
      {parameter:'enabled16',value:1},{parameter:'type16',value:0},
      {parameter:'freq16',value:2200},{parameter:'mode',value:4},{parameter:'pre',value:1}
    ]},
    {op:'set_automation',target:'eq/gain16',scope:'song',points:[{at:0,value:0},{at:8,value:6}]}
  ]});
  const eq=project.tracks[0].fx.at(-1),info=await projectInfo(project);
  assert.equal(eq.params.freq16,2200);
  assert.equal(eq.params.mode,4);
  assert.equal(eq.params.pre,1);
  assert.ok(info.automationTargets.some(t=>t.id===eq.id+'/gain16'));
  assert.ok(!info.automationTargets.some(t=>t.id===eq.id+'/pre'));
});

test('Migrated Chroma EQ-5 projects retain their effect IDs and automation',async()=>{
  const p=demo(),{revision}=await projectInfo(p),track=p.tracks[0].id;
  const {project,results}=await editProject(p,{revision,operations:[
    {op:'add_effect',track,type:'chroma-eq5',alias:'old'},
    {op:'set_parameter',unit:'old',parameter:'gain3',value:5},
    {op:'set_automation',target:'old/gain3',scope:'song',points:[{at:0,value:0},{at:8,value:6}]}
  ]});
  const eq=project.tracks[0].fx.at(-1);
  assert.equal(eq.id,results[0].id);
  assert.equal(eq.type,'chroma-v2');
  assert.equal(eq.params.gain3,5);
  assert.equal(eq.params.legacyLimits,1);
  assert.equal(eq.params.enabled5,1);
  assert.equal(eq.params.enabled6,0);
  assert.equal(project.lanes.at(-1).target,eq.id+'/gain3');
});

test('MCP edits compose atomically and preserve the original project',async()=>{
  const p=demo(),snapshot=JSON.stringify(p),info=await projectInfo(p)
  assert.ok(catalogInfo().find(m=>m.id==='morphogen-bz'))
  const next=await editProject(p,{revision:info.revision,operations:[
    {op:'set_tempo',bpm:174},{op:'add_track',type:'morphogen-bz',alias:'pad'},
    {op:'add_note',track:'pad',pattern:0,note:48,start:0,duration:4,slide:true,glide:1,bend:2},
    {op:'add_effect',track:'pad',type:'ferrum',alias:'drive'},
    {op:'set_parameter',unit:'drive',parameter:'drive',value:5},
    {op:'set_mix',track:'pad',gain:-6,pan:0.2},
    {op:'set_clip',track:'pad',slot:0,pattern:0}
  ]})
  assert.equal(JSON.stringify(p),snapshot);assert.equal(next.project.bpm,174)
  assert.equal(next.project.tracks.at(-1).patterns[0][0].glide,1);validate(next.project)
  const t=next.project.tracks.at(-1)
  const auto=await editProject(next.project,{revision:next.revision,operations:[{op:'set_automation',target:'mix:'+t.id+'/gain',scope:0,points:[{at:0,value:-12},{at:8,value:-3,curve:'bezier'}]}]})
  assert.equal(auto.project.lanes[0].points.length,2)
  await assert.rejects(editProject(next.project,{revision:info.revision,operations:[{op:'set_tempo',bpm:120}]}),/Project changed/)
  await assert.rejects(editProject(p,{revision:info.revision,operations:[{op:'set_tempo',bpm:174},{op:'add_track',type:'morphogen-bz',name:'<script>'}]}),/Invalid track name/)
  assert.equal(JSON.stringify(p),snapshot)
})

test('Morphogen presets, genetic edits and free-form clips work in the same MCP batch',async()=>{
  const p=demo()
  const {revision}=await projectInfo(p)
  const {project}=await editProject(p,{revision,operations:[
    {op:'add_track',type:'morphogen-bz',alias:'pad'},
    {op:'set_morphogen',track:'pad',preset:4,seed:123,genome:{which:'a',harmonic:2,amplitude:.7},action:'cross'},
    {op:'add_note',track:'pad',pattern:8,start:0,note:48,duration:12,alias:'root'},
    {op:'edit_note',track:'pad',pattern:8,id:'root',velocity:84},
    {op:'add_clip',track:'pad',start:3,length:20,period:12,pattern:8,alias:'phrase'},
    {op:'split_clip',track:'pad',clip:'phrase',at:10,alias:'tail'},
    {op:'edit_clip',track:'pad',clip:'tail',start:25,transpose:12},
    {op:'set_parameters',unit:'pad',parameters:[{parameter:'morph',value:.6},{parameter:'chaos',value:.25}]},
    {op:'set_automation',target:'pad/morph',scope:8,points:[{at:0,value:.2},{at:12,value:.8}]},
    {op:'set_loop',start:3,end:38,enabled:true}
  ]})
  const t=project.tracks.at(-1), info=await projectInfo(project,{track:t.id,detail:true})
  assert.equal(info.detail.patch.mode,'organic')
  assert.equal(info.detail.patch.child.seed,123)
  assert.equal(info.detail.patch.genomes[0].spectrum[1],.7)
  assert.equal(t.patterns[8][0].velocity,84)
  assert.equal(t.params.morph,.6)
  assert.equal(info.detail.lanes[0].target,t.id+'/morph')
  assert.deepEqual(t.clips.map(c=>[c.start,c.length,c.transpose]),[[3,7,0],[25,13,12]])
})

test('Replacing instruments preserves clips, effects, and mix while converting patterns explicitly',async()=>{
  const p=demo(), old=p.tracks[0]
  p.lanes=[]
  const {revision}=await projectInfo(p)
  const type='morphogen-bz'
  const operation={op:'replace_instrument',track:old.id,type}
  await assert.rejects(editProject(p,{revision,operations:[operation]}),/requires converting/)
  const synth=await editProject(p,{revision,operations:[{...operation,convert:true}]})
  const t=synth.project.tracks[0]
  assert.equal(t.id,old.id)
  assert.deepEqual(t.fx,old.fx)
  assert.equal(t.clips[0].pattern,old.clips[0])
  assert.deepEqual(t.patterns[0].map(n=>n.start),[0,4,8,12])
  assert.equal(t.genomes.length,2)
  const next=await editProject(synth.project,{revision:synth.revision,operations:[
    {op:'replace_instrument',track:t.id,type:'pulse-b1'}
  ]})
  assert.deepEqual(next.project.tracks[0].patterns,t.patterns)
  assert.deepEqual(next.project.tracks[0].clips,t.clips)
  assert.equal(next.project.tracks[0].genomes,undefined)
  assert.equal(next.project.tracks[0].params.schemaVersion,2)
})

test('Read a targeted synth schema, track, pattern and editable automation curve',async()=>{
  for(const [id,key] of [['pulse-b1','filterMode'],['atlas-s2','orbitX'],['nexus-f4','edge21Amount'],['morphogen-bz','chaos']]){
    const [module]=catalogInfo({module:id})
    assert.ok(module.parameters[key])
    assert.equal(module.id,id)
  }
  assert.ok(catalogInfo({compact:true}).every(m=>!m.parameters))
  const p=demo(), {revision}=await projectInfo(p)
  const {project}=await editProject(p,{revision,operations:[
    {op:'add_track',type:'atlas-s2',alias:'atlas'},
    {op:'set_grid',division:16,length:16},
    {op:'set_notes',track:'atlas',pattern:8,notes:[{start:.2,note:60,duration:3},{start:4.3,note:67,duration:3}]},
    {op:'transform_notes',track:'atlas',pattern:8,transpose:12,snap:16,velocity_scale:.75},
    {op:'copy_pattern',track:'atlas',source:8,destination:9},
    {op:'add_clip',track:'atlas',start:16,length:16,pattern:8,alias:'verse'},
    {op:'set_automation',target:'atlas/orbitX',scope:8,points:[{at:0,value:0},{at:8,value:.7}],alias:'orbit'},
    {op:'edit_automation',id:'orbit',points:[{at:4,value:.5}],remove_at:[8],enabled:false},
    {op:'trim_clip',track:'atlas',clip:'verse',start:18,end:31},
    {op:'edit_clip_group',clips:['verse'],action:'copy',delta:16}
  ]})
  const t=project.tracks.at(-1), info=await projectInfo(project,{track:t.id,compact:true,track_only:true,detail:true,pattern:8})
  assert.equal(info.tracks.length,1)
  assert.equal(info.tracks[0].engine_version,2)
  assert.equal(info.automationTargets,undefined)
  assert.equal(info.detail.pattern,8)
  assert.deepEqual(info.detail.events.map(n=>[n.start,n.note,n.velocity]),[[0,72,72],[4,79,72]])
  assert.notEqual(t.patterns[8][0].id,t.patterns[9][0].id)
  assert.deepEqual(t.clips.map(c=>[c.start,c.length,c.offset]),[[18,13,2],[34,13,2]])
  const {lanes}=readAutomation(project,{track:t.id,scope:8})
  assert.equal(lanes[0].enabled,false)
  assert.deepEqual(lanes[0].points.map(pt=>pt.at),[0,4])
})

test('Track duplication and bulk deletion preserve references and clean sidechains and automation',async()=>{
  const p=demo(),kick=p.tracks[0],snare=p.tracks[1]
  snare.fx.push({...makeModule('pulse-sc1'),source:kick.id})
  const {revision}=await projectInfo(p)
  const first=await editProject(p,{revision,operations:[
    {op:'set_steps',track:kick.id,pattern:0,replace:true,steps:[{step:2,on:true,velocity:111}]},
    {op:'set_automation',target:'mix:'+kick.id+'/gain',scope:'song',points:[{at:0,value:-2}]},
    {op:'duplicate_track',track:kick.id,alias:'copy',index:0,copy_clips:true},
    {op:'move_track',track:'copy',index:2},
    {op:'remove_tracks',tracks:[kick.id,p.tracks[2].id]}
  ]})
  const copy=first.project.tracks.find(track=>track.name.endsWith(' copy'))
  assert.ok(copy)
  assert.equal(first.project.tracks[0].id,snare.id)
  assert.equal(first.project.tracks[0].fx.some(f=>f.type==='pulse-sc1'),false)
  assert.deepEqual(first.project.lanes.map(l=>'mix:'+copy.id+'/gain'===l.target),[true])
  assert.equal(copy.patterns[0][2].velocity,111)
  assert.notEqual(copy.fx[0].id,kick.fx[0].id)
  assert.ok(copy.clips.every(c=>c.id))
  const untouched=JSON.stringify(first.project)
  await assert.rejects(editProject(first.project,{revision:first.revision,operations:[
    {op:'remove_tracks',tracks:first.project.tracks.map(t=>t.id)}
  ]}),/Keep at least one track/)
  assert.equal(JSON.stringify(first.project),untouched)
})

test('MCP draws and removes glide links by alias and preserves them in independent copies',async()=>{
  const p=demo(), {revision}=await projectInfo(p)
  const {project}=await editProject(p,{revision,operations:[
    {op:'add_track',type:'morphogen-bz',alias:'pad'},
    {op:'add_note',track:'pad',pattern:0,start:0,note:60,duration:4,alias:'origin'},
    {op:'add_note',track:'pad',pattern:0,start:6,note:67,duration:4,alias:'destination'},
    {op:'edit_glide_links',track:'pad',pattern:0,links:[{from:'origin',to:'destination',glide:1.75,curve:.25}]},
    {op:'copy_pattern',track:'pad',source:0,destination:1},
    {op:'duplicate_track',track:'pad'},
    {op:'edit_glide_links',track:'pad',pattern:0,links:[{from:null,to:'destination'}]}
  ]})
  const [original,copy]=project.tracks.slice(-2)
  const [before,after]=copy.patterns[0]
  assert.equal(after.glideFrom,before.id)
  assert.notEqual(before.id,original.patterns[0][0].id)
  assert.equal(original.patterns[0][1].glideFrom,null)
  assert.equal(original.patterns[0][1].slide,false)
  assert.equal(after.glide,1.75)
  assert.equal(after.curve,.25)
  assert.equal(original.patterns[1][1].glideFrom,original.patterns[1][0].id)
  assert.equal(copy.patterns[1][1].glideFrom,copy.patterns[1][0].id)
})

test('MCP adds several glides to one note and removes a single incoming link',async()=>{
  const p=demo(), {revision}=await projectInfo(p)
  const {project}=await editProject(p,{revision,operations:[
    {op:'add_track',type:'atlas-s2',alias:'pad'},
    {op:'add_note',track:'pad',pattern:0,start:0,note:48,duration:1,alias:'low'},
    {op:'add_note',track:'pad',pattern:0,start:0,note:60,duration:2,alias:'high'},
    {op:'add_note',track:'pad',pattern:0,start:6,note:60,duration:4,alias:'target'},
    {op:'edit_glide_links',track:'pad',pattern:0,links:[{from:'low',to:'target'},{from:'high',to:'target'}]},
    {op:'copy_pattern',track:'pad',source:0,destination:1},
    {op:'edit_glide_links',track:'pad',pattern:0,links:[{from:null,to:'target',remove_from:'low'}]}
  ]})
  const t=project.tracks.at(-1),[,,target]=t.patterns[0]
  assert.equal(target.glideFrom,t.patterns[0][1].id)
  assert.equal(target.slide,true)
  const {detail}=await projectInfo(project,{track:t.id,detail:true,pattern:1})
  const [low,high,copy]=detail.events
  assert.deepEqual(copy.glideSources,[low.id,high.id])
})

test('MCP sets a 64-bar MIDI cycle, links multiple targets and reads a window without repeating',async()=>{
  const p=demo(), {revision}=await projectInfo(p)
  const {project}=await editProject(p,{revision,operations:[
    {op:'add_track',type:'atlas-s2',alias:'pad'},
    {op:'set_midi_period',track:'pad',pattern:8,length:1024},
    {op:'add_note',track:'pad',pattern:8,start:7,note:60,duration:5,alias:'origin'},
    {op:'add_note',track:'pad',pattern:8,start:520,note:48,duration:64,alias:'lower'},
    {op:'add_note',track:'pad',pattern:8,start:520,note:72,duration:64,alias:'upper'},
    {op:'edit_glide_links',track:'pad',pattern:8,links:[
      {from:'origin',to:'lower',curve:.2,glide:2},{from:'origin',to:'upper',curve:.8,glide:4}
    ]},
    {op:'add_clip',track:'pad',start:0,length:1024,pattern:8}
  ]})
  const t=project.tracks.at(-1)
  assert.equal(t.clips[0].period,1024)
  const {detail}=await projectInfo(project,{track:t.id,detail:true,pattern:8,from:512,to:600})
  assert.equal(detail.period,1024)
  assert.deepEqual(detail.events.map(n=>[n.note,n.glide,n.curve,n.glideFrom]),[
    [48,2,.2,t.patterns[8][0].id],[72,4,.8,t.patterns[8][0].id]
  ])
})

test('MCP publishes both split operations and makes new fragments independently editable',async()=>{
  const list=await (await protocol(post('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'}),bridge)).json()
  const supported=list.result.tools.find(t=>t.name==='edit_project').inputSchema.properties.operations.items.oneOf
  for(const name of ['split_clip','split_clips','split_notes']) {
    assert.ok(supported.some(operation=>operation.properties.op.const===name))
  }
  const p=demo(),{revision}=await projectInfo(p)
  const {project,results}=await editProject(p,{revision,operations:[
    {op:'add_track',type:'atlas-s2',alias:'pad'},
    {op:'add_note',track:'pad',pattern:0,start:2,duration:8,note:60,alias:'note'},
    {op:'split_notes',track:'pad',pattern:0,ids:['note'],at:5.5,alias:'right'},
    {op:'edit_note',track:'pad',pattern:0,id:'right',note:65},
    {op:'add_clip',track:'pad',pattern:0,start:1,length:14,period:12,offset:2,alias:'first'},
    {op:'add_clip',track:'pad',pattern:0,start:16,length:12,period:12,alias:'later'},
    {op:'split_clips',clips:['first','later'],at:8}
  ]})
  const t=project.tracks.at(-1),[left,right,later]=t.clips
  assert.deepEqual(t.clips.map(c=>[c.start,c.length,c.offset]),[[1,7,2],[8,7,9],[16,12,0]])
  assert.equal(left.pattern,later.pattern)
  assert.notEqual(left.pattern,right.pattern)
  assert.equal(results.find(r=>r.op==='split_clips').id,right.id)
  assert.deepEqual(t.patterns[left.pattern].map(n=>[n.start,n.duration,n.note]),[[2,3.5,60],[5.5,4.5,65]])
  assert.deepEqual(t.patterns[right.pattern].map(n=>[n.start,n.duration,n.note]),[[2,3.5,60],[5.5,4.5,65]])
  assert.notEqual(t.patterns[left.pattern][0].id,t.patterns[right.pattern][0].id)
})

test('MCP merges selected MIDI clips and returns a usable alias for the result',async()=>{
  const p=demo(), {revision}=await projectInfo(p)
  const {project,results}=await editProject(p,{revision,operations:[
    {op:'add_track',type:'atlas-s2',alias:'pad'},
    {op:'add_clip',track:'pad',start:16,length:16,pattern:0,alias:'verse'},
    {op:'add_clip',track:'pad',start:48,length:16,pattern:1,alias:'outro'},
    {op:'add_note',track:'pad',pattern:0,start:0,note:60,duration:4},
    {op:'add_note',track:'pad',pattern:1,start:1,note:55,duration:4},
    {op:'merge_midi_clips',clips:['verse','outro'],alias:'combined'},
    {op:'edit_clip',track:'pad',clip:'combined',name:'Combined MIDI'}
  ]})
  const t=project.tracks.at(-1),[clip]=t.clips
  assert.equal(clip.id,results.find(r=>r.op==='merge_midi_clips').id)
  assert.deepEqual([clip.name,clip.start,clip.length,clip.period],['Combined MIDI',16,48,48])
  assert.deepEqual(t.patterns[clip.pattern].map(n=>n.start),[0,33])
})

test('MCP performance and transport requests are forwarded to the selected studio',async()=>{
  const seen=[]
  const b={callStudio:async(name,args)=>{seen.push({name,args});return {ok:true}}}
  for(const [name,args] of [['get_performance',{limit:30,include_modules:true,studio_id:'test'}],['transport',{action:'play'}],['transport',{action:'pause'}],['transport',{action:'stop'}]]){
    const res=await protocol(post('/mcp',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}}),b)
    assert.equal(JSON.parse((await res.json()).result.content[0].text).ok,true)
    assert.deepEqual(seen.at(-1),{name,args})
  }
})
test('Audio tools return a typed MCP audio block, never base64 in metadata or analysis results',async()=>{
  const b={callStudio:async()=>({mix:{peakDbfs:-6},audio:{mimeType:'audio/wav',data:'AA==',sampleRate:48000}})}
  const call=async name=>(await (await protocol(post('/mcp',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name}}),b)).json()).result
  const result=await call('capture_audio')
  assert.deepEqual(result.content[1],{type:'audio',mimeType:'audio/wav',data:'AA=='})
  assert.equal(JSON.parse(result.content[0].text).audio.data,undefined)
})
