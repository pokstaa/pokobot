// POKOBOT -> Shrine Socket.IO WebSocket relay.
// Deploy as a Cloudflare Worker. Set secret SHRINE_API_KEY in Worker settings.
// Optional variable ALLOWED_ORIGIN may be set to the exact POKOBOT preview origin.
export async function handleShrineStream(request, env) {
  const url=new URL(request.url);
  if(request.method==='GET'&&url.pathname==='/health')return new Response(JSON.stringify({ok:true,service:'pokobot-shrine-relay'}),{headers:{'content-type':'application/json','cache-control':'no-store'}});
  if(!['/socket.io/','/socket.io','/api/shrine-stream/socket.io/','/api/shrine-stream/socket.io'].includes(url.pathname))return new Response('Not found',{status:404});
  if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response('WebSocket required',{status:426});
  if(!env.SHRINE_API_KEY)return new Response('Missing SHRINE_API_KEY secret',{status:503});
  const origin=request.headers.get('Origin')||'';
  const allowed=env.ALLOWED_ORIGIN||'';
  if(allowed&&origin!==allowed)return new Response('Origin not allowed',{status:403});
  if(!allowed&&!/\.vercel\.app$/.test(new URL(origin||'https://invalid').hostname))return new Response('Origin not allowed',{status:403});
  const upstreamUrl=new URL('https://sol.shrine.trade/socket.io/');
  upstreamUrl.search=url.search;
  const upstreamResponse=await fetch(upstreamUrl.toString(),{headers:{Upgrade:'websocket'}});
  const upstream=upstreamResponse.webSocket;
  if(!upstream)return new Response('Shrine WebSocket unavailable',{status:502});
  const pair=new WebSocketPair(),client=pair[0],server=pair[1];
  server.accept();upstream.accept();
  let authInjected=false,closed=false;
  const closeBoth=(code=1000,reason='closed')=>{if(closed)return;closed=true;try{server.close(code,reason)}catch(_){}try{upstream.close(code,reason)}catch(_){}};
  server.addEventListener('message',event=>{
   if(closed)return;let data=event.data;
   if(typeof data==='string'&&data.startsWith('40')&&!authInjected){data='40'+JSON.stringify({api_key:env.SHRINE_API_KEY});authInjected=true}
   try{upstream.send(data)}catch(_){closeBoth(1011,'upstream send failed')}
  });
  upstream.addEventListener('message',event=>{if(closed)return;try{server.send(event.data)}catch(_){closeBoth(1011,'client send failed')}});
  server.addEventListener('close',()=>closeBoth());upstream.addEventListener('close',()=>closeBoth());
  server.addEventListener('error',()=>closeBoth(1011,'client error'));upstream.addEventListener('error',()=>closeBoth(1011,'upstream error'));
  return new Response(null,{status:101,webSocket:client});
}

export default { fetch: handleShrineStream };
