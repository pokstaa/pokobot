/* POKOBOT independent coin monitor.
 * One shared public Solana WebSocket, independent mint/pool subscriptions and per-mint state.
 * Public RPC is best-effort; bounded concurrency avoids pretending a free endpoint is unlimited.
 */
(()=>{'use strict';
 const RPCS=[
  {ws:'wss://solana-rpc.publicnode.com',http:'https://solana-rpc.publicnode.com',name:'PublicNode'},
  {ws:'wss://api.mainnet.solana.com',http:'https://api.mainnet.solana.com',name:'Solana public RPC'}
 ];
 const PROGRAMS=['6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P','pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA','LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj','675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8','CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C','CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK','dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN','cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG','LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo','boop8hVGQGqehUK2iVEMEnMrL5RbjywRzHKBmBE7ry4','MoonCVVNZFSYkqNXP6bxHLPL6QQJiMagDL3qcqUQTrG','waveQX2yP3H1pVU8djGvEHmYg8uamQ84AuyGtpsrXTF','HEAVENoP2qxoeuF8Dj2oT1GHEnu49U5mJYkdeC8BAX2o','5U3EU2ubXtK84QcRjWVmYt9RaDyA8gKxdUrPFXmZyaki'];
 const MAX_COINS=8,MAX_HISTORY=4;
 let socket=null,providerIndex=0,requestId=100,retryTimer=null,syncTimer=null,stopped=false,manualTarget=null;
 const tracks=new Map(),pending=new Map(),subToTrack=new Map(),queue=[],backfillJobs=[];
 let draining=false,backfilling=false,dropped=0,rotationCursor=0,lastRotationAt=0;
 const delay=ms=>new Promise(r=>setTimeout(r,ms));
 const short=s=>String(s||'').slice(0,5)+'…'+String(s||'').slice(-5);
 const selectedMint=()=>state.selected||manualTarget?.mint||null;
 const setCard=(mint,label,kind='wait')=>{
  const t=state.tokens.get(mint);if(t){t.scan=t.scan||{};t.scan.label=label;t.scan.kind=kind}
  document.querySelectorAll('.scan-pill').forEach(el=>{if(el.dataset.scanMint===mint){el.textContent=label;el.dataset.scanState=kind}});
 };
 const status=(message,kind='wait')=>{
  const el=document.querySelector('#freeStreamStatus');if(el){el.textContent=message;el.dataset.state=kind}
  const side=document.querySelector('#freeTradeStatus');if(side){side.textContent='Independent coin monitor · '+(kind==='good'?'connected':kind==='bad'?'limited':'connecting');side.dataset.state=kind}
 };
 const rpcHttp=()=>RPCS[providerIndex].http;
 const send=(method,params)=>{
  if(socket?.readyState!==1)return null;
  const id=++requestId;socket.send(JSON.stringify({jsonrpc:'2.0',id,method,params}));return id;
 };
 const uiAmount=row=>{
  const amount=row?.uiTokenAmount?.amount,decimals=Number(row?.uiTokenAmount?.decimals)||0;
  if(amount==null)return Number(row?.uiTokenAmount?.uiAmountString||row?.uiTokenAmount?.uiAmount)||0;
  try{return Number(BigInt(amount))/Math.pow(10,decimals)}catch{return 0}
 };
 function isSwapInstruction(logs){return(logs||[]).some(line=>/Program log: Instruction:\s*(?:buy|sell|swap|token[_]?buy|token[_]?sell)[a-z0-9_]*/i.test(line))}
 async function getTransaction(signature){
  const r=await fetch(rpcHttp(),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getTransaction',params:[signature,{encoding:'jsonParsed',commitment:'confirmed',maxSupportedTransactionVersion:0}]}),signal:AbortSignal.timeout(8500)});
  if(!r.ok)throw Error('RPC '+r.status);const j=await r.json();if(j.error)throw Error(j.error.message||'getTransaction failed');return j.result;
 }
 function parseTrade(tx,mint,logs,signature){
  if(!tx?.meta||tx.meta.err||!isSwapInstruction(logs))return null;
  if(!(logs||[]).some(line=>PROGRAMS.some(id=>line.includes('Program '+id+' invoke'))))return null;
  const message=tx.transaction?.message||{},keys=message.accountKeys||[],signers=new Set(keys.filter(k=>typeof k==='object'&&k?.signer===true).map(k=>k.pubkey));
  const pre=tx.meta.preTokenBalances||[],post=tx.meta.postTokenBalances||[],owners=new Map();
  for(const row of pre){if(row.mint!==mint||!row.owner||!signers.has(row.owner))continue;const x=owners.get(row.owner)||{pre:0,post:0};x.pre+=uiAmount(row);owners.set(row.owner,x)}
  for(const row of post){if(row.mint!==mint||!row.owner||!signers.has(row.owner))continue;const x=owners.get(row.owner)||{pre:0,post:0};x.post+=uiAmount(row);owners.set(row.owner,x)}
  let best=null;for(const [owner,x] of owners){const delta=x.post-x.pre;if(!best||Math.abs(delta)>Math.abs(best.delta))best={owner,delta}}
  if(!best||!Number.isFinite(best.delta)||Math.abs(best.delta)<=0)return null;
  const ownerIndex=keys.findIndex(k=>(typeof k==='string'?k:k.pubkey)===best.owner);
  if(ownerIndex<0||keys[ownerIndex]?.signer!==true)return null;
  const preLamports=Number(tx.meta.preBalances?.[ownerIndex]),postLamports=Number(tx.meta.postBalances?.[ownerIndex]);if(!Number.isFinite(preLamports)||!Number.isFinite(postLamports))return null;
  const feePayer=(typeof keys[0]==='string'?keys[0]:keys[0]?.pubkey)===best.owner,fee=feePayer?(Number(tx.meta.fee)||0)/1e9:0,solDelta=(postLamports-preLamports)/1e9,wsol='So11111111111111111111111111111111111111112';
  const wpre=pre.filter(x=>x.mint===wsol&&x.owner===best.owner).reduce((n,x)=>n+uiAmount(x),0),wpost=post.filter(x=>x.mint===wsol&&x.owner===best.owner).reduce((n,x)=>n+uiAmount(x),0),wrapped=wpost-wpre,type=best.delta>0?'buy':'sell';
  const solAmount=type==='buy'?Math.max(0,wrapped<0?-wrapped:-solDelta-fee):Math.max(0,wrapped>0?wrapped:solDelta+fee);
  if(!(solAmount>0))return null;
  return{mint,traderPublicKey:best.owner,tokenAmount:Math.abs(best.delta),solAmount,txType:type,signature,blockTime:tx.blockTime??null,slot:tx.slot??null,source:'PublicNode confirmed RPC'};
 }
 const getSeen=t=>{if(!t.seen)t.seen=new Set();return t.seen};
 function addTrack(mint,pool){
  if(!mint)return null;let t=tracks.get(mint);
  if(!t){t={mint,pool:pool||null,addresses:new Set(),subscribed:new Set(),seen:new Set(),trades:0,buys:0,sells:0,backfilled:0,backfillComplete:false,backfillQueued:false,firstSeen:Date.now()};tracks.set(mint,t)}
  // Preserve a previously discovered pool when a later refresh has no pool value.
  const effectivePool=pool||t.pool||null;t.pool=effectivePool;
  const addresses=[...new Set([effectivePool,mint].filter(Boolean))];
  const next=new Set(addresses);
  for(const old of [...t.addresses])if(!next.has(old)){for(const [id,ref] of subToTrack)if(ref.mint===mint&&ref.address===old){send('logsUnsubscribe',[id]);subToTrack.delete(id)}t.addresses.delete(old);t.subscribed.delete(old)}
  const added=[];for(const address of next)if(!t.addresses.has(address)){t.addresses.add(address);added.push(address);if(socket?.readyState===1)subscribe(t,address)}
  if(added.length&&(t.backfillComplete||t.backfillQueued)){t.backfillComplete=false;for(const address of added)backfillJobs.push({mint,address});runBackfills()}
  return t;
 }
 function subscribe(t,address){
  if(t.subscribed.has(address)||!socket||socket.readyState!==1)return;
  const id=++requestId;pending.set(id,{mint:t.mint,address});socket.send(JSON.stringify({jsonrpc:'2.0',id,method:'logsSubscribe',params:[{mentions:[address]},{commitment:'confirmed'}]}));
 }
 function connect(){
  if(stopped||socket||!tracks.size)return;
  try{
   const ws=new WebSocket(RPCS[providerIndex].ws);socket=ws;
   ws.onopen=()=>{if(socket!==ws||stopped)return;for(const t of tracks.values()){for(const address of t.addresses)subscribe(t,address);queueBackfill(t)}status('Connected · subscribing to independent mint/pool feeds for '+tracks.size+' coins','wait')};
   ws.onmessage=e=>{
    if(socket!==ws||stopped)return;let msg;try{msg=JSON.parse(e.data)}catch{return}
    if(pending.has(msg.id)){const ref=pending.get(msg.id);pending.delete(msg.id);const t=tracks.get(ref.mint);if(Number.isInteger(msg.result)&&t){t.subscribed.add(ref.address);subToTrack.set(msg.result,ref);setCard(ref.mint,'LIVE · '+t.subscribed.size+'/'+t.addresses.size,'good')}else if(t)setCard(ref.mint,'PARTIAL FEED','wait');updateSummary();return}
    if(msg.method==='logsNotification'){const ref=subToTrack.get(msg.params?.subscription),v=msg.params?.result?.value;if(!ref||!v?.signature||v.err)return;enqueue(ref.mint,v.signature,v.logs||[],'live')}
    if(msg.error){status('A public RPC subscription was rejected; other coin feeds continue','wait')}
   };
   ws.onerror=()=>failover(ws);ws.onclose=()=>failover(ws);
  }catch{status('Free public RPC unavailable · retrying','bad');scheduleRetry()}
 }
 function failover(ws){if(socket!==ws||stopped)return;socket=null;subToTrack.clear();pending.clear();for(const t of tracks.values())t.subscribed.clear();try{ws.close()}catch{}scheduleRetry()}
 function scheduleRetry(){if(retryTimer||stopped)return;retryTimer=setTimeout(()=>{retryTimer=null;if(!stopped){providerIndex=(providerIndex+1)%RPCS.length;connect()}},3500)}
 function enqueue(mint,signature,logs,source){
  const t=tracks.get(mint);if(!t||!signature)return;const seen=getSeen(t);if(seen.has(signature))return;seen.add(signature);if(seen.size>900)seen.delete(seen.values().next().value);
  if(queue.length>=500){queue.shift();dropped++}queue.push({mint,signature,logs,source});drain();
 }
 async function drain(){
  if(draining||!queue.length||stopped)return;draining=true;
  try{while(queue.length&&!stopped){const item=queue.shift(),t=tracks.get(item.mint);if(!t)continue;try{const tx=await getTransaction(item.signature),event=parseTrade(tx,item.mint,item.logs?.length?item.logs:tx?.meta?.logMessages||[],item.signature);if(event&&typeof window.POKOBOT_RECORD_TRADE==='function'){window.POKOBOT_RECORD_TRADE(event,event.txType);t.trades++;if(item.source==='history')t.backfilled++;if(event.txType==='buy')t.buys++;else t.sells++;setCard(item.mint,'LIVE · '+t.trades+' TRADES','good');if(state.selected===item.mint)status('LIVE · '+t.trades+' confirmed trades · '+RPCS[providerIndex].name,'good')}}catch(e){getSeen(t).delete(item.signature);t.lastError=String(e.message||e);setCard(item.mint,'RPC LIMITED','wait')}if(item.source==='live')await delay(90)}}
  finally{draining=false;updateSummary();if(queue.length)drain()}
 }
 function queueBackfill(t){
  if(t.backfillQueued||t.backfillComplete)return;t.backfillQueued=true;
  for(const address of t.addresses)backfillJobs.push({mint:t.mint,address});
  runBackfills();
 }
 async function runBackfills(){
  if(backfilling||stopped)return;backfilling=true;
  try{while(backfillJobs.length&&!stopped){const job=backfillJobs.shift(),t=tracks.get(job.mint);if(!t)continue;try{
    const r=await fetch(rpcHttp(),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getSignaturesForAddress',params:[job.address,{limit:MAX_HISTORY,commitment:'confirmed'}]}),signal:AbortSignal.timeout(8000)});
    if(!r.ok)throw Error('RPC '+r.status);const j=await r.json();if(j.error)throw Error(j.error.message);for(const item of j.result||[]){if(!item?.signature||item.err)continue;enqueue(t.mint,item.signature,[], 'history');await delay(130)}
   }catch(e){t.lastError=String(e.message||e)}}
   for(const t of tracks.values()){t.backfillQueued=false;t.backfillComplete=true;if(t.subscribed.size)setCard(t.mint,t.trades?'LIVE · '+t.trades+' TRADES':'LIVE · AWAITING SWAPS','good');else setCard(t.mint,'PARTIAL FEED','wait')}
  }finally{backfilling=false;updateSummary();if(backfillJobs.length&&!stopped)runBackfills()}
 }
 function desiredCoins(){
  const all=[...state.tokens.values()],selected=state.selected||manualTarget?.mint;
  const pinned=all.filter(t=>t.mint===selected||state.watch.has(t.mint)).sort((a,b)=>Number(b.mint===selected)-Number(a.mint===selected)||Number(b.liquidity||0)-Number(a.liquidity||0));
  if(manualTarget?.mint&&!pinned.some(t=>t.mint===manualTarget.mint))pinned.unshift({mint:manualTarget.mint,pool:manualTarget.pool||null,firstSeenAt:Date.now()});
  const pinnedIds=new Set(pinned.map(t=>t.mint)),rest=all.filter(t=>!pinnedIds.has(t.mint)).sort((a,b)=>Number(b.liquidity||0)-Number(a.liquidity||0)||Number(b.firstSeenAt||0)-Number(a.firstSeenAt||0));
  const slots=Math.max(0,MAX_COINS-Math.min(MAX_COINS,pinned.length));
  if(slots>0&&rest.length>slots&&Date.now()-lastRotationAt>=30000){rotationCursor=(rotationCursor+slots)%rest.length;lastRotationAt=Date.now()}
  const rotated=rest.length?rest.slice(rotationCursor).concat(rest.slice(0,rotationCursor)):[];
  return pinned.slice(0,MAX_COINS).concat(rotated.slice(0,Math.max(0,MAX_COINS-pinned.length))).slice(0,MAX_COINS);
 }
 function sync(){
  if(stopped)return;const desired=desiredCoins(),ids=new Set(desired.map(t=>t.mint));
  for(const [mint,t] of tracks)if(!ids.has(mint)){for(const [id,ref] of subToTrack)if(ref.mint===mint){send('logsUnsubscribe',[id]);subToTrack.delete(id)}tracks.delete(mint)}
  for(const coin of desired){const t=addTrack(coin.mint,coin.pool||null);if(t&&socket?.readyState===1){for(const address of t.addresses)subscribe(t,address);queueBackfill(t)}}
  if(tracks.size&&!socket)connect();if(!tracks.size&&socket){try{socket.close()}catch{}socket=null}
  updateSummary();
 }
 function updateSummary(){
  const rows=[...tracks.values()],selected=tracks.get(selectedMint()),live=rows.filter(t=>t.subscribed.size).length;
  if(selected){const label=selected.trades?'LIVE · '+selected.trades+' CONFIRMED TRADES':selected.subscribed.size?'LIVE · AWAITING FIRST SWAP':'CONNECTING SELECTED COIN';status(label+' · '+live+'/'+rows.length+' active · '+Math.max(0,state.tokens.size-rows.length)+' queued for rotation','good')}
  document.querySelectorAll('.scan-pill').forEach(el=>{const t=tracks.get(el.dataset.scanMint);if(t){el.textContent=t.trades?'LIVE · '+t.trades:t.subscribed.size?'MONITORING':'CONNECTING';el.dataset.scanState=t.subscribed.size?'good':'wait'}else{el.textContent='QUEUED';el.dataset.scanState='wait'}});
 }
 function start(mint,pool=null){stopped=false;manualTarget={mint,pool};sync()}
 function stop(){manualTarget=null;stopped=true;if(syncTimer)clearInterval(syncTimer);if(retryTimer)clearTimeout(retryTimer);try{socket?.close()}catch{}socket=null;tracks.clear();pending.clear();subToTrack.clear();queue.length=0;backfillJobs.length=0}
 const previousApi=window.POKOBOT_FREE_STREAM;
 const oldOpen=openDrawer,oldClose=closeDrawer;
 openDrawer=function(mint){const result=oldOpen(mint);try{previousApi?.stop()}catch{}manualTarget=null;sync();return result};
 closeDrawer=function(){const result=oldClose();sync();return result};
 if(previousApi){try{previousApi.stop()}catch{}}
 window.POKOBOT_FREE_STREAM={start,stop,isSwapInstruction,parseTrade,get status(){const t=tracks.get(selectedMint())||tracks.values().next().value;return{connected:!!socket&&socket.readyState===1&&!!t?.subscribed.size,mint:t?.mint||null,pool:t?.pool||null,addresses:t?[...t.addresses]:[],subscriptions:subToTrack.size,provider:RPCS[providerIndex].name,queued:queue.length,dropped,backfillComplete:!!t?.backfillComplete,backfilled:t?.backfilled||0,monitoredMints:[...tracks.keys()],discoveredCount:state.tokens.size,queuedCount:Math.max(0,state.tokens.size-tracks.size),rotationCursor,coins:[...tracks.values()].map(x=>({mint:x.mint,pool:x.pool,connected:x.subscribed.size>0,subscriptions:x.subscribed.size,trades:x.trades,buys:x.buys,sells:x.sells,backfillComplete:x.backfillComplete}))}}};
 sync();syncTimer=setInterval(sync,6000);window.addEventListener('beforeunload',stop);
})();