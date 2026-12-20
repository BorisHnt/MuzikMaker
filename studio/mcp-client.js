const origin='https://muzikmaker-mcp.boris-hanicotte.workers.dev'
const endpoint=origin.replace('https:','wss:')+'/bridge'
const storageKey='muzikmaker.mcp.browser.v1'
export function connectMCP(execute) {
  const button=document.querySelector('#mcp-status'), form=document.querySelector('#mcp-pair'), keyInput=form.querySelector('input'), message=form.querySelector('output')
  let token;try{token=localStorage.getItem(storageKey)}catch{}
  let socket, retry=1000,timer,ping,active=true
  function state(text,connected=false) {
    button.textContent='MCP · '+text
    button.dataset.connected=String(connected)
    button.title=connected?'MCP connected · click for settings':'Connect MuzikMaker MCP'
  }
  function stopRetry(){clearTimeout(timer);clearInterval(ping)}
  function remember(value){token=value;try{if(value)localStorage.setItem(storageKey,value);else localStorage.removeItem(storageKey)}catch{}}
  function connect() {
    stopRetry()
    if(!active||!token)return state('OFF')
    state('CONNECTING')
    const ws=new WebSocket(endpoint,['muzikmaker.v1',token]);socket=ws
    ws.onopen=()=>{if(ws!==socket)return;keyInput.value=''}
    ws.onmessage=async({data})=>{
      if(ws!==socket||data==='pong')return
      let m;try{m=JSON.parse(data)}catch{return}
      if(m.type==='auth_error'){
        remember(null);state('LOCKED');message.textContent='Invalid key. Check the Cloudflare OWNER_KEY secret.';return
      }
      if(m.type==='ready'){
        retry=1000;state('CONNECTED',true);message.textContent='Connected. Reconnects automatically.';if(form.open)form.close()
        ping=setInterval(()=>{if(ws.readyState===1)ws.send('ping')},30000);return
      }
      if(m.type!=='command'||typeof m.id!=='string'||m.deadline<Date.now())return
      try{
        const value=await execute(m.name,m.args||{})
        if(ws.readyState===1) {
          const result=JSON.stringify({type:'result',id:m.id,ok:true,value})
          if(result.length>=1_900_000)throw Error('Response too large. Request one track, module or pattern using compact filters.')
          ws.send(result)
        }
      }catch(e){if(ws.readyState===1)ws.send(JSON.stringify({type:'result',id:m.id,ok:false,error:String(e.message||e)}))}
    }
    ws.onclose=()=>{if(ws!==socket)return;stopRetry();state(token?'RECONNECTING':'OFF');if(active&&token){timer=setTimeout(connect,retry);retry=Math.min(retry*2,30000)}else if(form.open&&!message.textContent)message.textContent='Connection unavailable. Check Worker configuration.'}
    ws.onerror=()=>{if(ws===socket&&form.open)message.textContent='Server unreachable or OWNER_KEY not configured.'}
  }
  button.onclick=()=>{message.textContent=button.dataset.connected==='true'?'Connected. Your local token is saved in this browser.':'Paste the one-time OWNER_KEY from your Worker configuration.';form.showModal()}
  form.querySelector('#mcp-connect').onclick=async e=>{
    e.preventDefault();const control=e.currentTarget,k=keyInput.value
    if(k.length<32){message.textContent='Use a random key of at least 32 characters.';return}
    control.disabled=true;message.textContent='Pairing…'
    try {
      const res=await fetch(origin+'/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:k}),credentials:'omit'})
      const data=await res.json()
      if(!res.ok||!data.token)throw Error(data.error||'Pairing failed')
      keyInput.value='';remember(data.token);active=true;socket?.close();message.textContent='';connect()
    }catch(e){message.textContent=String(e.message||e)}finally{control.disabled=false}
  }
  form.querySelector('#mcp-forget').onclick=e=>{e.preventDefault();active=false;stopRetry();remember(null);socket?.close();socket=null;state('OFF');message.textContent='Disconnected only on this browser. Pair again to resume.'}
  if(token)connect();else state('OFF')
}
