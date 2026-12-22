/* POKOBOT free selected-token trade tape.
 * PublicNode/Solana public RPC: no API key or paid plan. Shared capacity; best effort only.
 * Uses confirmed transactions across major Solana DEXes; requires a buy/sell/swap instruction and signer-owned token/SOL deltas.
 */
(() => {
 'use strict';
 const RPCS=[
  {ws:'wss://solana-rpc.publicnode.com',http:'https://solana-rpc.publicnode.com',name:'PublicNode'},
  {ws:'wss://api.mainnet-beta.solana.com',http:'https://api.mainnet-beta.solana.com',name:'Solana public RPC'}
 ];
 const PROGRAMS=[
  '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P', // Pump.fun bonding curve
  'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA', // PumpSwap
  'LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj', // Raydium LaunchLab
  '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8', // Raydium AMM v4
  'CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C', // Raydium CPMM
  'CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK', // Raydium CLMM
  'dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN', // Meteora DBC
  'cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG', // Meteora DAMM v2
  'LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo', // Meteora DLMM
  'boop8hVGQGqehUK2iVEMEnMrL5RbjywRzHKBmBE7ry4', // Boop.fun
  'MoonCVVNZFSYkqNXP6bxHLPL6QQJiMagDL3qcqUQTrG', // Moonit
  'waveQX2yP3H1pVU8djGvEHmYg8uamQ84AuyGtpsrXTF', // Orca Wavebreak
  'HEAVENoP2qxoeuF8Dj2oT1GHEnu49U5mJYkdeC8BAX2o', // Heaven
  '5U3EU2ubXtK84QcRjWVmYt9RaDyA8gKxdUrPFXmZyaki' // Virtuals
];
 let socket=null,activeMint=null,activePool=null,activeAddresses=[],providerIndex=0,requestId=10,pendingSubscriptions=new Map(),subscriptions=new Map(),retryTimer=null,stopped=true,busy=false,queue=[],seen=new Set(),dropped=0,backfillComplete=false,backfilled=0;
 const status=(message,kind='wait')=>{
  const el=document.querySelector('#freeStreamStatus');
  if(el)el.textContent=message;
  const side=document.querySelector('#freeTradeStatus');
  if(side){side.textContent='Free trade tape · '+(kind==='good'?'connected':kind==='bad'?'limited':'connecting');side.dataset.state=kind}document.querySelectorAll('#freeStreamStatus').forEach(node=>{node.textContent=message;node.dataset.state=kind});
 };
 const rpcHttp=()=>RPCS[providerIndex].http;
 const send=(method,params,id=++requestId)=>{if(socket?.readyState===1)socket.send(JSON.stringify({jsonrpc:'2.0',id,method,params}));return id};
 function stop(){
  stopped=true;activeMint=null;activePool=null;activeAddresses=[];pendingSubscriptions.clear();subscriptions.clear();queue=[];busy=false;
  if(retryTimer)clearTimeout(retryTimer);retryTimer=null;
  if(socket){const old=socket;socket=null;try{old.close()}catch{}}
 }
 function start(mint,pool=null,attempt=0){
  const requestedPool=pool||null,requestedAddresses=[...new Set([requestedPool,mint].filter(Boolean))];
  if(mint&&activeMint===mint&&socket?.readyState===1){
   activePool=requestedPool;
   const missing=requestedAddresses.filter(address=>!activeAddresses.includes(address));
   if(!missing.length)return;
   for(const address of missing){activeAddresses.push(address);const id=++requestId;pendingSubscriptions.set(id,address);send('logsSubscribe',[{mentions:[address]},{commitment:'confirmed'}],id)}
   backfillMint(mint,missing);
   return;
  }
  if(mint&&activeMint===mint&&activePool===requestedPool&&socket?.readyState===0&&requestedAddresses.length===activeAddresses.length&&requestedAddresses.every(address=>activeAddresses.includes(address)))return;
  stop();if(!mint||!window.WebSocket)return;
  stopped=false;activeMint=mint;activePool=pool||null;activeAddresses=[...new Set([activePool,mint].filter(Boolean))];providerIndex=attempt%RPCS.length;seen.clear();dropped=0;backfillComplete=false;backfilled=0;
  status('Connecting free confirmed trade tape · '+RPCS[providerIndex].name+'…');
  try{
   const ws=new WebSocket(RPCS[providerIndex].ws);socket=ws;
   ws.onopen=()=>{if(socket!==ws||stopped)return;activeAddresses.forEach(address=>{const id=++requestId;pendingSubscriptions.set(id,address);send('logsSubscribe',[{mentions:[address]},{commitment:'confirmed'}],id)});backfillMint(mint,activeAddresses)};
   ws.onmessage=e=>{
    if(socket!==ws||stopped)return;
    let msg;try{msg=JSON.parse(e.data)}catch{return}
    if(pendingSubscriptions.has(msg.id)){const address=pendingSubscriptions.get(msg.id);pendingSubscriptions.delete(msg.id);if(Number.isInteger(msg.result)){subscriptions.set(msg.result,address);status('FREE STREAM CONNECTED · '+subscriptions.size+'/'+activeAddresses.length+' pool/token feeds · confirmed transactions','good')}else status('One address feed unavailable · remaining feed continues','wait');return}
    const v=msg.params?.result?.value;
    if(msg.method==='logsNotification'&&v?.signature&&!v.err){
     const sig=v.signature;if(seen.has(sig))return;seen.add(sig);
     if(seen.size>1200)seen.delete(seen.values().next().value);
     if(queue.length>=200){queue.shift();dropped++}
     queue.push({signature:sig,logs:v.logs||[]});drain();
    }
    if(msg.error){if(pendingSubscriptions.has(msg.id)){pendingSubscriptions.delete(msg.id);status('Public RPC rejected one address feed · remaining feed continues','wait')}else{status('Public RPC rejected the stream request · switching endpoint','bad');failover(ws)}}
   };
   ws.onerror=()=>{if(socket===ws&&!stopped)failover(ws)};
   ws.onclose=()=>{if(socket===ws&&!stopped)failover(ws)};
  }catch{status('Free public RPC unavailable · retrying','bad');scheduleRetry()}
 }
 function failover(ws){
  if(socket!==ws||stopped)return;
  try{ws.close()}catch{}socket=null;
  scheduleRetry();
 }
 function scheduleRetry(){
  if(retryTimer||stopped)return;
  retryTimer=setTimeout(()=>{retryTimer=null;if(!stopped&&activeMint)start(activeMint,activePool,(providerIndex+1)%RPCS.length)},3500);
 }
 async function getTransaction(signature){
  const body={jsonrpc:'2.0',id:1,method:'getTransaction',params:[signature,{encoding:'jsonParsed',commitment:'confirmed',maxSupportedTransactionVersion:1}]};
  const r=await fetch(rpcHttp(),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(8500)});
  if(!r.ok)throw Error('RPC '+r.status);
  const j=await r.json();if(j.error)throw Error(j.error.message||'getTransaction failed');return j.result;
 }
 const uiAmount=row=>{
  const amount=row?.uiTokenAmount?.amount,decimals=Number(row?.uiTokenAmount?.decimals)||0;
  if(amount==null)return Number(row?.uiTokenAmount?.uiAmountString||row?.uiTokenAmount?.uiAmount)||0;
  try{return Number(BigInt(amount))/Math.pow(10,decimals)}catch{return 0}
 };
 async function backfillMint(mint,addresses=[mint]){if(!mint)return;backfillComplete=false;backfilled=0;try{for(const address of addresses){if(activeMint!==mint||stopped)break;const body={jsonrpc:'2.0',id:91,method:'getSignaturesForAddress',params:[address,{limit:30,commitment:'confirmed'}]};const response=await fetch(rpcHttp(),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});if(!response.ok)throw Error('RPC '+response.status);const payload=await response.json();if(payload.error)throw Error(payload.error.message||'trade history unavailable');if(!Array.isArray(payload.result))continue;for(const item of payload.result){if(activeMint!==mint||stopped)break;if(!item?.signature||item.err||seen.has(item.signature))continue;seen.add(item.signature);if(seen.size>1200)seen.delete(seen.values().next().value);try{const tx=await getTransaction(item.signature);const event=parseTrade(tx,mint,tx?.meta?.logMessages||[],item.signature);if(event&&typeof window.POKOBOT_RECORD_TRADE==='function'){window.POKOBOT_RECORD_TRADE(event,event.txType);backfilled++}}catch(error){seen.delete(item.signature);status('Recent trade history partially unavailable · '+String(error.message||error).slice(0,60),'wait')}await new Promise(resolve=>setTimeout(resolve,140))}}}catch(error){status('Recent pool history partially unavailable · live tape remains active','wait')}finally{if(activeMint===mint){backfillComplete=true;if(backfilled)status('FREE STREAM CONNECTED · '+backfilled+' recent swaps loaded + live tape · '+RPCS[providerIndex].name,'good')}}}
 function isSwapInstruction(logs){return (logs||[]).some(line=>/Program log: Instruction:\s*(?:buy|sell|swap|token[_]?buy|token[_]?sell)[a-z0-9_]*/i.test(line))}
 function parseTrade(tx,mint,logs,signature){
  if(!tx?.meta||tx.meta.err)return null;
  if(!logs.some(line=>PROGRAMS.some(id=>line.includes('Program '+id+' invoke')))||!isSwapInstruction(logs))return null;
  const message=tx.transaction?.message||{},keys=message.accountKeys||[],signers=new Set(keys.filter(k=>typeof k==='object'&&k?.signer===true).map(k=>k.pubkey));
  const pre=tx.meta.preTokenBalances||[],post=tx.meta.postTokenBalances||[],owners=new Map();
  for(const row of pre){if(row.mint!==mint||!row.owner||!signers.has(row.owner))continue;const x=owners.get(row.owner)||{pre:0,post:0};x.pre+=uiAmount(row);owners.set(row.owner,x)}
  for(const row of post){if(row.mint!==mint||!row.owner||!signers.has(row.owner))continue;const x=owners.get(row.owner)||{pre:0,post:0};x.post+=uiAmount(row);owners.set(row.owner,x)}
  let best=null;
  for(const [owner,x] of owners){const delta=x.post-x.pre;if(!best||Math.abs(delta)>Math.abs(best.delta))best={owner,delta}}
  if(!best||!Number.isFinite(best.delta)||Math.abs(best.delta)<=0)return null;
  const ownerIndex=keys.findIndex(k=>(typeof k==='string'?k:k.pubkey)===best.owner);
  if(ownerIndex<0||keys[ownerIndex]?.signer!==true)return null;
  const preLamports=Number(tx.meta.preBalances?.[ownerIndex]),postLamports=Number(tx.meta.postBalances?.[ownerIndex]);
  if(!Number.isFinite(preLamports)||!Number.isFinite(postLamports))return null;
  const feePayer=(typeof keys[0]==='string'?keys[0]:keys[0]?.pubkey)===best.owner;
  const fee=feePayer?(Number(tx.meta.fee)||0)/1e9:0;
  const solDelta=(postLamports-preLamports)/1e9;
  const wsolMint='So11111111111111111111111111111111111111112';
  const wsolPre=pre.filter(row=>row.mint===wsolMint&&row.owner===best.owner).reduce((sum,row)=>sum+uiAmount(row),0);
  const wsolPost=post.filter(row=>row.mint===wsolMint&&row.owner===best.owner).reduce((sum,row)=>sum+uiAmount(row),0);
  const wrappedDelta=wsolPost-wsolPre;
  const type=best.delta>0?'buy':'sell';
  const solAmount=type==='buy'?Math.max(0,wrappedDelta<0?-wrappedDelta:-solDelta-fee):Math.max(0,wrappedDelta>0?wrappedDelta:solDelta+fee);
  if(!(solAmount>0))return null;
  return {mint,traderPublicKey:best.owner,tokenAmount:Math.abs(best.delta),solAmount,txType:type,signature,blockTime:tx.blockTime??null,slot:tx.slot??null,source:'PublicNode confirmed RPC'};
 }
 async function drain(){
  if(busy||stopped||!queue.length)return;
  busy=true;const item=queue.shift();
  try{
   let tx=await getTransaction(item.signature);
   if(!tx){await new Promise(resolve=>setTimeout(resolve,350));tx=await getTransaction(item.signature)}
   const event=parseTrade(tx,activeMint,item.logs,item.signature);window.__POKOBOT_FREE_PARSE_DIAG={event,logs:item.logs,tx:{hasMeta:!!tx?.meta,metaError:tx?.meta?.err||null,accountKeys:tx?.transaction?.message?.accountKeys?.map(k=>({pubkey:typeof k==='string'?k:k?.pubkey,signer:typeof k==='object'?k?.signer:null})),preTokenCount:tx?.meta?.preTokenBalances?.length||0,postTokenCount:tx?.meta?.postTokenBalances?.length||0,preBalances:tx?.meta?.preBalances,postBalances:tx?.meta?.postBalances}};
   if(event&&activeMint===event.mint&&typeof window.POKOBOT_RECORD_TRADE==='function'){
    window.POKOBOT_RECORD_TRADE(event,event.txType);
    status('LIVE · confirmed Solana DEX trade deltas · '+RPCS[providerIndex].name,'good');
    const chart=document.querySelector('#chartStatus');
    if(chart&&window.POKOBOT_STATE?.chartRange==='1s')chart.textContent='LIVE · 1-SECOND TRADE CANDLES · SOL/token · confirmed on-chain balance deltas via free public RPC.';
   }
  }catch(e){status('Free RPC is rate-limited or unavailable · '+String(e.message||e).slice(0,72),'bad')}
  finally{busy=false;if(dropped)status('Free RPC backlog · '+dropped+' event(s) skipped by local queue limit','wait');if(queue.length)setTimeout(drain,120)}
 }
 const originalOpenDrawer=openDrawer;
 openDrawer=function(mint){const result=originalOpenDrawer(mint);start(mint,state.tokens.get(mint)?.pool||null);return result};
 const originalCloseDrawer=closeDrawer;
 closeDrawer=function(){stop();return originalCloseDrawer()};
 window.addEventListener('beforeunload',stop);
 const poolReconcileTimer=setInterval(()=>{if(stopped||!activeMint)return;const appState=window.POKOBOT_STATE,selected=appState?.tokens?.get?.(activeMint),pool=selected?.pool||null;if(pool&&(!activeAddresses.includes(pool)||activePool!==pool))start(activeMint,pool)},1500);
 window.addEventListener('beforeunload',()=>clearInterval(poolReconcileTimer));
 window.POKOBOT_FREE_STREAM={start,stop,isSwapInstruction,get status(){return{connected:socket?.readyState===1,mint:activeMint,pool:activePool,addresses:[...activeAddresses],subscriptions:subscriptions.size,provider:RPCS[providerIndex].name,queued:queue.length,dropped,backfillComplete,backfilled}}};
})();
