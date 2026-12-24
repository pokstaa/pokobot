(()=>{'use strict';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const API='https://api.dexscreener.com',GT='https://api.geckoterminal.com/api/v2';
const CACHE_KEY='pokobot.livefeed.v1',POLL_MARKET=20000,POLL_POOLS=60000;
let coins=[],activeScreen='coins',selected=null,lastMarketAt=0,lastPoolsAt=0,marketBusy=false,poolsBusy=false,chartBusy=false,chartRequest=0,chartRange='1h',chartTimer=null,chartSocket=null,liveCandles=[],livePool=null,liveReconnectTimer=null,liveReconnectDelay=1000,liveHistoryAt=0,poolCache=[],holderRequest=0,aiRequest=0,aiBriefCache=new Map(),walletProvider=null,walletStandardWallet=null,walletStandardAccount=null,walletAddress=null,walletDisplayName='',walletSolBalance=null,walletTokenBalance=null,lastSwapOrder=null,swapBusy=false,solanaSdkPromise=null,chartCandles=[],chartVisible=60,chartOffset=0,chartTimeframe='1h',chartLiveMode=false,chartPointers=new Map(),chartPinchStart=0,chartPinchVisible=60,chartDrag=null,chartCrosshair=null;
const INTEL_API_BASE=(window.POKOBOT_API_BASE||'https://pokobot-intel.calebpoko12.workers.dev').replace(/\/$/,'');
const HOLDER_PROFILE_API=INTEL_API_BASE+'/api/holder-profile';
const SHRINE_STREAM_PROXY=window.POKOBOT_SHRINE_STREAM_URL||'wss://pokobot-intel.calebpoko12.workers.dev/api/shrine-stream';
const fmt=(n,d=2)=>{n=Number(n);if(!Number.isFinite(n))return '—';if(n>=1e9)return '$'+(n/1e9).toFixed(2)+'B';if(n>=1e6)return '$'+(n/1e6).toFixed(2)+'M';if(n>=1e3)return '$'+(n/1e3).toFixed(1)+'K';if(n>=1)return '$'+n.toFixed(d);if(n>0)return '$'+n.toPrecision(3);return '—'};
const pct=n=>Number.isFinite(Number(n))?(Number(n)>=0?'+':'')+Number(n).toFixed(1)+'%':'—';
const count=n=>{n=Number(n);if(!Number.isFinite(n))return '—';if(n>=1e6)return (n/1e6).toFixed(1)+'M';if(n>=1e3)return (n/1e3).toFixed(1)+'K';return String(Math.round(n))};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ago=t=>{const n=Date.now()-new Date(t||0).getTime();if(!Number.isFinite(n)||n<0)return '—';if(n<60000)return Math.max(1,Math.floor(n/1000))+'s';if(n<3600000)return Math.floor(n/60000)+'m';if(n<86400000)return Math.floor(n/3600000)+'h';return Math.floor(n/86400000)+'d'};
async function get(url,timeout=9000){const c=new AbortController(),timer=setTimeout(()=>c.abort(),timeout);try{const r=await fetch(url,{signal:c.signal,cache:'default'});if(!r.ok)throw Error('HTTP '+r.status);return await r.json()}finally{clearTimeout(timer)}}
function normalizePool(p,tokenMap={}){const a=p.attributes||{},rel=p.relationships||{},id=rel.base_token?.data?.id||'',mint=id.includes('_')?id.split('_').slice(1).join('_'):'',token=tokenMap[id]||tokenMap['solana_'+mint]||{},ta=token.attributes||{};return {mint,pool:a.address||p.id?.split('_').slice(1).join('_')||'',dex:a.dex_id||a.dex||p.relationships?.dex?.data?.id||'',name:ta.name||a.name?.split(' / ')[0]||'Unknown token',symbol:ta.symbol||'',price:Number(a.base_token_price_usd)||0,priceNative:0,quoteSymbol:'',liquidity:Number(a.reserve_in_usd)||0,volume:Number(a.volume_usd?.h24)||0,change:Number(a.price_change_percentage?.h24),created:a.pool_created_at||a.created_at||null,source:'GeckoTerminal',image:ta.image_url||ta.image||null,marketCap:0,fdv:0,txns:a.transactions?.h24||null,socials:[],raw:p}}
function normalizeDex(p){return {mint:p.baseToken?.address,pool:p.pairAddress,name:p.baseToken?.name||p.baseToken?.symbol||'Unknown',symbol:p.baseToken?.symbol||'',price:Number(p.priceUsd)||0,priceNative:Number(p.priceNative)||0,quoteSymbol:p.quoteToken?.symbol||'',liquidity:Number(p.liquidity?.usd)||0,volume:Number(p.volume?.h24)||0,change:Number(p.priceChange?.h24),created:p.pairCreatedAt?new Date(p.pairCreatedAt).toISOString():null,image:p.info?.imageUrl||null,marketCap:Number(p.marketCap)||0,fdv:Number(p.fdv)||0,txns:p.txns?.h24||null,dex:p.dexId,source:'DexScreener',url:p.url,socials:[...(p.info?.socials||[]),...(p.info?.websites||[])].filter(x=>x?.url).slice(0,4)}}
function readCache(){try{const c=JSON.parse(localStorage.getItem(CACHE_KEY)||'null');if(c?.coins?.length){coins=c.coins;renderAll();status('Cached market data · refreshing live');}}catch{}}
function writeCache(){try{localStorage.setItem(CACHE_KEY,JSON.stringify({at:Date.now(),coins:coins.slice(0,60)}))}catch{}}
function status(s){const el=$('.feed-tools span');if(el)el.textContent='Solana · '+s;const market=$('#marketStatus');if(market)market.textContent=s}
function merge(list){const map=new Map();for(const c of [...list,...coins]){if(!c.mint)continue;const old=map.get(c.mint);if(!old||((c.price>0?1:0)+(c.liquidity>0?1:0)+(c.image?1:0))>((old.price>0?1:0)+(old.liquidity>0?1:0)+(old.image?1:0)))map.set(c.mint,{...old,...c});else map.set(c.mint,{...c,...old,price:c.price||old.price,liquidity:c.liquidity||old.liquidity,volume:c.volume||old.volume,change:Number.isFinite(c.change)?c.change:old.change,image:c.image||old.image,marketCap:c.marketCap||old.marketCap,fdv:c.fdv||old.fdv,pool:c.pool||old.pool,url:c.url||old.url,priceNative:c.priceNative||old.priceNative,quoteSymbol:c.quoteSymbol||old.quoteSymbol,socials:c.socials?.length?c.socials:old.socials,txns:c.txns||old.txns,dex:c.dex||old.dex})}coins=[...map.values()].sort((a,b)=>(new Date(b.created||0)-new Date(a.created||0))).slice(0,60);writeCache();renderAll()}
async function loadDexFallback(){
 const profiles=await get(API+'/token-profiles/latest/v1',10000);
 if(!Array.isArray(profiles))throw Error('DEX Screener profiles returned an unexpected response');
 const solana=profiles.filter(p=>p?.chainId==='solana'&&p.tokenAddress).slice(0,60);
 if(!solana.length)throw Error('No Solana token profiles returned');
 const chunks=[];for(let i=0;i<solana.length;i+=30)chunks.push(solana.slice(i,i+30));
 const results=await Promise.allSettled(chunks.map(group=>get(API+'/tokens/v1/solana/'+group.map(p=>p.tokenAddress).join(','),12000)));
 const profileByMint=new Map(solana.map(p=>[p.tokenAddress,p]));
 const fresh=[];
 for(const result of results)if(result.status==='fulfilled'&&Array.isArray(result.value)){
  for(const pair of result.value){if(pair?.chainId!=='solana'||!pair.baseToken?.address)continue;const coin=normalizeDex(pair),profile=profileByMint.get(coin.mint);if(profile?.icon)coin.image=profile.icon;if(coin.mint)fresh.push(coin)}
 }
 if(fresh.length)merge(fresh);
 return fresh.length;
}
async function loadPools(force=false){if(document.visibilityState==='hidden'||poolsBusy||(!force&&Date.now()-lastPoolsAt<POLL_POOLS))return;poolsBusy=true;let primaryError=null;try{const [n,t]=await Promise.allSettled([get(GT+'/networks/solana/new_pools?page=1&include=base_token'),get(GT+'/networks/solana/trending_pools?page=1&include=base_token')]);const all=[];for(const r of [n,t])if(r.status==='fulfilled'&&Array.isArray(r.value.data)){const tokenMap=Object.fromEntries((r.value.included||[]).map(x=>[x.id,x]));all.push(...r.value.data.map(p=>normalizePool(p,tokenMap)));}const seen=new Set();poolCache=all.filter(x=>x.mint&&!seen.has(x.mint)&&seen.add(x.mint));if(poolCache.length){merge(poolCache);status('Live Solana pools · '+new Date().toLocaleTimeString())}else{primaryError=Error('GeckoTerminal returned no usable Solana pools')}}catch(e){primaryError=e}try{if(!poolCache.length){status('Primary pool feed unavailable · trying DEX Screener');const count=await loadDexFallback();if(count)status('Live Solana tokens · DEX Screener fallback');else throw Error('No verified Solana pools were returned')}else if(primaryError)status('Primary pool feed reconnecting · cached market data shown')}catch(fallbackError){status('Live pool sources unavailable · retrying');const list=$('#coinRows');if(list&&!coins.length)list.innerHTML='<div class="empty-note">Live Solana pool sources are temporarily unavailable. POKOBOT will retry automatically.</div>'}finally{lastPoolsAt=Date.now();poolsBusy=false}}
async function loadMarket(force=false){if(document.visibilityState==='hidden'||marketBusy||(!force&&Date.now()-lastMarketAt<POLL_MARKET))return;const addresses=[...new Set([...coins,...poolCache].map(c=>c.mint).filter(Boolean))].slice(0,60);if(!addresses.length){await loadPools(true);return}marketBusy=true;try{const chunks=[];for(let i=0;i<addresses.length;i+=30)chunks.push(addresses.slice(i,i+30));const results=await Promise.allSettled(chunks.map(a=>get(API+'/tokens/v1/solana/'+a.join(','))));const fresh=[];for(const r of results)if(r.status==='fulfilled'&&Array.isArray(r.value))fresh.push(...r.value.map(normalizeDex));if(fresh.length)merge(fresh);lastMarketAt=Date.now();status('Live market refresh · '+new Date().toLocaleTimeString())}catch(e){status('Market refresh delayed · cached data shown')}finally{marketBusy=false}}
function tokenImageMarkup(c,detail=false){const fallback=esc((c.symbol||c.name||'?').slice(0,2).toUpperCase()),src=c.image||('https://dd.dexscreener.com/ds-data/tokens/solana/'+encodeURIComponent(c.mint)+'.png');return '<img data-token-image="1" data-mint="'+esc(c.mint||'')+'" data-fallback-text="'+fallback+'" src="'+esc(src)+'" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"'+(detail?' style="width:100%;height:100%;object-fit:cover;border-radius:10px"':'')+'>'}
document.addEventListener('error',function(e){const img=e.target;if(!(img instanceof HTMLImageElement)||!img.hasAttribute('data-token-image'))return;if(!img.dataset.fallback){img.dataset.fallback='1';img.src='https://dd.dexscreener.com/ds-data/tokens/solana/'+encodeURIComponent(img.dataset.mint)+'.png';return}const holder=img.parentElement;if(holder){holder.textContent=img.dataset.fallbackText||'?';holder.setAttribute('aria-label','Token image unavailable')}} ,true);
function coinHtml(c,i){const change=Number(c.change),positive=Number.isFinite(change)&&change>=0,buys=Number(c.txns?.buys)||0,sells=Number(c.txns?.sells)||0,total=buys+sells,buyShare=total?Math.round(buys/total*100):0,age=ago(c.created),image=tokenImageMarkup(c),socials=(c.socials||[]).map(x=>{const t=String(x.type||'').toLowerCase();return t.includes('twitter')||t==='x'?'X':t.includes('telegram')?'TG':t.includes('discord')?'DC':t.includes('website')||t==='web'?'WEB':'LINK'}).filter((x,j,a)=>a.indexOf(x)===j).slice(0,3),cap=c.marketCap||c.fdv,capLabel=c.marketCap?'MC':'FDV',native=c.priceNative>0?'<span class="coin-native">◎ '+esc(c.priceNative.toPrecision(4))+' '+esc(c.quoteSymbol||'')+'</span>':'<span class="coin-native">'+fmt(c.price)+'</span>',tx=total?count(total):'—';return '<button type="button" class="coin-row" data-coin-mint="'+esc(c.mint)+'" data-coin-index="'+i+'"><span class="coin-main"><span class="coin-image">'+image+'</span><span class="coin-meta"><b class="coin-name">'+esc(c.name)+'</b><span class="coin-sub">'+esc(c.symbol||c.mint?.slice(0,5)||'SOL')+' <span class="coin-age">· '+esc(age)+'</span> '+socials.map(x=>'<em>'+x+'</em>').join(' ')+'</span><span class="coin-extra">'+(buys||sells?'<span class="coin-buy">↗ '+count(buys)+'</span><span class="coin-sell">↘ '+count(sells)+'</span>':'')+(c.liquidity>0?'<span>LP '+fmt(c.liquidity)+'</span>':'')+(Number.isFinite(change)?'<span class="'+(positive?'positive':'negative')+'">'+pct(change)+'</span>':'')+'</span></span></span><span class="coin-side"><span class="coin-capline"><span>V '+fmt(c.volume)+'</span><b>'+capLabel+' '+fmt(cap)+'</b></span>'+native+(total?'<span class="coin-flow"><i style="width:'+buyShare+'%"></i><i style="width:'+(100-buyShare)+'%"></i></span>':'')+'<span class="coin-tx">TX '+tx+'</span></span></button>'}
function renderList(el,arr){if(!el)return;el.innerHTML=arr.length?arr.map(c=>coinHtml(c,coins.indexOf(c))).join(''):'<div class="empty-note">Waiting for verified Solana pools…</div>'}
function renderAll(){const sorted=[...coins];renderList($('#coinRows'),sorted);renderList($('#trendingRows'),[...sorted].sort((a,b)=>(b.volume||0)-(a.volume||0)));renderList($('#standingsRows'),[...sorted].sort((a,b)=>(b.change||0)-(a.change||0)).slice(0,10))}
function showScreen(id){activeScreen=id;if(id!=='detail')closeShrineStream();$$('.screen').forEach(s=>s.classList.toggle('active',s.id===id+'Screen'));$$('.bottom-nav button').forEach(b=>b.classList.toggle('active',b.dataset.screen===id))}
function renderCoinStats(c){
 const host=$('#detailStatsData');if(!host)return;
 const tx=c?.txns||{},buys=Number(tx.buys),sells=Number(tx.sells),total=(Number.isFinite(buys)?buys:0)+(Number.isFinite(sells)?sells:0);
 if(!total){host.innerHTML='<p class="muted">Buy/sell transaction counts are not available from the current pool response. No estimated split is shown.</p>';return}
 const buyPct=buys/total*100,sellPct=sells/total*100;
 host.innerHTML='<div class="buy-sell"><div class="buy-sell-head"><span class="positive">'+count(buys)+' Buys · '+buyPct.toFixed(1)+'%</span><span class="negative">'+count(sells)+' Sells · '+sellPct.toFixed(1)+'%</span></div><div class="bar"><i style="width:'+buyPct.toFixed(2)+'%"></i><i style="width:'+sellPct.toFixed(2)+'%"></i></div><p class="muted">'+count(total)+' transactions in the last 24 hours · source: pool market data</p></div>';
}
function showCoin(mint){const c=coins.find(x=>x.mint===mint);if(!c)return;selected=c;renderCoinStats(c);$('#detailAvatar').innerHTML=tokenImageMarkup(c,true);$('#detailTitle').textContent=c.name;$('#detailSymbol').textContent=(c.symbol||c.mint.slice(0,6))+' · Solana';$('.detail-cap').innerHTML='<small>MARKET CAP</small>'+fmt(c.marketCap||c.fdv);const info=$('.desktop-side .muted');if(info)info.textContent='Pool: '+(c.pool||'Not supplied')+' · Data: '+c.source+' · Updated '+new Date().toLocaleTimeString();$$('[data-detail-tab]').forEach(b=>b.classList.toggle('active',b.dataset.detailTab==='Overview'));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!=='Overview');showScreen('detail');renderFeeInfo(c);loadChart(c,chartRange);loadHolderProfile(c,'quick');renderWatchtower();loadTokenIntelligence(c);if(walletAddress)refreshWalletBalances().then(()=>renderTradePanel()).catch(()=>{})}


const WATCH_KEY='pokobot.watchtower.v1';
const WATCH_POLL_MS=3600000;
const WATCH_SYNC_POLL_MS=300000;
const WATCH_MAX=5;
let watchItems=(()=>{try{return JSON.parse(localStorage.getItem(WATCH_KEY)||'[]').slice(0,5)}catch{return []}})();
let watchBusy=false,watchIntelCache=new Map();
function saveWatchItems(){try{localStorage.setItem(WATCH_KEY,JSON.stringify(watchItems.slice(0,WATCH_MAX)))}catch{}}
function providerStateLabel(p){return p?.status==='available'?'LIVE':p?.status==='not_configured'?'KEY NEEDED':p?.status==='error'?'ERROR':'—'}
async function loadTokenIntelligence(c,force=false,includeActivity=false,cursor=''){
 if(!c?.mint)return null;
 const cached=watchIntelCache.get(c.mint);
 if(cached&&!force&&!includeActivity&&Date.now()-cached.at<90000){renderTokenIntel(c,cached.body);return cached.body}
 const host=$('#coinIntelSources');if(host&&selected?.mint===c.mint)host.innerHTML='<div class="empty-note">'+(includeActivity?'Scanning up to 100 verified metadata-wallet transactions…':'Checking RugCheck, Helius, Birdeye and Solscan…')+'</div>';
 try{
  const params=new URLSearchParams({mint:c.mint});if(force||includeActivity)params.set('refresh','1');if(includeActivity)params.set('activity','1');if(cursor)params.set('cursor',cursor);
  const response=await fetch(INTEL_API_BASE+'/api/token-intelligence?'+params.toString(),{signal:AbortSignal.timeout(includeActivity?30000:18000)});
  const body=await response.json().catch(()=>({}));
  if(!response.ok||body.ok!==true)throw Error(body.error||'Token intelligence unavailable');
  if(cursor&&c.intel?.helius&&body.helius){body.helius.creatorActivity=[...(c.intel.helius.creatorActivity||[]),...(body.helius.creatorActivity||[])];}
  watchIntelCache.set(c.mint,{at:Date.now(),body});c.intel=body;
  if(selected?.mint===c.mint)renderTokenIntel(c,body);
  return body;
 }catch(error){
  if(selected?.mint===c.mint&&host)host.innerHTML='<div class="empty-note">Independent intelligence unavailable: '+esc(error.message||'Provider error')+'. Existing market data remains separate.</div>';
  return null;
 }
}
function renderTokenIntel(c,body){
 const host=$('#coinIntelSources');if(!host||selected?.mint!==c.mint)return;
 const p=body.providers||{},rug=body.rugcheck,bird=body.birdeye,helius=body.helius,solscan=body.solscan;
 const card=(name,key,value,detail)=>'<div class="intel-card"><strong>'+esc(name)+'</strong><div class="intel-value">'+esc(value)+'</div><span class="intel-state '+(p[key]?.status==='not_configured'?'off':p[key]?.status==='error'?'error':'')+'">'+esc(providerStateLabel(p[key]))+'</span><small>'+esc(detail||p[key]?.error||'Provider response')+'</small></div>';
 const risk=Array.isArray(rug?.risks)?rug.risks.slice(0,5).map(x=>'<div class="intel-risk-row"><b>'+esc(x.level||'INFO')+' · '+esc(x.name||'Risk signal')+'</b><br>'+esc(x.description||x.value||'No further detail')+'</div>').join(''):'';
 const score=rug?.scoreNormalised==null?'Not returned':String(rug.scoreNormalised)+'/100';
 const lock=rug?.lpLockedPct==null?'Not reported':Number(rug.lpLockedPct).toFixed(1)+'%';
 const liquidity=bird?.liquidity==null?'Not returned':fmt(bird.liquidity);
 const volume=bird?.volume24h==null?'Not returned':fmt(bird.volume24h);
 const holderValue=bird?.holder??solscan?.holders?.total??solscan?.meta?.holder,holder=holderValue==null?'Not returned':count(holderValue);
 const creator=helius?.creators?.find(x=>x.verified)?.address||'Not identified',reportedCreator=rug?.creator||solscan?.meta?.creator||'Not reported',creatorActivity=Array.isArray(helius?.creatorActivity)?helius.creatorActivity:[],activityStatus=helius?.activityStatus||'not_requested';
 const holderRows=solscan?.holders?.items?.slice(0,5)||[];
 const activityValue=activityStatus==='available'?creatorActivity.length+' transactions':activityStatus==='not_requested'?'Not scanned':activityStatus==='no_verified_creator'?'No verified creator':activityStatus==='not_configured'?'Key needed':activityStatus==='empty'?'No transactions returned':activityStatus==='error'?'Scan failed':'Checking…';
 const activityButton=creator!=='Not identified'&&p.helius?.status==='available'&&activityStatus==='not_requested'?'<button type="button" class="primary-action" id="heliusActivityScan">Scan 100 recent transactions · 10 Helius credits</button>':activityStatus==='available'&&helius?.activityCursor?'<button type="button" class="primary-action" id="heliusActivityNext" data-cursor="'+esc(helius.activityCursor)+'">Load next 100 transactions · 10 Helius credits</button>':'';
 host.innerHTML='<div class="intel-grid">'+card('RugCheck risk score','rugcheck',score,'Lower score indicates fewer detected risks. Cached free-tier reports may lag.')+card('Liquidity locked','rugcheck',lock,'RugCheck-reported locked liquidity; not proof that liquidity cannot be withdrawn.')+card('Market liquidity','birdeye',liquidity,'Independent Birdeye token overview.')+card('24h volume','birdeye',volume,'Independent Birdeye token overview.')+card('Holder count','solscan',holder,'Provider holder count; may differ by indexing and token-account methodology.')+card('Verified metadata creator','helius',creator==='Not identified'?creator:shortAddress(creator),'Verified token metadata creator only; not proof of the launch developer.')+card('Reported creator','solscan',reportedCreator==='Not reported'?reportedCreator:shortAddress(reportedCreator),'Explorer or RugCheck attribution; not independently verified as the launch developer.')+card('Metadata-wallet activity','helius',activityValue,'Optional Helius history scan. Up to 100 transactions; Helius documents 10 credits per 100 full transactions, with a 10-credit minimum.')+'</div>'+(activityButton?'<div class="intel-links">'+activityButton+'</div>':'')+(risk?'<div class="intel-risks">'+risk+'</div>':'')+(creatorActivity.length?'<div class="intel-risks"><b class="ai-status">Verified metadata-wallet transaction sample</b>'+creatorActivity.slice(0,5).map(x=>'<div class="intel-risk-row">'+esc(x.type||"Transaction")+(x.source?" · "+esc(x.source):"")+' · <a href="https://solscan.io/tx/'+encodeURIComponent(x.signature)+'" target="_blank" rel="noopener noreferrer">View evidence</a></div>').join('')+'</div>':'')+(holderRows.length?'<div class="intel-risks"><b class="ai-status">Solscan top-holder sample</b>'+holderRows.map(x=>'<div class="intel-risk-row">#'+esc(x.rank??'—')+' '+esc(shortAddress(x.owner||''))+' · '+esc(x.percentage==null?'—':Number(x.percentage).toFixed(2)+'%')+'</div>').join('')+'</div>':'')+'<div class="intel-links"><a href="https://rugcheck.xyz/tokens/'+encodeURIComponent(c.mint)+'" target="_blank" rel="noopener noreferrer">RugCheck report</a><a href="https://solscan.io/token/'+encodeURIComponent(c.mint)+'" target="_blank" rel="noopener noreferrer">Solscan explorer</a></div><p class="ai-status">Fetched '+esc(new Date(body.fetchedAt||Date.now()).toLocaleTimeString())+(body.cached?' · cached':'')+'. Missing provider credentials are shown explicitly, not replaced with estimates.</p>';
}
function watchAlert(title,detail,severity='warning',mint){
 const alert={id:Date.now()+':'+Math.random().toString(36).slice(2,7),mint,title,detail,severity,at:new Date().toISOString()};
 const item=watchItems.find(x=>x.mint===mint);if(item){item.alerts=[alert,...(item.alerts||[])].slice(0,12);saveWatchItems()}
 renderWatchtower();if(selected?.mint===mint)renderWatchtowerMini();
 return alert;
}

const WATCH_DEVICE_KEY='pokobot.watchtower.device-key.v1';
let watchtowerCloudReady=false,watchtowerSyncBusy=false;
function watchtowerDeviceId(){
 try{let id=localStorage.getItem(WATCH_DEVICE_KEY);if(!id){const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);id=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');localStorage.setItem(WATCH_DEVICE_KEY,id)}return id}catch{return null}
}
async function syncWatchtowerServer(action,item){
 if(watchtowerSyncBusy)return false;const watchId=watchtowerDeviceId();if(!watchId)return false;watchtowerSyncBusy=true;
 try{
  if(action==='scan'||(action&&item)){const payload=action==='scan'?{action:'scan'}:{action,mint:item.mint,name:item.name||'',symbol:item.symbol||''};const mutation=await fetch(INTEL_API_BASE+'/api/watchtower',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+watchId},body:JSON.stringify(payload),signal:AbortSignal.timeout(90000)});const changed=await mutation.json().catch(()=>({}));if(!mutation.ok||!changed.ok)throw Error(changed.error||'Persistent Watchtower update unavailable')}
  let response=await fetch(INTEL_API_BASE+'/api/watchtower',{headers:{'Authorization':'Bearer '+watchId},signal:AbortSignal.timeout(12000)}),body=await response.json().catch(()=>({}));
  if(!response.ok||!body.ok)throw Error(body.error||'Persistent Watchtower is not configured');
  if(!action&&!(body.items||[]).length&&watchItems.length){for(const localItem of watchItems.slice(0,5)){await fetch(INTEL_API_BASE+'/api/watchtower',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+watchId},body:JSON.stringify({action:'add',mint:localItem.mint,name:localItem.name||'',symbol:localItem.symbol||''}),signal:AbortSignal.timeout(10000)}).catch(()=>null)}response=await fetch(INTEL_API_BASE+'/api/watchtower',{headers:{'Authorization':'Bearer '+watchId},signal:AbortSignal.timeout(12000)});body=await response.json().catch(()=>({}));if(!response.ok||!body.ok)throw Error(body.error||'Persistent Watchtower sync failed')}
  const localByMint=new Map(watchItems.map(x=>[x.mint,x]));
  watchItems=(body.items||[]).map(row=>{const local=localByMint.get(row.mint)||{};return {...local,mint:row.mint,name:row.name||local.name||'',symbol:row.symbol||local.symbol||'',addedAt:row.added_at?new Date(row.added_at).toISOString():local.addedAt||new Date().toISOString(),lastChecked:row.last_checked_at?new Date(row.last_checked_at).toISOString():local.lastChecked||null,last:{risk:row.last_risk??local.last?.risk??null,liquidity:row.last_liquidity??local.last?.liquidity??null,price:row.last_price??local.last?.price??null,volume:row.last_volume24??local.last?.volume??null},alerts:[]}}).slice(0,5);
  for(const alert of body.alerts||[]){const row=watchItems.find(x=>x.mint===alert.mint);if(row)row.alerts.push({id:String(alert.id),title:alert.title,detail:alert.detail,severity:alert.severity,at:new Date(alert.created_at).toISOString(),aiSummary:alert.ai_summary||null})}
  watchtowerCloudReady=true;saveWatchItems();renderWatchtower();return true;
 }catch{watchtowerCloudReady=false;return false}finally{watchtowerSyncBusy=false}
}
function renderWatchtowerMini(){
 const host=$('#watchtowerMini');if(!host||!selected)return;
 const item=watchItems.find(x=>x.mint===selected.mint);
 host.innerHTML=item?'<div class="watch-alert"><strong>◉ AI Watchtower active</strong>'+esc(item.alerts?.[0]?.title||'Monitoring for meaningful changes')+'<small>Last check: '+esc(item.lastChecked?new Date(item.lastChecked).toLocaleTimeString():'Waiting for first scan')+' · <a href="#" data-open-watchtower="1">View Watchtower</a></small></div>':'<div class="watch-empty">Not monitored · <a href="#" data-open-watchtower="1">Add to AI Watchtower</a></div>';
}
function renderWatchtower(){
 const host=$('#watchtowerFeed'),button=$('#watchToggle'),status=$('#watchtowerTokenStatus');
 const active=selected&&watchItems.some(x=>x.mint===selected.mint);
 if(button){button.textContent=active?'Remove from Watchtower':'Add to Watchtower';button.disabled=!selected}
 if(status){const latest=watchItems.map(x=>x.lastChecked).filter(Boolean).sort().slice(-1)[0];status.textContent=(watchtowerCloudReady?'Cloud Watchtower scans hourly, even while this page is closed. Alerts are stored in Cloudflare D1.':'Local-only Watchtower checks hourly while POKOBOT is open; background monitoring is unavailable until the D1 Worker binding is enabled.')+(latest?' Last scan: '+new Date(latest).toLocaleTimeString():'')}const scan=$('#watchCheckNow');if(scan)scan.disabled=!watchItems.length||watchBusy;
 if(host){
  const alerts=watchItems.flatMap(x=>(x.alerts||[]).map(a=>({...a,symbol:x.symbol||x.mint.slice(0,6)}))).sort((a,b)=>new Date(b.at)-new Date(a.at)).slice(0,30);
  const tokens=watchItems.map(x=>'<div class="watch-item"><div><strong>'+esc(x.symbol||x.name||shortAddress(x.mint))+'</strong><small>'+esc(shortAddress(x.mint))+' · '+(x.lastChecked?'Checked '+esc(ago(x.lastChecked)):'Awaiting first scan')+'</small></div><button type="button" class="primary-action" data-watch-open="'+esc(x.mint)+'">Open</button></div>').join('');
  host.innerHTML=(watchItems.length?'<h3 class="audit-title">Your watchlist ('+watchItems.length+')</h3>'+tokens:'<div class="watch-empty">Your watchlist is empty. Open a token and add it to begin monitoring.</div>')+(alerts.length?'<h3 class="audit-title">Recent alerts</h3>'+alerts.map(a=>'<div class="watch-alert '+(a.severity==='critical'?'critical':'')+'"><strong>'+esc(a.symbol)+' · '+esc(a.title)+'</strong>'+esc(a.detail)+(a.aiSummary?'<p><b>AI interpretation:</b> '+esc(a.aiSummary)+'</p>':'')+'<small>'+esc(new Date(a.at).toLocaleString())+'</small></div>').join(''):'<div class="watch-empty">No monitored changes detected yet.</div>');
 }
 renderWatchtowerMini();
}
function toggleWatchToken(){
 if(!selected)return;const existing=watchItems.findIndex(x=>x.mint===selected.mint);let action,item;
 if(existing>=0){item=watchItems.splice(existing,1)[0];action='remove'}
 else{if(watchItems.length>=5){const status=$('#watchtowerTokenStatus');if(status)status.textContent='Watchtower is capped at 5 tokens to control provider API usage. Remove one before adding another.';return}item={mint:selected.mint,name:selected.name,symbol:selected.symbol,addedAt:new Date().toISOString(),lastChecked:null,last:null,alerts:[]};watchItems.unshift(item);action='add'}
 saveWatchItems();renderWatchtower();syncWatchtowerServer(action,item).then(ok=>{if(existing<0&&!ok)pollWatchtower(false)});
}
async function analyseWatchAlert(c,snapshot,alert){
 try{
  const riskFlags=[alert.title+': '+alert.detail,...(snapshot.rugcheck?.risks||[]).slice(0,5).map(x=>x.name+': '+(x.description||x.value||''))];
  const response=await fetch(INTEL_API_BASE+'/api/coin-brief',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mint:c.mint,watchAlertId:alert.id,name:c.name,symbol:c.symbol,description:c.description||'',launchpad:c.dex||c.source||'Solana',narrative:'UNCLASSIFIED',narrativeEvidence:'No independently verified narrative evidence supplied.',market:{price:snapshot.birdeye?.price??c.price??null,fdv:snapshot.birdeye?.fdv??c.fdv??null,liquidity:snapshot.birdeye?.liquidity??null,volume24:snapshot.birdeye?.volume24h??null,supply:null},riskFlags,dataSources:['RugCheck','Birdeye','POKOBOT Watchtower'].filter(Boolean)}),signal:AbortSignal.timeout(25000)});
  const body=await response.json().catch(()=>({}));if(!response.ok||!body.ok)return null;
  return body.ai?.summary||null;
 }catch{return null}
}
async function pollWatchtower(force=false){
 if(watchtowerCloudReady||watchBusy||!watchItems.length||document.visibilityState!=='visible')return;
 if(!force&&watchItems.every(x=>x.lastChecked&&Date.now()-new Date(x.lastChecked).getTime()<WATCH_POLL_MS))return;
 const dueItems=force?watchItems.slice():watchItems.filter(x=>!x.lastChecked||Date.now()-new Date(x.lastChecked).getTime()>=WATCH_POLL_MS);if(!dueItems.length)return;
 watchBusy=true;
 try{
  for(const item of dueItems){
   const response=await fetch(INTEL_API_BASE+'/api/token-intelligence?mode=watch&mint='+encodeURIComponent(item.mint)+(force?'&refresh=1':''),{signal:AbortSignal.timeout(12000)});
   const body=await response.json().catch(()=>({}));if(!response.ok||!body.ok)continue;
   const current={risk:Number.isFinite(Number(body.rugcheck?.scoreNormalised))?Number(body.rugcheck.scoreNormalised):null,liquidity:Number.isFinite(Number(body.birdeye?.liquidity))?Number(body.birdeye.liquidity):null,volume:Number.isFinite(Number(body.birdeye?.volume24h))?Number(body.birdeye.volume24h):null,price:Number.isFinite(Number(body.birdeye?.price))?Number(body.birdeye.price):null};
   const previous=item.last||{},alerts=[];
   if(current.risk!=null&&previous.risk!=null&&current.risk-previous.risk>=15)alerts.push({title:'RugCheck risk score increased',detail:'Normalized risk score increased from '+previous.risk+' to '+current.risk+'. Review the updated risk report.',severity:current.risk>=40?'critical':'warning'});
   if(current.liquidity!=null&&previous.liquidity>0&&current.liquidity<=previous.liquidity*.75)alerts.push({title:'Liquidity dropped materially',detail:'Birdeye liquidity fell from '+fmt(previous.liquidity)+' to '+fmt(current.liquidity)+' ('+((current.liquidity/previous.liquidity-1)*100).toFixed(1)+'%).',severity:'critical'});
   if(current.price!=null&&previous.price>0&&current.price<=previous.price*.8)alerts.push({title:'Price drawdown detected',detail:'Birdeye price is down '+((current.price/previous.price-1)*100).toFixed(1)+'% since the previous Watchtower check.',severity:'warning'});
   if(current.volume!=null&&previous.volume>0&&current.volume>=previous.volume*3)alerts.push({title:'Unusual 24h volume expansion',detail:'Birdeye 24h volume rose to '+fmt(current.volume)+' from '+fmt(previous.volume)+'. This is a change signal, not proof of organic demand.',severity:'warning'});
   item.last=current;item.lastChecked=new Date().toISOString();saveWatchItems();
   for(const signal of alerts){
    const a=watchAlert(signal.title,signal.detail,signal.severity,item.mint);
    if(signal.severity==='critical'&&(!item.lastAiAt||Date.now()-new Date(item.lastAiAt).getTime()>1800000)){
     const coin=coins.find(x=>x.mint===item.mint)||{mint:item.mint,name:item.name,symbol:item.symbol};
     const summary=await analyseWatchAlert(coin,body,a);if(summary){item.lastAiAt=new Date().toISOString();a.aiSummary=summary;saveWatchItems()}
    }
   }
  }
 }catch(error){console.warn('POKOBOT Watchtower check failed',error)}
 finally{watchBusy=false;renderWatchtower()}
}

function feeRow(label,value){return '<div class="fee-row"><span>'+esc(label)+'</span><b>'+esc(value)+'</b></div>'}
function renderFeeInfo(c){
 const host=$('#coinFeeDetails'),card=$('.audit-card')[0]?.querySelector('b');
 if(!host||!c)return;
 const venue=String(c.dex||'').toLowerCase().replace(/[^a-z]/g,''),isBonding=venue.includes('pumpfun')&&!venue.includes('pumpswap'),isSwap=venue.includes('pumpswap');
 if(isBonding){
  if(card)card.textContent='1.25% published';
  host.innerHTML='<h3 class="audit-title">Pump.fun bonding-curve fees</h3>'+feeRow('Creator fee','0.30%')+feeRow('Protocol fee','0.95%')+feeRow('Liquidity-provider fee','0.00%')+feeRow('Published total','1.25%')+feeRow('Block0 fee','Up to +1.00% published rate')+'<p class="fee-source">Venue identified from pool metadata ('+esc(c.dex)+'). The Block0 fee applies only to eligible same-block trades and its on-chain rate can change. These are published schedule rates, not a guarantee of the exact fee on a future routed trade. The transaction quote and program determine the actual charge.</p><p class="fee-source"><a href="https://solana.pump.fun/docs/fees" target="_blank" rel="noopener noreferrer">Official Pump.fun fee schedule</a> · last published 7 Dec 2026.</p>';
 }else if(isSwap){
  if(card)card.textContent='Pool-specific';
  host.innerHTML='<h3 class="audit-title">PumpSwap fees</h3><div class="fee-row"><span>Pool venue</span><b>PumpSwap</b></div><div class="fee-row"><span>Canonical pool status</span><b>Not verified</b></div><div class="fee-row"><span>Exact fee tier</span><b>Unavailable</b></div><p class="fee-source">PumpSwap fees vary by canonical-pool status, quote asset and market-cap tier. This feed does not currently provide a verified canonical-pool flag, so POKOBOT will not guess the rate. The Jupiter trade quote will show any fee information returned for your actual route.</p><p class="fee-source"><a href="https://solana.pump.fun/docs/fees" target="_blank" rel="noopener noreferrer">Official Pump.fun fee schedule</a>.</p>';
 }else{
  if(card)card.textContent='Quote required';
  host.innerHTML='<h3 class="audit-title">Trading fees</h3><div class="fee-row"><span>Detected venue</span><b>'+esc(c.dex||'Not identified')+'</b></div><div class="fee-row"><span>Pool fee schedule</span><b>Not verified</b></div><div class="fee-row"><span>Network fee</span><b>Shown before signing</b></div><p class="fee-source">No venue-specific fee schedule is available from the current pool metadata. POKOBOT will show the fee breakdown returned by Jupiter for your exact trade route before you approve it. No generic fee percentage is assumed.</p>';
 }
}
function renderAiBrief(body){
 const host=$('#coinAiBrief'),ai=body?.ai;if(!host||!ai)return;
 const list=(title,items)=>Array.isArray(items)&&items.length?'<section class="ai-section"><h4>'+esc(title)+'</h4><ul>'+items.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></section>':'';
 host.innerHTML='<div class="ai-brief"><div class="ai-summary"><div class="row"><span class="ai-risk '+(ai.riskLevel==='HIGH'?'high':'')+'">RISK: '+esc(ai.riskLevel||'UNKNOWN')+'</span><span class="ai-status">Confidence: '+esc(ai.confidence||'LOW')+'</span></div><p>'+esc(ai.summary||'No summary returned.')+'</p></div><section class="ai-section"><h4>Market read</h4><p>'+esc(ai.marketRead||'No market read returned.')+'</p></section>'+list('Strengths',ai.strengths)+list('Risks',ai.risks)+list('Missing evidence',ai.missing)+list('Next checks',ai.nextChecks)+'<section class="ai-section"><h4>Historical comparison</h4><p>'+esc(ai.historicalComparison||'Insufficient archived evidence.')+'</p></section><p class="ai-status">Model: '+esc(body.model||'Cloudflare Workers AI')+' · Scanned: '+esc(new Date(body.scannedAt||Date.now()).toLocaleString())+(body.cached?' · Cached':'')+'</p><button type="button" class="primary-action" id="runCoinAI">Refresh AI analysis</button></div>';
}
async function loadCoinAI(c,force=false){
 if(!c?.mint)return;
 const host=$('#coinAiBrief');if(!host)return;
 const cached=aiBriefCache.get(c.mint);
 if(cached&&!force){renderAiBrief(cached);return}
 const request=++aiRequest;
 host.innerHTML='<div class="empty-note">POKOBOT AI is checking the supplied market evidence and historical research…</div>';
 const intel=c.intel||{},bird=intel.birdeye||{},rug=intel.rugcheck||{},payload={mint:c.mint,name:c.name,symbol:c.symbol,description:intel.helius?.description||c.description||'',launchpad:c.dex||c.source||'Unknown venue',narrative:c.narrative||'UNCLASSIFIED',narrativeEvidence:c.narrativeEvidence||'No verified narrative evidence supplied by the market feed.',market:{price:bird.price??c.price??null,fdv:bird.fdv??c.fdv??c.marketCap??null,liquidity:bird.liquidity??c.liquidity??null,volume1h:null,volume24:bird.volume24h??c.volume??null,priceChange1h:null,buys1h:null,sells1h:null,supply:c.supply??null},riskFlags:[...(Array.isArray(c.riskFlags)?c.riskFlags:[]),...(rug.risks||[]).slice(0,8).map(x=>'RugCheck '+x.level+': '+x.name+' — '+(x.description||x.value||'')),...(rug.scoreNormalised==null?[]:['RugCheck normalized risk score: '+rug.scoreNormalised+'/100'])],dataSources:[c.source||'Market feed',c.dex||'Pool venue metadata',...(intel.providers?Object.entries(intel.providers).filter(([,v])=>v.status==='available').map(([k])=>k):[])]};
 try{
  const response=await fetch(INTEL_API_BASE+'/api/coin-brief',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(30000)});
  const body=await response.json().catch(()=>({}));
  if(!response.ok||body.ok!==true)throw Error(body.error||'AI analysis service unavailable');
  if(request!==aiRequest||selected?.mint!==c.mint)return;
  aiBriefCache.set(c.mint,body);if(aiBriefCache.size>80)aiBriefCache.delete(aiBriefCache.keys().next().value);
  renderAiBrief(body);
 }catch(error){if(request===aiRequest&&selected?.mint===c.mint)host.innerHTML='<div class="empty-note">'+esc(error.message||'AI analysis unavailable')+'</div><button type="button" class="primary-action" id="runCoinAI">Retry AI analysis</button>'}
}

const SOL_MINT='So11111111111111111111111111111111111111112';
const TOKEN_PROGRAM='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
function shortAddress(value){return value?value.slice(0,4)+'…'+value.slice(-4):''}
function solProvider(){return window.phantom?.solana||(window.solana?.isPhantom?window.solana:null)}
async function solRpc(method,params=[]){
 let lastError=null;
 for(const endpoint of ['https://solana-rpc.publicnode.com','https://api.mainnet-beta.solana.com']){
  try{const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(12000)});const body=await response.json();if(!response.ok||body.error)throw Error(body.error?.message||'Solana RPC request failed');return body.result}catch(error){lastError=error}
 }
 throw lastError||Error('Solana RPC unavailable');
}
async function standardSolanaWallets(){
 const module=await import('https://esm.sh/@wallet-standard/app@1.1.1?bundle');
 return module.getWallets().get().filter(wallet=>wallet.chains?.some(chain=>chain.startsWith('solana:'))&&wallet.features?.['standard:connect']&&wallet.features?.['solana:signTransaction']);
}
async function connectWallet(){
 const button=$('#walletConnect'),panel=$('#coinTradePanel');
 try{
  walletProvider=null;walletStandardWallet=null;walletStandardAccount=null;
  const standard=await standardSolanaWallets().catch(()=>[]);
  if(standard.length){
   walletStandardWallet=standard.find(w=>/phantom|solflare|backpack|ledger/i.test(w.name))||standard[0];
   const connected=await walletStandardWallet.features['standard:connect'].connect();
   const accounts=connected?.accounts||walletStandardWallet.accounts||[];
   walletStandardAccount=accounts.find(a=>a.chains?.some(chain=>chain==='solana:mainnet'||chain.startsWith('solana:')))||accounts[0];
   if(!walletStandardAccount?.address)throw Error('Wallet Standard wallet did not provide a Solana account.');
   walletAddress=String(walletStandardAccount.address);walletDisplayName=walletStandardWallet.name||'Solana wallet';
   walletStandardWallet.features['standard:events']?.on?.('change',event=>{const next=(event.accounts||walletStandardWallet.accounts||[]).find(a=>a.chains?.some(chain=>chain==='solana:mainnet'||chain.startsWith('solana:')));walletStandardAccount=next||null;walletAddress=next?.address||null;lastSwapOrder=null;refreshWalletBalances().then(()=>renderTradePanel()).catch(()=>renderTradePanel('Wallet account changed.'))});
  }else{
   walletProvider=solProvider();
   if(!walletProvider)throw Error('No Wallet Standard wallet was found. Install a compatible Solana wallet or open POKOBOT inside your wallet browser.');
   const result=await walletProvider.connect();
   walletAddress=String(result?.publicKey||walletProvider.publicKey||'');walletDisplayName=walletProvider.isPhantom?'Phantom':'Injected Solana wallet';
   walletProvider.on?.('accountChanged',async key=>{walletAddress=key?String(key):null;lastSwapOrder=null;await refreshWalletBalances().catch(()=>{});renderTradePanel()});
  }
  if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(walletAddress))throw Error('Wallet did not return a valid Solana address.');
  if(button)button.textContent=shortAddress(walletAddress);
  await refreshWalletBalances();renderTradePanel();
 }catch(error){
  if(panel)panel.innerHTML='<div class="trade-connect-note">'+esc(error.message||'Wallet connection failed')+'</div><button type="button" class="primary-action" id="tradeConnect">Try wallet connection again</button>';
 }
}
async function refreshWalletBalances(){
 if(!walletAddress)return;
 const [sol,supply,accounts]=await Promise.all([
  solRpc('getBalance',[walletAddress,{commitment:'confirmed'}]),
  selected?.mint?solRpc('getTokenSupply',[selected.mint,{commitment:'confirmed'}]):Promise.resolve(null),
  selected?.mint?solRpc('getTokenAccountsByOwner',[walletAddress,{mint:selected.mint},{encoding:'jsonParsed',commitment:'confirmed'}]):Promise.resolve(null)
 ]);
 walletSolBalance=Number(sol?.value||0)/1e9;
 const tokenValue=(accounts?.value||[]).reduce((sum,x)=>sum+Number(x.account?.data?.parsed?.info?.tokenAmount?.uiAmountString??x.account?.data?.parsed?.info?.tokenAmount?.uiAmount??0),0);
 walletTokenBalance=selected?.mint?tokenValue:null;
 const verifiedDecimals=supply?.value?.decimals??selected.tokenDecimals;selected.tokenDecimals=Number.isInteger(Number(verifiedDecimals))&&Number(verifiedDecimals)>=0&&Number(verifiedDecimals)<=18?Number(verifiedDecimals):null;
}
function renderTradePanel(message=''){
 const host=$('#coinTradePanel');if(!host)return;
 if(!walletAddress){
  host.innerHTML='<div class="trade-connect-note">Connect your Solana wallet to view balances and prepare a swap. POKOBOT never receives your seed phrase or private key; your wallet approves every transaction.</div><button type="button" class="primary-action" id="tradeConnect">Connect wallet</button>';
  return;
 }
 host.innerHTML='<div class="trade-connect-note">Connected: <strong>'+esc(walletDisplayName||'Solana wallet')+' · '+esc(shortAddress(walletAddress))+'</strong><br>SOL balance: <strong>'+(walletSolBalance==null?'Loading…':walletSolBalance.toFixed(4)+' SOL')+'</strong><br>'+esc(selected?.symbol||'Token')+' balance: <strong>'+(walletTokenBalance==null?'Loading…':walletTokenBalance.toLocaleString(undefined,{maximumFractionDigits:6}))+'</strong></div><div class="trade-grid"><label class="trade-field">Side<select id="tradeSide"><option value="BUY">Buy</option><option value="SELL">Sell</option></select></label><label class="trade-field">Amount<input id="tradeAmount" type="number" min="0" step="any" placeholder="0.1"></label></div><div class="trade-note" id="tradeQuote">Choose Buy or Sell and enter an amount to request a live Jupiter quote.</div><button type="button" class="primary-action" id="quoteTrade">Get live quote</button><div id="tradeExecuteHost"></div><p class="ai-status">'+esc(message)+'</p>';
}
function decimalToBaseUnits(value,decimals){
 const text=String(value??'').trim();if(!/^(?:\d+)(?:\.\d*)?$/.test(text))throw Error('Enter a valid positive amount.');
 const [whole,fraction='']=text.split('.');if(fraction.length>decimals)throw Error('This token supports at most '+decimals+' decimal places.');
 const base=BigInt(whole||'0')*(10n**BigInt(decimals))+BigInt((fraction+'0'.repeat(decimals)).slice(0,decimals)||'0');
 if(base<=0n)throw Error('Amount must be greater than zero.');
 return base.toString();
}
function amountFromBaseUnits(value,decimals){try{return (Number(BigInt(value))/10**decimals).toLocaleString(undefined,{maximumFractionDigits:Math.min(8,decimals)})}catch{return '—'}}
async function requestSwapQuote(){
 if(!walletAddress||!selected?.mint)throw Error('Connect a wallet and select a token first.');
 const side=$('#tradeSide')?.value||'BUY',amount=$('#tradeAmount')?.value;
 if(!amount||!Number.isFinite(Number(amount))||Number(amount)<=0)throw Error('Enter a valid amount greater than zero.');
 if(side==='BUY'&&walletSolBalance==null)throw Error('SOL balance is not verified yet. Refresh the wallet balance before requesting a quote.');
 if(side==='SELL'&&walletTokenBalance==null)throw Error('Token balance is not verified yet. Refresh the wallet balance before requesting a quote.');
 if(side==='BUY'&&Number(amount)>Math.max(0,walletSolBalance-0.01))throw Error('Insufficient SOL balance. Leave at least 0.01 SOL for network costs.');
 if(side==='SELL'&&Number(amount)>walletTokenBalance)throw Error('Sell amount exceeds the connected wallet token balance.');
 const tokenSupply=await solRpc('getTokenSupply',[selected.mint,{commitment:'confirmed'}]);
 const reportedDecimals=tokenSupply?.value?.decimals??selected.tokenDecimals;
 if(reportedDecimals==null||!Number.isInteger(Number(reportedDecimals))||Number(reportedDecimals)<0||Number(reportedDecimals)>18)throw Error('Token decimals could not be verified from Solana RPC. No quote was requested.');
 const decimals=Number(reportedDecimals);selected.tokenDecimals=decimals;
 const inputMint=side==='BUY'?SOL_MINT:selected.mint,outputMint=side==='BUY'?selected.mint:SOL_MINT,inputDecimals=side==='BUY'?9:decimals;
 const baseAmount=decimalToBaseUnits(amount,inputDecimals);
 const params=new URLSearchParams({inputMint,outputMint,amount:baseAmount,taker:walletAddress,maxSupportedTransactionVersion:'0'});
 const response=await fetch(INTEL_API_BASE+'/api/swap/order?'+params.toString(),{signal:AbortSignal.timeout(20000)});
 const order=await response.json();if(!response.ok||!order.transaction||!order.requestId)throw Error(order.error||order.message||'Jupiter could not build a trade order.');
 lastSwapOrder={order,side,inputDecimals,outputDecimals:side==='BUY'?decimals:9,inputAmount:baseAmount,requestedAmount:amount,mint:selected.mint};
 const out=amountFromBaseUnits(order.outAmount,lastSwapOrder.outputDecimals);
 const fee=order.feeBps==null?'Not returned':(Number(order.feeBps)/100).toFixed(3)+'%';
 const platformFee=order.platformFee?.amount!=null?amountFromBaseUnits(order.platformFee.amount,order.feeMint===selected.mint?decimals:9)+' '+(order.feeMint===selected.mint?(selected.symbol||'token'):'SOL'):'Not itemised';
 const priceImpact=order.priceImpactPct==null?'Not returned':(Number(order.priceImpactPct)*100).toFixed(3)+'%';
 const quote=$('#tradeQuote');
 if(quote)quote.innerHTML='<strong>Live quote</strong><br>Estimated receive: <strong>'+esc(out)+' '+(side==='BUY'?esc(selected.symbol||'tokens'):'SOL')+'</strong><br>Route: '+esc(order.router||'Jupiter')+'<br>Jupiter fee rate: '+esc(fee)+'<br>Itemised platform fee: '+esc(platformFee)+'<br>Price impact: '+esc(priceImpact)+'<br>Network priority fee: '+esc(order.prioritizationFeeLamports==null?'Not returned':String(order.prioritizationFeeLamports)+' lamports')+'<br><small>Quote is indicative until execution. Review the wallet confirmation and final route before signing.</small>';
 const host=$('#tradeExecuteHost');if(host)host.innerHTML='<button type="button" class="primary-action" id="executeTrade">Review & sign '+side.toLowerCase()+'</button>';
}
async function executeSwap(){
 if(!lastSwapOrder||(!walletProvider&&!walletStandardWallet)||!walletAddress)throw Error('Request a fresh quote and connect your wallet first.');
 if(lastSwapOrder.mint!==selected?.mint)throw Error('Selected token changed. Request a fresh quote.');
 if(!window.confirm('Open your wallet to review and sign this '+lastSwapOrder.side.toLowerCase()+' swap?'))return;
 const button=$('#executeTrade');if(button){button.disabled=true;button.textContent='Waiting for wallet…'}
 const sdk=solanaSdkPromise||(solanaSdkPromise=import('https://esm.sh/@solana/web3.js@1.98.4?bundle'));
 const {VersionedTransaction}=await sdk;
 const raw=Uint8Array.from(atob(lastSwapOrder.order.transaction),ch=>ch.charCodeAt(0));
 const transaction=VersionedTransaction.deserialize(raw);
 let signedBytes;if(walletStandardWallet){const feature=walletStandardWallet.features['solana:signTransaction'];const outputs=await feature.signTransaction({account:walletStandardAccount,transaction:raw,chain:'solana:mainnet'});signedBytes=outputs?.[0]?.signedTransaction;if(!signedBytes)throw Error('Wallet Standard did not return a signed transaction.')}else{const signed=await walletProvider.signTransaction(transaction);signedBytes=signed.serialize()}
 let binary='';for(let i=0;i<signedBytes.length;i+=0x8000)binary+=String.fromCharCode(...signedBytes.subarray(i,i+0x8000));
 const signedTransaction=btoa(binary);
 const response=await fetch(INTEL_API_BASE+'/api/swap/execute',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({signedTransaction,requestId:lastSwapOrder.order.requestId,lastValidBlockHeight:lastSwapOrder.order.lastValidBlockHeight}),signal:AbortSignal.timeout(45000)});
 const result=await response.json();if(!response.ok||result.status!=='Success')throw Error(result.error||result.message||'Swap execution was not successful.');
 lastSwapOrder=null;
 await refreshWalletBalances().catch(()=>{});renderTradePanel('Swap confirmed · balances refreshed.');
 const host=$('#coinTradePanel');if(host){const note=document.createElement('div');note.className='trade-note';note.textContent='Swap confirmed by Jupiter. ';const link=document.createElement('a');link.href='https://solscan.io/tx/'+encodeURIComponent(result.signature);link.target='_blank';link.rel='noopener noreferrer';link.textContent='View transaction on Solscan';note.appendChild(link);host.appendChild(note)}
}
function closeShrineStream(){if(liveReconnectTimer){clearTimeout(liveReconnectTimer);liveReconnectTimer=null}if(chartSocket){const ws=chartSocket;chartSocket=null;try{ws.close(1000,'chart closed')}catch(_){}}}

function renderStoredChart(){
 const boxes=$$('.chart-placeholder');if(!chartCandles.length){boxes.forEach(box=>box.innerHTML='<div class="muted" style="padding:18px">Waiting for verified candle data…</div>');return}
 const total=chartCandles.length,end=Math.max(1,total-chartOffset),start=Math.max(0,end-chartVisible),candles=chartCandles.slice(start,end);
 if(!candles.length)return;
 const lo=Math.min(...candles.map(x=>x.low)),hi=Math.max(...candles.map(x=>x.high)),span=hi-lo||Math.max(Math.abs(hi)*.001,1e-12),maxVol=Math.max(1,...candles.map(x=>x.volume||0)),step=576/candles.length,cw=Math.max(2,Math.min(9,step*.58)),y=v=>12+(hi-v)/span*112;
 const grid=[0,1,2,3].map(i=>'<line x1="12" y1="'+(12+i*37)+'" x2="588" y2="'+(12+i*37)+'" stroke="#28513a" stroke-width="1"/>').join('');
 const sticks=candles.map((x,i)=>{const cx=12+(i+.5)*step,up=x.close>=x.open,color=up?'#69e99b':'#ff6676',top=Math.min(y(x.open),y(x.close)),body=Math.max(1,Math.abs(y(x.open)-y(x.close))),volH=(x.volume||0)/maxVol*28;return '<line x1="'+cx.toFixed(2)+'" y1="'+y(x.high).toFixed(2)+'" x2="'+cx.toFixed(2)+'" y2="'+y(x.low).toFixed(2)+'" stroke="'+color+'" stroke-width="1.2"/><rect x="'+(cx-cw/2).toFixed(2)+'" y="'+top.toFixed(2)+'" width="'+cw.toFixed(2)+'" height="'+body.toFixed(2)+'" fill="'+color+'"/><rect x="'+(cx-cw/2).toFixed(2)+'" y="'+(158-volH).toFixed(2)+'" width="'+cw.toFixed(2)+'" height="'+volH.toFixed(2)+'" fill="'+color+'" opacity=".38"/>'}).join('');
 const last=candles[candles.length-1],first=candles[0],move=first.open?((last.close-first.open)/first.open)*100:0;
 let cross='';if(chartCrosshair){const idx=Math.max(0,Math.min(candles.length-1,Math.floor((chartCrosshair.x-12)/step))),x=candles[idx],cx=12+(idx+.5)*step;cross='<line x1="'+cx+'" y1="8" x2="'+cx+'" y2="162" stroke="#d9f7e2" stroke-dasharray="3 3" opacity=".75"/><line x1="12" y1="'+chartCrosshair.y+'" x2="588" y2="'+chartCrosshair.y+'" stroke="#d9f7e2" stroke-dasharray="3 3" opacity=".45"/>'}
 const svg='<svg viewBox="0 0 600 170" preserveAspectRatio="none" role="img" aria-label="'+esc(selected?.name||'Token')+' '+esc(chartTimeframe)+' interactive candlestick chart">'+grid+sticks+cross+'</svg>';
 const readout='<div class="chart-readout"><b>'+fmt(last.close,8)+'</b><span class="'+(move>=0?'positive':'negative')+'">'+pct(move)+'</span><small>'+esc(chartTimeframe)+' · '+candles.length+' / '+total+' candles · '+(chartLiveMode?'LIVE':'HISTORY')+'</small></div>';
 boxes.forEach(box=>{box.innerHTML=svg+readout;const node=box.querySelector('svg');if(node)attachChartInteraction(node)});
}
function attachChartInteraction(svg){
 const pointers=new Map();let drag=null,pinchDistance=0,pinchVisible=chartVisible,pendingOffset=chartOffset;
 const point=e=>{const r=svg.getBoundingClientRect();return{x:(e.clientX-r.left)/r.width*600,y:(e.clientY-r.top)/r.height*170}};
 const crosshair=(p)=>{let overlay=svg.querySelector('[data-crosshair-overlay]');if(!overlay){overlay=document.createElementNS('http://www.w3.org/2000/svg','g');overlay.setAttribute('data-crosshair-overlay','1');const v=document.createElementNS('http://www.w3.org/2000/svg','line'),h=document.createElementNS('http://www.w3.org/2000/svg','line');v.setAttribute('data-v','1');h.setAttribute('data-h','1');[v,h].forEach(line=>{line.setAttribute('stroke','#e5fff0');line.setAttribute('stroke-dasharray','3 3');line.setAttribute('opacity','.6');overlay.appendChild(line)});svg.appendChild(overlay)}const v=overlay.querySelector('[data-v]'),h=overlay.querySelector('[data-h]');v.setAttribute('x1',p.x);v.setAttribute('x2',p.x);v.setAttribute('y1','8');v.setAttribute('y2','162');h.setAttribute('x1','12');h.setAttribute('x2','588');h.setAttribute('y1',p.y);h.setAttribute('y2',p.y)};
 svg.addEventListener('wheel',e=>{e.preventDefault();const factor=e.deltaY<0?.82:1.22;chartVisible=Math.max(12,Math.min(200,Math.round(chartVisible*factor)));chartOffset=Math.min(chartOffset,Math.max(0,chartCandles.length-chartVisible));renderStoredChart()},{passive:false});
 svg.addEventListener('pointerdown',e=>{svg.setPointerCapture?.(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});pendingOffset=chartOffset;if(pointers.size===1)drag={x:e.clientX,offset:chartOffset};if(pointers.size===2){const a=[...pointers.values()];pinchDistance=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);pinchVisible=chartVisible;drag=null}});
 svg.addEventListener('pointermove',e=>{const p=point(e);if(pointers.has(e.pointerId))pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pointers.size>=2){const a=[...pointers.values()],d=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);if(pinchDistance>0&&d>0){chartVisible=Math.max(12,Math.min(200,Math.round(pinchVisible*pinchDistance/d)));pendingOffset=Math.min(pendingOffset,Math.max(0,chartCandles.length-chartVisible))}return}if(drag&&pointers.has(e.pointerId)){const dx=e.clientX-drag.x;pendingOffset=Math.max(0,Math.min(Math.max(0,chartCandles.length-chartVisible),drag.offset+Math.round(dx/Math.max(1,svg.clientWidth)*chartVisible)));return}crosshair(p)});
 const release=e=>{pointers.delete(e.pointerId);if(pointers.size<2)pinchDistance=0;if(!pointers.size){if(drag||pendingOffset!==chartOffset){chartOffset=pendingOffset;renderStoredChart()}drag=null}else if(pointers.size===1){const remaining=[...pointers.values()][0];drag={x:remaining.x,offset:pendingOffset}}};
 svg.addEventListener('pointerup',release);svg.addEventListener('pointercancel',release);svg.addEventListener('pointerleave',()=>{if(!pointers.size)svg.querySelector('[data-crosshair-overlay]')?.remove()});
}
function renderLiveCandles(){
 if(!liveCandles.length)return;
 chartCandles=liveCandles.map(x=>({time:x[0],open:x[1],high:x[2],low:x[3],close:x[4],volume:x[5]}));
 chartTimeframe='1s';chartLiveMode=true;renderStoredChart();
}
function connectShrineStream(pool){
 closeShrineStream();livePool=pool;
 if(!SHRINE_STREAM_PROXY){$$('.chart-placeholder').forEach(box=>box.innerHTML='<div class="muted" style="padding:18px">1-second stream needs the POKOBOT Cloudflare relay URL. Historical chart remains available on other timeframes.</div>');return}
 let ws;try{ws=new WebSocket(SHRINE_STREAM_PROXY.replace(/\/$/,'')+'/socket.io/?EIO=4&transport=websocket')}catch(e){return}
 chartSocket=ws;let connected=false;
 ws.onmessage=event=>{
  const packet=String(event.data||'');
  if(packet.startsWith('0')){ws.send('40');return}
  if(packet==='2'){ws.send('3');return}
  if(packet.startsWith('40')){if(connected)return;connected=true;liveReconnectDelay=1000;ws.send('422["subscribe_ohlcv",'+JSON.stringify({pool})+']');ws.send('42["subscribe_migrations",'+JSON.stringify({protocols:['PUMPFUN']})+']');if(Date.now()-liveHistoryAt>55000){liveHistoryAt=Date.now();ws.send('421["ohlcv_history",'+JSON.stringify({pool,limit:180})+']')}return}
  if(packet.startsWith('42')){try{const payload=JSON.parse(packet.slice(2)),name=payload[0],data=payload[1];if(name==='ohlcv'&&Array.isArray(data)){for(const row of data)mergeLiveCandle(row);renderLiveCandles()}else if(name==='migration'&&data?.mint===selected?.mint&&data?.new_pool){selected.pool=data.new_pool;connectShrineStream(data.new_pool)}else if(name==='token_update'&&data?.pool===livePool&&Number.isFinite(Number(data.priceUSD))){const cap=$('.detail-cap');if(cap)cap.innerHTML='<small>MARKET CAP</small>'+fmt(data.mcapUSD)}}catch(e){console.warn('POKOBOT Shrine packet parse failed',e)}}
  if(packet.startsWith('42')){try{const payload=JSON.parse(packet.slice(2)),name=payload[0],data=payload[1];if(name==='subscription_error'){console.warn('Shrine subscription error',data);$$('.chart-placeholder').forEach(box=>{const n=document.createElement('small');n.className='chart-stale';n.textContent='Live stream: '+(data?.error||data?.message||'subscription unavailable');box.appendChild(n)})}}catch(e){console.warn('Shrine subscription error parse failed',e)}}
  if(packet.startsWith('43')){try{const match=packet.match(/^43\\d+(.*)$/),ack=match?JSON.parse(match[1]):null;if(ack?.ok&&Array.isArray(ack.data)){liveCandles=ack.data.filter(row=>Array.isArray(row)&&row.length>=6).slice(-240);renderLiveCandles()}else if(ack?.error){console.warn('Shrine stream ack',ack);$$('.chart-placeholder').forEach(box=>{const n=document.createElement('small');n.className='chart-stale';n.textContent='Stream: '+(ack.error||'subscription error');box.appendChild(n)})}}catch(e){console.warn('Shrine history response parse failed',e)}}
 };
 ws.onerror=()=>{};
 ws.onclose=()=>{if(chartSocket===ws)chartSocket=null;if(activeScreen==='detail'&&selected&&chartRange==='1s'&&livePool===selected.pool){liveReconnectTimer=setTimeout(()=>connectShrineStream(selected.pool),liveReconnectDelay);liveReconnectDelay=Math.min(30000,liveReconnectDelay*2)}};
}
function mergeLiveCandle(row){
 if(!Array.isArray(row)||row.length<6)return;const candle=row.map(Number);if(!candle.every(Number.isFinite))return;
 const last=liveCandles[liveCandles.length-1];if(last&&last[0]===candle[0])liveCandles[liveCandles.length-1]=candle;else if(!last||candle[0]>last[0])liveCandles.push(candle);
 if(liveCandles.length>240)liveCandles=liveCandles.slice(-240);
}
async function loadChart(c,range){
 const request=++chartRequest;
 if(range==='1s'){liveCandles=[];$$('.chart-placeholder').forEach(box=>box.innerHTML='<div class="muted" style="padding:18px">Connecting to one-second market stream…</div>');connectShrineStream(c?.pool);return}
 closeShrineStream();
 if(!c?.pool){$$('.chart-placeholder').forEach(box=>box.innerHTML='<div class="muted" style="padding:18px">No chart pool is available for this token yet.</div>');return}
 chartBusy=true;
 const boxes=$$('.chart-placeholder');
 boxes.forEach(box=>{if(!box.querySelector('svg'))box.innerHTML='<div class="muted" style="padding:18px">Loading '+esc(range)+' candles…</div>'});
 try{
  const config=range==='1d'?{tf:'day',agg:1}:range==='1h'?{tf:'hour',agg:1}:range==='30m'?{tf:'minute',agg:30}:range==='15m'?{tf:'minute',agg:15}:range==='5m'?{tf:'minute',agg:5}:{tf:'minute',agg:1};
  const url=GT+'/networks/solana/pools/'+encodeURIComponent(c.pool)+'/ohlcv/'+config.tf+'?aggregate='+config.agg+'&limit=100&currency=usd&token=base';
  const data=await get(url,12000);
  if(request!==chartRequest)return;
  const rows=data.data?.attributes?.ohlcv_list||[];
  const candles=rows.map(x=>({time:Number(x[0]),open:Number(x[1]),high:Number(x[2]),low:Number(x[3]),close:Number(x[4]),volume:Number(x[5])||0})).filter(x=>[x.time,x.open,x.high,x.low,x.close].every(Number.isFinite)).reverse();
  // Newly launched pools can legitimately have only one completed candle.
  if(candles.length<1)throw Error('No candle data returned');
  chartCandles=candles;chartTimeframe=range;chartLiveMode=false;chartVisible=Math.min(60,candles.length);chartOffset=0;chartCrosshair=null;renderStoredChart();
 }catch(e){
  if(request!==chartRequest)return;
  console.warn('POKOBOT chart unavailable',e);
  boxes.forEach(box=>{if(!box.querySelector('svg'))box.innerHTML='<div class="muted" style="padding:18px">Chart data unavailable for this pool. Retry on the next refresh.</div>';else{const note=document.createElement('small');note.className='chart-stale';note.textContent='Refresh delayed · showing last successful chart';box.appendChild(note)}});
 }finally{if(request===chartRequest)chartBusy=false}
}

function deepFind(root,keys){const seen=new Set(),walk=o=>{if(!o||typeof o!=='object'||seen.has(o))return null;seen.add(o);for(const k of keys)if(o[k]!==undefined&&o[k]!==null)return o[k];for(const v of Object.values(o)){const found=walk(v);if(found!==null)return found}return null};return walk(root)}
function holderValue(obj,...keys){const v=deepFind(obj,keys);return v===null?null:Number(v)}
function pctLabel(v){return v===null||v===undefined||!Number.isFinite(Number(v))?'—':Number(v).toFixed(2)+'%'}
function renderHolderProfile(profile){const countValue=Number(profile.holder_count),top10=Number(profile.top10_percent),cards=$('.audit-card');if(cards[1]?.querySelector('span'))cards[1].querySelector('span').textContent='Unique holders';if(cards[2]?.querySelector('span'))cards[2].querySelector('span').textContent='Top 10 supply';if(cards[1]?.querySelector('b'))cards[1].querySelector('b').textContent=count(countValue);if(cards[2]?.querySelector('b'))cards[2].querySelector('b').textContent=pctLabel(top10);const panel=$('[data-detail-panel="Holders"]'),holders=Array.isArray(profile.top_holders)?profile.top_holders:[];if(panel){panel.innerHTML='<h3 class="audit-title">On-chain holder distribution</h3><div class="holder-summary"><span>Unique holders <b>'+count(countValue)+'</b></span><span>Top 10 supply <b>'+pctLabel(top10)+'</b></span></div><p class="muted">Source: Solana public RPC · '+count(profile.scanned_accounts)+' non-zero token accounts checked. Wallet balances are aggregated across token accounts.</p><div class="holder-tags">'+holders.map((h,i)=>'<div class="holder-tag"><span>#'+(i+1)+' <a href="https://solscan.io/account/'+encodeURIComponent(h.owner)+'" target="_blank" rel="noopener noreferrer">'+esc(h.owner.slice(0,5)+'…'+h.owner.slice(-5))+'</a></span><b>'+pctLabel(h.percent_of_supply)+'</b><small>'+esc(h.amount)+' tokens</small></div>').join('')+'</div>'+(holders.length?'':'<p class="muted">No non-zero public holder accounts were returned.</p>')+'<p class="muted">Sniper, developer and bundler labels are not inferred from balances and remain unavailable without transaction-level evidence.</p>'}}
function renderQuickHolderProfile(profile){
 const panel=$('[data-detail-panel="Holders"]'),holders=Array.isArray(profile.sample_holders)?profile.sample_holders:[],cards=$('.audit-card');
 if(cards[1]?.querySelector('span'))cards[1].querySelector('span').textContent='Wallets in sample';if(cards[2]?.querySelector('span'))cards[2].querySelector('span').textContent='Top 10 sample';if(cards[1]?.querySelector('b'))cards[1].querySelector('b').textContent=count(profile.sample_wallet_count);if(cards[2]?.querySelector('b'))cards[2].querySelector('b').textContent=pctLabel(profile.sample_top10_percent);
 if(!panel)return;
 panel.innerHTML='<h3 class="audit-title">Holder snapshot <span class="muted">· quick sample</span></h3><div class="holder-summary"><span>Wallets in sample <b>'+count(profile.sample_wallet_count)+'</b></span><span>Sample top 10 <b>'+pctLabel(profile.sample_top10_percent)+'</b></span></div><p class="muted">Fast preview from the 20 largest token accounts. This is not a complete holder count or full top-holder ranking. Full wallet aggregation is loading in the background.</p><div class="holder-tags">'+holders.map((h,i)=>'<div class="holder-tag"><span>#'+(i+1)+' <a href="https://solscan.io/account/'+encodeURIComponent(h.owner)+'" target="_blank" rel="noopener noreferrer">'+esc(h.owner.slice(0,5)+'…'+h.owner.slice(-5))+'</a></span><b>'+pctLabel(h.percent_of_supply)+'</b><small>'+esc(h.amount)+' tokens · sample</small></div>').join('')+'</div>';
}
async function loadHolderProfile(c,mode='quick'){
 const request=++holderRequest;
 if(!c?.mint)return;
 const panel=$('[data-detail-panel="Holders"]');
 const base=HOLDER_PROFILE_API+'?token_address='+encodeURIComponent(c.mint);
 if(mode==='quick'){
  if(panel)panel.innerHTML='<div class="empty-note">Loading quick holder snapshot…</div>';
  try{
   const profile=await get(base+'&mode=quick',30000);
   if(request!==holderRequest||selected?.mint!==c.mint)return;
   if(profile?.success!==true||profile.complete!==false)throw Error(profile?.error||'Quick sample unavailable');
   renderQuickHolderProfile(profile);
  }catch(error){
   if(request===holderRequest&&selected?.mint===c.mint&&panel)panel.innerHTML='<div class="empty-note">Quick holder sample unavailable. Open Holders to retry the on-chain scan.</div>';
  }
  return;
 }
 try{
  const cached=JSON.parse(localStorage.getItem('pokobot.holders.full.v1:'+c.mint)||'null');
  if(cached?.complete===true&&Date.now()-new Date(cached.fetched_at).getTime()<300000){
   if(request===holderRequest&&selected?.mint===c.mint)renderHolderProfile(cached);
   return;
  }
 }catch{}
 if(panel)panel.innerHTML='<div class="empty-note">Checking complete on-chain holder distribution… This can take longer than the coin overview.</div>';
 try{
  const profile=await get(base,30000);
  if(request!==holderRequest||selected?.mint!==c.mint)return;
  if(profile?.success!==true||profile.complete!==true)throw Error(profile?.error||'Complete holder scan unavailable');
  c.holders=profile.holder_count;
  try{localStorage.setItem('pokobot.holders.full.v1:'+c.mint,JSON.stringify(profile))}catch{}
  renderHolderProfile(profile);
 }catch(error){
  if(request===holderRequest&&selected?.mint===c.mint&&panel)panel.innerHTML='<div class="empty-note">'+esc(error.message||'Complete holder scan unavailable')+'. No estimated or partial totals are shown.</div>';
 }
}
function setFeed(tab){$$('[data-feed-tab]').forEach(x=>x.classList.toggle('active',x===tab));$('#feedTitle').textContent=tab.dataset.feedTab==='New'?'New pairs':tab.dataset.feedTab;const mode=tab.dataset.feedTab,list=[...coins];if(mode==='Trending')list.sort((a,b)=>(b.volume||0)-(a.volume||0));else if(mode==='Movers')list.sort((a,b)=>(b.change||-999)-(a.change||-999));else if(mode==='Most holders')list.sort((a,b)=>(b.holders||0)-(a.holders||0));else if(mode==='Recently launched')list.sort((a,b)=>new Date(b.created||0)-new Date(a.created||0));renderList($('#coinRows'),list)}
$('#coinRows').innerHTML='<div class="empty-note">Connecting to live Solana pools…</div>';$('#trendingRows').innerHTML='<div class="empty-note">Loading market activity…</div>';$('#standingsRows').innerHTML='<div class="empty-note">Loading movers…</div>';
readCache();document.addEventListener('click',e=>{const target=e.target instanceof Element?e.target:e.target?.parentElement;if(!target)return;if(target.closest('#walletConnect')||target.closest('#tradeConnect')){connectWallet();return}if(target.closest('#watchCheckNow')){if(watchtowerCloudReady)syncWatchtowerServer('scan').then(()=>renderWatchtower());else pollWatchtower(true);return}const activityScan=target.closest('#heliusActivityScan,#heliusActivityNext');if(activityScan){activityScan.disabled=true;activityScan.textContent='Scanning Helius history…';loadTokenIntelligence(selected,true,true,activityScan.dataset.cursor||'');return}if(target.closest('#watchToggle')){toggleWatchToken();return}if(target.closest('[data-open-watchtower]')){e.preventDefault();const tab=$('[data-detail-tab="Watchtower"]');tab?.click();return}const watchOpen=target.closest('[data-watch-open]');if(watchOpen){const coin=coins.find(x=>x.mint===watchOpen.dataset.watchOpen);if(coin)showCoin(coin.mint);return}if(target.closest('#runCoinAI')){if(selected)loadCoinAI(selected,true);return}if(target.closest('#quoteTrade')){const q=$('#quoteTrade');if(q){q.disabled=true;q.textContent='Getting live quote…'}requestSwapQuote().catch(error=>{const host=$('#tradeQuote');if(host)host.textContent=error.message||'Quote unavailable'}).finally(()=>{const b=$('#quoteTrade');if(b){b.disabled=false;b.textContent='Get live quote'}});return}if(target.closest('#executeTrade')){executeSwap().catch(error=>{lastSwapOrder=null;const host=$('#tradeQuote');if(host)host.textContent=(error.message||'Swap failed')+' Request a fresh quote before trying again.';const execute=$('#tradeExecuteHost');if(execute)execute.innerHTML='';});return}const chartAction=target.closest('[data-chart-action]');if(chartAction){const action=chartAction.dataset.chartAction;chartVisible=action==='zoom-in'?Math.max(12,Math.floor(chartVisible*.75)):action==='zoom-out'?Math.min(200,Math.ceil(chartVisible*1.35)):60;chartOffset=0;renderStoredChart();return}const c=target.closest('[data-coin-mint]');if(c){e.preventDefault();const mint=c.dataset.coinMint;const byMint=coins.find(x=>String(x.mint)===String(mint));const index=Number(c.dataset.coinIndex);const coin=byMint||(Number.isInteger(index)?coins[index]:null);if(coin){try{showCoin(coin.mint)}catch(error){console.error('POKOBOT coin page failed to open',error);showScreen('detail');const title=$('#detailTitle');if(title)title.textContent=coin.name||coin.symbol||'Token';const symbol=$('#detailSymbol');if(symbol)symbol.textContent=(coin.symbol||'')+' · Solana';}}return}const s=target.closest('[data-screen]');if(s){e.preventDefault();showScreen(s.dataset.screen);return}const t=target.closest('[data-detail-tab]');if(t){e.preventDefault();$$('[data-detail-tab]').forEach(b=>b.classList.toggle('active',b===t));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!==t.dataset.detailTab);if(t.dataset.detailTab==='Holders'&&selected)loadHolderProfile(selected,'full');if(t.dataset.detailTab==='AI'&&selected){loadTokenIntelligence(selected).then(()=>loadCoinAI(selected,true))}if(t.dataset.detailTab==='Watchtower'){renderWatchtower();if(selected&&!watchItems.some(x=>x.mint===selected.mint))renderWatchtowerMini()}if(t.dataset.detailTab==='Trade'){renderTradePanel();if(walletAddress)refreshWalletBalances().then(()=>renderTradePanel()).catch(error=>renderTradePanel(error.message))}}} ,true);$$('[data-feed-tab]').forEach(b=>b.addEventListener('click',()=>setFeed(b)));$$('[data-range]').forEach(b=>b.addEventListener('click',()=>{$$('[data-range]').forEach(x=>x.classList.toggle('active',x===b));chartRange=b.dataset.range||b.textContent.trim().toLowerCase();if(selected)loadChart(selected,chartRange)}));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!=='Overview');
loadPools(true).then(()=>loadMarket(true));renderWatchtower();setInterval(()=>loadPools(),POLL_POOLS);setInterval(()=>loadMarket(),POLL_MARKET);setInterval(()=>{if(watchtowerCloudReady)syncWatchtowerServer();else pollWatchtower()},WATCH_SYNC_POLL_MS);syncWatchtowerServer().then(()=>{if(!watchtowerCloudReady)pollWatchtower()});chartTimer=setInterval(()=>{if(activeScreen==='detail'&&selected&&document.visibilityState==='visible'&&!chartBusy&&chartRange!=='1s')loadChart(selected,chartRange)},60000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){loadPools(true);loadMarket(true);if(watchtowerCloudReady)syncWatchtowerServer();else pollWatchtower();if(activeScreen==='detail'&&selected&&!chartBusy)loadChart(selected,chartRange)}});
})();