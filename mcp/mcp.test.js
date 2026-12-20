import test from 'node:test'
import assert from 'node:assert/strict'
import { issue,verify,hash,oauth } from './auth.js'
import { protocol } from './protocol.js'
import { demo,validate } from '../studio/project.js'
import { catalogInfo,projectInfo,editProject } from '../studio/mcp-commands.js'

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
  assert.equal(listing.result.tools.length,5)
  const status=await (await call('tools/call',{name:'studio_status'})).json()
  assert.equal(JSON.parse(status.result.content[0].text).online,false)
})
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
