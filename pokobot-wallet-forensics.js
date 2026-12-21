/* POKOBOT Personal Wallet Forensics — public RPC only, read-only.
 * Never requests a seed phrase, private key, signature, or wallet permission.
 * History-derived flows are evidence, not complete accounting or realised PnL.
 */
(()=>{'use strict';
 const ENDPOINTS=['https://solana-rpc.publicnode.com','https://api.mainnet.solana.com'];
 const TOKEN_PROGRAMS=['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'];
 const SOL='So11111111111111111111111111111111111111112';
 let endpoint=0,busy=false,lastScan=0,lastWallet='',timer=null;
 const $=id=>document.getElementById(id);
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const short=s=>s?String(s).slice(0,5)+'…'+String(s).slice(-5):'—';
 const num=(n,d=4)=>Number.isFinite(Number(n))?Number(n).toLocaleString('en-US',{maximumFractionDigits:d}):'—';
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 async function rpc(method,params){
  let last;
  for(let attempt=0;attempt<ENDPOINTS.length;attempt++){
   const url=ENDPOINTS[(endpoint+attempt)%ENDPOINTS.length];
   try{const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(9000)});
    if(response.status===429||response.status===403)throw Object.assign(Error('RPC rate limited ('+response.status+')'),{limited:true});
    if(!response.ok)throw Error('RPC HTTP '+response.status);
    const body=await response.json();if(body.error)throw Error(body.error.message||method+' failed');
    endpoint=(endpoint+attempt)%ENDPOINTS.length;return body.result;
   }catch(e){last=e;if(e.limited)await sleep(700*(attempt+1));}
  }throw last||Error('All public RPC endpoints unavailable');
 }
 const amount=b=>Number(b?.uiTokenAmount?.uiAmountString??b?.uiTokenAmount?.uiAmount??0)||0;
 function deltas(tx,wallet){
  if(!tx?.meta||tx.meta.err)return[];
  const pre=tx.meta.preTokenBalances||[],post=tx.meta.postTokenBalances||[],mints=new Set([...pre,...post].filter(x=>x.owner===wallet).map(x=>x.mint)),out=[];
  for(const mint of mints){const before=pre.filter(x=>x.owner===wallet&&x.mint===mint).reduce((n,x)=>n+amount(x),0),after=post.filter(x=>x.owner===wallet&&x.mint===mint).reduce((n,x)=>n+amount(x),0),delta=after-before;if(Math.abs(delta)>0)out.push({mint,delta})}
  const msg=tx.transaction?.message||{},keys=msg.accountKeys||[],idx=keys.findIndex(k=>(typeof k==='string'?k:k.pubkey)===wallet);
  const solDelta=idx>=0?(Number(tx.meta.postBalances?.[idx]||0)-Number(tx.meta.preBalances?.[idx]||0))/1e9:NaN;
  return out.map(x=>({...x,solDelta,signature:tx.transaction?.signatures?.[0]||'',blockTime:tx.blockTime||null,slot:tx.slot||null}));
 }
 function render(data){
  const box=$('walletForensicsResults');if(!box)return;
  const holdings=data.holdings||[],history=data.history||[];
  const rows=holdings.slice(0,18).map(h=>{const token=window.POKOBOT_STATE?.tokens?.get?.(h.mint),price=Number(token?.priceUsd??token?.price),value=Number.isFinite(price)&&price>0?h.amount*price:null;
   return '<tr><td><b>'+(esc(token?.symbol||short(h.mint)))+'</b><small>'+esc(short(h.mint))+'</small></td><td>'+esc(num(h.amount,6))+'</td><td>'+(value==null?'—':('$'+num(value,2)))+'</td><td><a href="https://solscan.io/token/'+encodeURIComponent(h.mint)+'" target="_blank" rel="noopener">TOKEN ↗</a></td></tr>'}).join('');
  const txs=history.slice(0,15).map(x=>'<tr><td>'+esc(x.blockTime?new Date(x.blockTime*1000).toLocaleString():'Recent')+'</td><td><b>'+esc(x.delta>0?'IN':'OUT')+'</b><small>'+esc(short(x.mint))+'</small></td><td>'+esc(num(Math.abs(x.delta),5))+'</td><td>'+esc(Number.isFinite(x.solDelta)?num(x.solDelta,4)+' SOL':'unknown')+'</td><td><a href="https://solscan.io/tx/'+encodeURIComponent(x.signature)+'" target="_blank" rel="noopener">TX ↗</a></td></tr>').join('');
  box.innerHTML='<div class="tool-results"><div class="confidence-line"><span class="confidence-pill">READ-ONLY RPC</span><span class="confidence-pill">'+esc(data.source)+'</span><span class="confidence-pill">'+esc(data.scanned)+' TX CHECKED</span></div><div class="wallet-forensic-metrics"><div><small>SOL BALANCE</small><b>'+esc(num(data.sol,5))+'</b></div><div><small>TOKEN ACCOUNTS</small><b>'+holdings.length+'</b></div><div><small>RECENT TOKEN FLOWS</small><b>'+history.length+'</b></div></div><h4>Current token balances</h4><div class="table-scroll"><table><thead><tr><th>ASSET</th><th>AMOUNT</th><th>KNOWN VALUE</th><th></th></tr></thead><tbody>'+ (rows||'')+'</tbody></table></div><h4>Recent token movements</h4><p class="tool-note">Token balance changes are on-chain facts. SOL deltas include fees and other instructions; these are not automatically classified as swaps.</p><div class="table-scroll"><table><thead><tr><th>TIME</th><th>FLOW</th><th>TOKEN</th><th>WALLET SOL Δ</th><th></th></tr></thead><tbody>'+txs+'</tbody></table></div><p class="tool-note">Estimated values appear only when POKOBOT already has a price for that mint. Cost basis, transfers, airdrops, LP activity and realised PnL require deeper transaction decoding; no profit figure is invented.</p></div>';
 }
 async function scan(){
  if(busy)return;const wallet=window.POKOBOT_STATE?.walletAddress;
  if(!wallet){$('walletForensicsStatus').textContent='Connect Phantom first. Only the public address is read; no signing is requested.';return}
  busy=true;const btn=$('scanPersonalWallet');if(btn){btn.disabled=true;btn.textContent='SCANNING PUBLIC CHAIN…'}
  $('walletForensicsStatus').textContent='Reading SOL balance, SPL + Token-2022 holdings and recent confirmed transactions…';
  try{
   const [balance,...accountSets]=await Promise.all([rpc('getBalance',[wallet,{commitment:'confirmed'}]),...TOKEN_PROGRAMS.map(program=>rpc('getTokenAccountsByOwner',[wallet,{programId:program},{encoding:'jsonParsed',commitment:'confirmed'}]))]);
   const holdingsMap=new Map();for(const set of accountSets)for(const row of set.value||[]){const info=row.account?.data?.parsed?.info;if(!info?.mint)continue;const amountNow=Number(info.tokenAmount?.uiAmountString??info.tokenAmount?.uiAmount??0)||0;if(amountNow>0)holdingsMap.set(info.mint,(holdingsMap.get(info.mint)?.amount||0)+amountNow)}
   const signatures=await rpc('getSignaturesForAddress',[wallet,{limit:24,commitment:'confirmed'}]);
   const history=[];let scanned=0;
   for(const item of signatures||[]){if(item.err)continue;try{const tx=await rpc('getTransaction',[item.signature,{encoding:'jsonParsed',commitment:'confirmed',maxSupportedTransactionVersion:1}]);scanned++;if(tx){const rows=deltas(tx,wallet);for(const row of rows)history.push({...row,signature:item.signature,blockTime:tx.blockTime,slot:tx.slot})}}catch(e){if(/429|403|rate|limit/i.test(String(e.message)))break}await sleep(120)}
   history.sort((a,b)=>(b.blockTime||0)-(a.blockTime||0));
   const data={wallet,sol:Number(balance.value||0)/1e9,holdings:[...holdingsMap].map(([mint,x])=>({mint,amount:x.amount})).sort((a,b)=>b.amount-a.amount),history,scanned,source:ENDPOINTS[endpoint].includes('publicnode')?'PublicNode':'Solana public RPC',updatedAt:Date.now()};
   localStorage.setItem('pokobot_wallet_forensics_v1',JSON.stringify({...data,history:history.slice(0,60),holdings:data.holdings.slice(0,100)}));
   render(data);lastScan=Date.now();lastWallet=wallet;$('walletForensicsStatus').textContent='Updated '+new Date(lastScan).toLocaleTimeString()+' · '+data.holdings.length+' holdings · '+history.length+' recent token movements · '+scanned+' transactions inspected.';
  }catch(e){$('walletForensicsStatus').textContent='Scan incomplete: '+String(e.message||e)+'. Try again after the public RPC cools down.'}
  finally{busy=false;if(btn){btn.disabled=false;btn.textContent='REFRESH WALLET INTELLIGENCE'}}
 }
 function restore(){try{const saved=JSON.parse(localStorage.getItem('pokobot_wallet_forensics_v1')||'null');if(saved&&saved.wallet===window.POKOBOT_STATE?.walletAddress)render(saved)}catch{}}
 document.addEventListener('DOMContentLoaded',()=>{const btn=$('scanPersonalWallet');if(btn)btn.addEventListener('click',scan);restore();timer=setInterval(()=>{if(window.POKOBOT_STATE?.walletAddress&&window.POKOBOT_STATE.walletAddress===lastWallet&&Date.now()-lastScan>120000)scan()},15000)});
 window.POKOBOT_WALLET_FORENSICS={scan,deltas,restore,get status(){return{busy,lastScan,lastWallet}}};
})();