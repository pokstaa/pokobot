(()=>{'use strict';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const API='https://api.dexscreener.com',GT='https://api.geckoterminal.com/api/v2';
const CACHE_KEY='pokobot.livefeed.v2',POLL_MARKET=20000,POLL_POOLS=60000;
const renderedSignatures=new WeakMap();
let cacheWriteTimer=null;
let coins=[],activeFeed='New',activeScreen='coins',selected=null,lastMarketAt=0,lastPoolsAt=0,marketBusy=false,poolsBusy=false,chartBusy=false,chartRequest=0,chartRange='1h',chartTimer=null,chartSocket=null,liveCandles=[],livePool=null,liveReconnectTimer=null,liveReconnectDelay=1000,liveHistoryAt=0,poolCache=[],newPoolCache=[],trendingPoolCache=[],holderRequest=0;
const INTEL_API_BASE=(window.POKOBOT_API_BASE||'https://pokobot-intel.calebpoko12.workers.dev').replace(/\/$/,'');
const HOLDER_PROFILE_API=INTEL_API_BASE+'/api/holder-profile';
let calloutRequest=0;const calloutCache=new Map();let perpsRequest=0,perpsTimer=null,perpsCache=null;
const SHRINE_STREAM_PROXY=window.POKOBOT_SHRINE_STREAM_URL||'wss://pokobot-intel.calebpoko12.workers.dev/api/shrine-stream';
const fmt=(n,d=2)=>{n=Number(n);if(!Number.isFinite(n))return '—';if(n>=1e9)return '$'+(n/1e9).toFixed(2)+'B';if(n>=1e6)return '$'+(n/1e6).toFixed(2)+'M';if(n>=1e3)return '$'+(n/1e3).toFixed(1)+'K';if(n>=1)return '$'+n.toFixed(d);if(n>0)return '$'+n.toPrecision(3);return '—'};
const pct=n=>Number.isFinite(Number(n))?(Number(n)>=0?'+':'')+Number(n).toFixed(1)+'%':'—';
const count=n=>{n=Number(n);if(!Number.isFinite(n))return '—';if(n>=1e6)return (n/1e6).toFixed(1)+'M';if(n>=1e3)return (n/1e3).toFixed(1)+'K';return String(Math.round(n))};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ago=t=>{const n=Date.now()-new Date(t||0).getTime();if(!Number.isFinite(n)||n<0)return '—';if(n<60000)return Math.max(1,Math.floor(n/1000))+'s';if(n<3600000)return Math.floor(n/60000)+'m';if(n<86400000)return Math.floor(n/3600000)+'h';return Math.floor(n/86400000)+'d'};
async function get(url,timeout=9000){const c=new AbortController(),timer=setTimeout(()=>c.abort(),timeout);try{const r=await fetch(url,{signal:c.signal,cache:'default'});if(!r.ok)throw Error('HTTP '+r.status);return await r.json()}finally{clearTimeout(timer)}}
function normalizePool(p,tokenMap={}){const a=p.attributes||{},rel=p.relationships||{},id=rel.base_token?.data?.id||'',mint=id.includes('_')?id.split('_').slice(1).join('_'):'',token=tokenMap[id]||tokenMap['solana_'+mint]||{},ta=token.attributes||{};return {mint,pool:a.address||p.id?.split('_').slice(1).join('_')||'',name:ta.name||a.name?.split(' / ')[0]||'Unknown token',symbol:ta.symbol||'',price:Number(a.base_token_price_usd)||0,priceNative:0,quoteSymbol:'',liquidity:Number(a.reserve_in_usd)||0,volume:Number(a.volume_usd?.h24)||0,change:Number(a.price_change_percentage?.h24),created:a.pool_created_at||a.created_at||null,source:'GeckoTerminal',image:ta.image_url||ta.image||null,marketCap:0,fdv:0,txns:a.transactions?.h24||null,socials:[],raw:p}}
function normalizeDex(p){return {mint:p.baseToken?.address,pool:p.pairAddress,name:p.baseToken?.name||p.baseToken?.symbol||'Unknown',symbol:p.baseToken?.symbol||'',price:Number(p.priceUsd)||0,priceNative:Number(p.priceNative)||0,quoteSymbol:p.quoteToken?.symbol||'',liquidity:Number(p.liquidity?.usd)||0,volume:Number(p.volume?.h24)||0,change:Number(p.priceChange?.h24),created:p.pairCreatedAt?new Date(p.pairCreatedAt).toISOString():null,image:p.info?.imageUrl||null,marketCap:Number(p.marketCap)||0,fdv:Number(p.fdv)||0,txns:p.txns?.h24||null,dex:p.dexId,source:'DexScreener',url:p.url,socials:[...(p.info?.socials||[]),...(p.info?.websites||[])].filter(x=>x?.url).slice(0,4)}}
function readCache(){try{const c=JSON.parse(localStorage.getItem(CACHE_KEY)||'null');if(c?.coins?.length){coins=c.coins;newPoolCache=Array.isArray(c.newPools)?c.newPools:[];trendingPoolCache=Array.isArray(c.trendingPools)?c.trendingPools:[];poolCache=[...newPoolCache,...trendingPoolCache];renderAll();status('Cached market data · refreshing live');}}catch{}}
function persistCache(){try{localStorage.setItem(CACHE_KEY,JSON.stringify({at:Date.now(),coins:coins.slice(0,60),newPools:newPoolCache.slice(0,60),trendingPools:trendingPoolCache.slice(0,60)}))}catch{}}
function writeCache(){if(cacheWriteTimer)return;cacheWriteTimer=setTimeout(()=>{cacheWriteTimer=null;persistCache()},350)}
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
 if(fresh.length){newPoolCache=fresh.slice().sort((a,b)=>new Date(b.created||0)-new Date(a.created||0));merge(fresh)}
 return fresh.length;
}
function poolsFromResult(result){if(result.status!=='fulfilled'||!Array.isArray(result.value?.data))return [];const tokenMap=Object.fromEntries((result.value.included||[]).map(x=>[x.id,x]));return result.value.data.map(p=>normalizePool(p,tokenMap)).filter(x=>x.mint&&x.pool)}
async function loadPools(force=false){if(document.visibilityState==='hidden'||poolsBusy||(!force&&Date.now()-lastPoolsAt<POLL_POOLS))return;poolsBusy=true;try{const [newResult,trendingResult]=await Promise.allSettled([get(GT+'/networks/solana/new_pools?page=1&include=base_token'),get(GT+'/networks/solana/trending_pools?page=1&include=base_token')]);const freshNew=poolsFromResult(newResult),freshTrending=poolsFromResult(trendingResult);if(freshNew.length)newPoolCache=freshNew;if(freshTrending.length)trendingPoolCache=freshTrending;poolCache=[...newPoolCache,...trendingPoolCache].filter((x,i,a)=>a.findIndex(y=>y.mint===x.mint)===i);if(poolCache.length)merge(poolCache);if(!newPoolCache.length){status('New-pair index unavailable · checking latest verified Solana pairs');const fallbackCount=await loadDexFallback();if(!fallbackCount&&!newPoolCache.length)throw Error('No verified new Solana pairs returned');}if(newPoolCache.length){status('New pairs · '+newPoolCache.length+' pools · '+new Date().toLocaleTimeString());renderAll()}else{status('New-pair feed unavailable · retrying');renderAll()}}catch(error){status('New-pair source delayed · retrying');renderAll()}finally{lastPoolsAt=Date.now();poolsBusy=false}}
async function loadMarket(force=false){if(document.visibilityState==='hidden'||marketBusy||(!force&&Date.now()-lastMarketAt<POLL_MARKET))return;const addresses=[...new Set([...coins,...poolCache].map(c=>c.mint).filter(Boolean))].slice(0,60);if(!addresses.length){await loadPools(true);return}marketBusy=true;try{const chunks=[];for(let i=0;i<addresses.length;i+=30)chunks.push(addresses.slice(i,i+30));const results=await Promise.allSettled(chunks.map(a=>get(API+'/tokens/v1/solana/'+a.join(','))));const fresh=[];for(const r of results)if(r.status==='fulfilled'&&Array.isArray(r.value))fresh.push(...r.value.map(normalizeDex));if(fresh.length)merge(fresh);lastMarketAt=Date.now();status('Live market refresh · '+new Date().toLocaleTimeString())}catch(e){status('Market refresh delayed · cached data shown')}finally{marketBusy=false}}
function tokenImageMarkup(c,detail=false){const fallback=esc((c.symbol||c.name||'?').slice(0,2).toUpperCase()),src=c.image||('https://dd.dexscreener.com/ds-data/tokens/solana/'+encodeURIComponent(c.mint)+'.png');return '<img data-token-image="1" data-mint="'+esc(c.mint||'')+'" data-fallback-text="'+fallback+'" src="'+esc(src)+'" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"'+(detail?' style="width:100%;height:100%;object-fit:cover;border-radius:10px"':'')+'>'}
document.addEventListener('error',function(e){const img=e.target;if(!(img instanceof HTMLImageElement)||!img.hasAttribute('data-token-image'))return;if(!img.dataset.fallback){img.dataset.fallback='1';img.src='https://dd.dexscreener.com/ds-data/tokens/solana/'+encodeURIComponent(img.dataset.mint)+'.png';return}const holder=img.parentElement;if(holder){holder.textContent=img.dataset.fallbackText||'?';holder.setAttribute('aria-label','Token image unavailable')}} ,true);
function coinHtml(c,i){const change=Number(c.change),positive=Number.isFinite(change)&&change>=0,buys=Number(c.txns?.buys)||0,sells=Number(c.txns?.sells)||0,total=buys+sells,buyShare=total?Math.round(buys/total*100):0,age=ago(c.created),image=tokenImageMarkup(c),socials=(c.socials||[]).map(x=>{const t=String(x.type||'').toLowerCase();return t.includes('twitter')||t==='x'?'X':t.includes('telegram')?'TG':t.includes('discord')?'DC':t.includes('website')||t==='web'?'WEB':'LINK'}).filter((x,j,a)=>a.indexOf(x)===j).slice(0,3),cap=c.marketCap||c.fdv,capLabel=c.marketCap?'MC':'FDV',native=c.priceNative>0?'<span class="coin-native">◎ '+esc(c.priceNative.toPrecision(4))+' '+esc(c.quoteSymbol||'')+'</span>':'<span class="coin-native">'+fmt(c.price)+'</span>',tx=total?count(total):'—';return '<button type="button" class="coin-row" data-coin-mint="'+esc(c.mint)+'" data-coin-index="'+i+'"><span class="coin-main"><span class="coin-image">'+image+'</span><span class="coin-meta"><b class="coin-name">'+esc(c.name)+'</b><span class="coin-sub">'+esc(c.symbol||c.mint?.slice(0,5)||'SOL')+' <span class="coin-age">· '+esc(age)+'</span> '+socials.map(x=>'<em>'+x+'</em>').join(' ')+'</span><span class="coin-extra">'+(buys||sells?'<span class="coin-buy">↗ '+count(buys)+'</span><span class="coin-sell">↘ '+count(sells)+'</span>':'')+(c.liquidity>0?'<span>LP '+fmt(c.liquidity)+'</span>':'')+(Number.isFinite(change)?'<span class="'+(positive?'positive':'negative')+'">'+pct(change)+'</span>':'')+'</span></span></span><span class="coin-side"><span class="coin-capline"><span>V '+fmt(c.volume)+'</span><b>'+capLabel+' '+fmt(cap)+'</b></span>'+native+(total?'<span class="coin-flow"><i style="width:'+buyShare+'%"></i><i style="width:'+(100-buyShare)+'%"></i></span>':'')+'<span class="coin-tx">TX '+tx+'</span></span></button>'}
function renderList(el,arr){if(!el)return;const signature=JSON.stringify(arr.map(c=>[c.mint,c.name,c.symbol,c.price,c.priceNative,c.quoteSymbol,c.liquidity,c.volume,c.change,c.marketCap,c.fdv,c.image,c.created,c.holders,c.txns?.buys,c.txns?.sells,coins.indexOf(c)]));if(renderedSignatures.get(el)===signature)return;const markup=arr.length?arr.map(c=>coinHtml(c,coins.indexOf(c))).join(''):'<div class="empty-note">Waiting for verified Solana pools…</div>';el.innerHTML=markup;renderedSignatures.set(el,signature)}
function feedRows(mode=activeFeed){const source=mode==='New'?newPoolCache:mode==='Trending'?trendingPoolCache:coins;const rows=source.map(x=>coins.find(c=>c.mint===x.mint)||x);if(mode==='Trending')rows.sort((a,b)=>(b.volume||0)-(a.volume||0));else if(mode==='Movers')rows.sort((a,b)=>(b.change??-Infinity)-(a.change??-Infinity));else if(mode==='Most holders')rows.sort((a,b)=>(b.holders||0)-(a.holders||0));else rows.sort((a,b)=>new Date(b.created||0)-new Date(a.created||0));return rows}
function renderFeed(mode=activeFeed){renderList($('#coinRows'),feedRows(mode))}
function renderAll(){renderFeed();renderList($('#trendingRows'),feedRows('Trending'));renderList($('#standingsRows'),feedRows('Movers').slice(0,10))}
function showScreen(id){activeScreen=id;if(id!=='detail')closeShrineStream();$$('.screen').forEach(s=>s.classList.toggle('active',s.id===id+'Screen'));$$('.bottom-nav button').forEach(b=>b.classList.toggle('active',b.dataset.screen===id));$$('.launch-rail [data-screen]').forEach(b=>b.classList.toggle('active',b.dataset.screen===id));$$('.market-switch button').forEach(b=>b.classList.toggle('active',id==='perps'?b.dataset.screen==='perps':b.dataset.screen==='coins'));if(id==='callouts')loadCallouts(selected);if(id==='perps'){loadPerps();if(!perpsTimer)perpsTimer=setInterval(()=>loadPerps(true),60000)}else if(perpsTimer){clearInterval(perpsTimer);perpsTimer=null}}
function renderCoinStats(c){
 const host=$('#detailStatsData');if(!host)return;
 const tx=c?.txns||{},buys=Number(tx.buys),sells=Number(tx.sells),total=(Number.isFinite(buys)?buys:0)+(Number.isFinite(sells)?sells:0);
 if(!total){host.innerHTML='<p class="muted">Buy/sell transaction counts are not available from the current pool response. No estimated split is shown.</p>';return}
 const buyPct=buys/total*100,sellPct=sells/total*100;
 host.innerHTML='<div class="buy-sell"><div class="buy-sell-head"><span class="positive">'+count(buys)+' Buys · '+buyPct.toFixed(1)+'%</span><span class="negative">'+count(sells)+' Sells · '+sellPct.toFixed(1)+'%</span></div><div class="bar"><i style="width:'+buyPct.toFixed(2)+'%"></i><i style="width:'+sellPct.toFixed(2)+'%"></i></div><p class="muted">'+count(total)+' transactions in the last 24 hours · source: pool market data</p></div>';
}
function safeExternalUrl(value){try{const url=new URL(String(value||''));return url.protocol==='https:'?url.href:''}catch{return ''}}
function renderCalloutItems(items){
 return items.slice(0,20).map(item=>{
  const text=item.text||item.message||item.content||item.description||item.title||'Official callout record';
  const author=item.author?.username||item.author?.name||item.username||item.handle||item.creator?.username||'Community';
  const time=item.created_at||item.createdAt||item.timestamp||'';
  const url=safeExternalUrl(item.url||item.link||item.post_url||item.tweet_url);
  return '<article class="callout-post"><div class="callout-post-head"><b>'+esc(author)+'</b><span>'+esc(time?new Date(time).toLocaleString():'Time not supplied')+'</span></div><p>'+esc(text)+'</p>'+(url?'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Open source</a>':'')+'</article>';
 }).join('');
}
function renderCalloutMarkup(c,health,pump,x){
 const pumpConfigured=health?.pumpCalloutsConfigured===true,xConfigured=health?.xConfigured===true;
 let pumpHtml='';
 if(!pumpConfigured)pumpHtml='<div class="integration-state"><b>Pump.fun callouts unavailable</b><p>Server-side <code>PUMP_API_KEY</code> is not configured. No callout count is invented.</p></div>';
 else if(!pump?.ok)pumpHtml='<div class="integration-state"><b>Pump.fun callouts request failed</b><p>'+esc(pump?.error||'The provider did not return verified callout data.')+'</p></div>';
 else{
  const data=pump.data||{},items=Array.isArray(data)?data:Array.isArray(data.data)?data.data:Array.isArray(data.callouts)?data.callouts:Array.isArray(data.items)?data.items:Array.isArray(data.results)?data.results:[];
  const declared=Number(data?.count??data?.total??data?.total_count),calloutCount=Number.isFinite(declared)?count(declared):items.length?count(items.length):'Not supplied';
  pumpHtml='<div class="callout-section-head"><b>Official Pump.fun callouts</b><strong>'+esc(calloutCount)+'</strong></div>'+(items.length?renderCalloutItems(items):'<p class="muted">'+(calloutCount==='Not supplied'?'Pump.fun returned a response without a recognized callout list or count.':'No callouts were returned for this token.')+'</p>');
 }
 let xHtml='';
 if(!xConfigured)xHtml='<div class="integration-state"><b>X mentions unavailable</b><p>Server-side <code>X_BEARER_TOKEN</code> is not configured. Add it to GitHub Actions secrets to enable verified post search.</p></div>';
 else if(!x?.ok)xHtml='<div class="integration-state"><b>X search unavailable</b><p>'+esc(x?.error||'The X provider did not return verified posts.')+'</p></div>';
 else{
  const posts=Array.isArray(x.posts)?x.posts:[],projectPosts=Array.isArray(x.projectPosts)?x.projectPosts:[],ai=x.ai||{};
  const aiHtml=ai.available?'<div class="callout-ai"><b>'+esc(ai.narrative||'Token narrative')+'</b><p>'+esc(ai.summary||ai.idea||'')+'</p><small>'+esc(ai.grade||'UNRATED')+' · '+esc(ai.riskLevel||'UNKNOWN')+' risk</small></div>':'<p class="muted">AI interpretation is not configured; source posts are shown without a generated narrative or heat grade.</p>';
  const postHtml=posts.slice(0,20).map(post=>{
   const author=post.author||{},metrics=post.metrics||{},url=safeExternalUrl(post.url);
   return '<article class="callout-post"><div class="callout-post-head"><b>@'+esc(author.username||'unknown')+(author.verified?' ✓':'')+'</b><span>'+esc(post.created_at?new Date(post.created_at).toLocaleString():'')+'</span></div><p>'+esc(post.text||'')+'</p><small>'+count(metrics.like_count||0)+' likes · '+count(metrics.retweet_count||0)+' reposts · '+count(metrics.reply_count||0)+' replies</small>'+(url?'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">View on X</a>':'')+'</article>';
  }).join('');
  xHtml='<div class="callout-section-head"><b>X mentions</b><strong>'+count(posts.length)+'</strong></div>'+aiHtml+(postHtml||'<p class="muted">No matching public posts were returned for this token.</p>');
  if(projectPosts.length)xHtml+='<p class="muted">'+count(projectPosts.length)+' posts matched a linked project account.</p>';
 }
 return '<div class="callout-token-head"><b>'+esc(c.name||c.symbol||c.mint)+'</b><small>'+esc(c.symbol||c.mint)+'</small></div>'+pumpHtml+xHtml+'<p class="callout-source-note">Sources: Pump.fun Developer API and X API. Counts and posts are shown only when returned by the configured provider.</p>';
}
async function loadCallouts(c){
 const hosts=[$('#calloutsRows'),$('#detailCalloutRows')];
 if(!c?.mint){const empty='<div class="callout-box"><b>Select a token first</b><p>Open a token from New Pairs, then return here to inspect its official callouts and X mentions.</p></div>';hosts.forEach(host=>{if(host)host.innerHTML=empty});return}
 const request=++calloutRequest,cacheKey=c.mint,cached=calloutCache.get(cacheKey);
 if(cached&&Date.now()-cached.at<45000){const html=renderCalloutMarkup(c,cached.health,cached.pump,cached.x);hosts.forEach(host=>{if(host)host.innerHTML=html});return}
 hosts.forEach(host=>{if(host)host.innerHTML='<div class="empty-note">Checking configured callout sources for '+esc(c.name||c.symbol||'this token')+'…</div>'});
 try{
  const health=await get(INTEL_API_BASE+'/health',10000);
  const params=new URLSearchParams({mint:c.mint,name:c.name||'',symbol:c.symbol||''});
  const [pump,x]=await Promise.all([
   health.pumpCalloutsConfigured?get(INTEL_API_BASE+'/api/pump-callouts?mint='+encodeURIComponent(c.mint),30000).catch(error=>({ok:false,error:error.message})):Promise.resolve(null),
   health.xConfigured?get(INTEL_API_BASE+'/api/x-intel?'+params.toString(),30000).catch(error=>({ok:false,error:error.message})):Promise.resolve(null)
  ]);
  if(request!==calloutRequest||selected?.mint!==c.mint)return;
  calloutCache.set(cacheKey,{at:Date.now(),health,pump,x});
  const html=renderCalloutMarkup(c,health,pump,x);hosts.forEach(host=>{if(host)host.innerHTML=html});
 }catch(error){
  if(request!==calloutRequest)return;
  const html='<div class="integration-state"><b>Callout service unavailable</b><p>'+esc(error.message||'Provider health could not be checked.')+'</p></div>';
  hosts.forEach(host=>{if(host)host.innerHTML=html});
 }
}
function perpsUsd(value){const n=Number(value);return Number.isFinite(n)?'const c=coins.find(x=>x.mint===mint);if(!c)return;selected=c;renderCoinStats(c);$('#detailAvatar').innerHTML=tokenImageMarkup(c,true);$('#detailTitle').textContent=c.name;$('#detailSymbol').textContent=(c.symbol||c.mint.slice(0,6))+' · Solana';$('.detail-cap').innerHTML='<small>MARKET CAP</small>'+fmt(c.marketCap||c.fdv);const info=$('.desktop-side .muted');if(info)info.textContent='Pool: '+(c.pool||'Not supplied')+' · Data: '+c.source+' · Updated '+new Date().toLocaleTimeString();$$('[data-detail-tab]').forEach(b=>b.classList.toggle('active',b.dataset.detailTab==='Overview'));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!=='Overview');showScreen('detail');loadChart(c,chartRange);loadHolderProfile(c,'quick')}
function closeShrineStream(){if(liveReconnectTimer){clearTimeout(liveReconnectTimer);liveReconnectTimer=null}if(chartSocket){const ws=chartSocket;chartSocket=null;try{ws.close(1000,'chart closed')}catch(_){}}}
function renderLiveCandles(){
 const boxes=$$('.chart-placeholder');if(!liveCandles.length)return;
 const candles=liveCandles.slice(-100),lo=Math.min(...candles.map(x=>x[3])),hi=Math.max(...candles.map(x=>x[2])),span=hi-lo||Math.max(Math.abs(hi)*.001,1e-12),step=576/candles.length,cw=Math.max(2,Math.min(7,step*.58)),y=v=>12+(hi-v)/span*112,maxVol=Math.max(1,...candles.map(x=>x[5]));
 const grid=[0,1,2,3].map(i=>'<line x1="12" y1="'+(12+i*37)+'" x2="588" y2="'+(12+i*37)+'" stroke="#29292e"/>').join('');
 const bars=candles.map((x,i)=>{const cx=12+(i+.5)*step,up=x[4]>=x[1],color=up?'#79efa7':'#ff5266',top=Math.min(y(x[1]),y(x[4])),body=Math.max(1,Math.abs(y(x[1])-y(x[4]))),vh=x[5]/maxVol*28;return '<line x1="'+cx+'" y1="'+y(x[2])+'" x2="'+cx+'" y2="'+y(x[3])+'" stroke="'+color+'"/><rect x="'+(cx-cw/2)+'" y="'+top+'" width="'+cw+'" height="'+body+'" fill="'+color+'"/><rect x="'+(cx-cw/2)+'" y="'+(158-vh)+'" width="'+cw+'" height="'+vh+'" fill="'+color+'" opacity=".4"/>'}).join('');
 const last=candles[candles.length-1],first=candles[0],move=first[1]?((last[4]-first[1])/first[1])*100:0,readout='<div class="chart-readout"><b>'+fmt(last[4],8)+'</b><span class="'+(move>=0?'positive':'negative')+'">'+pct(move)+'</span><small>1-second candles · '+candles.length+' points</small></div>';
 boxes.forEach(box=>box.innerHTML='<svg viewBox="0 0 600 170" preserveAspectRatio="none" role="img" aria-label="'+esc(selected?.name||'Token')+' one-second live candlestick chart">'+grid+bars+'</svg>'+readout+'<div class="chart-live-state"><i></i> LIVE · 1S</div>');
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
  const config=range==='1d'?{tf:'day',agg:1}:range==='1h'?{tf:'hour',agg:1}:range==='15m'?{tf:'minute',agg:15}:range==='5m'?{tf:'minute',agg:5}:{tf:'minute',agg:1};
  const url=GT+'/networks/solana/pools/'+encodeURIComponent(c.pool)+'/ohlcv/'+config.tf+'?aggregate='+config.agg+'&limit=100&currency=usd&token=base';
  const data=await get(url,12000);
  if(request!==chartRequest)return;
  const rows=data.data?.attributes?.ohlcv_list||[];
  const candles=rows.map(x=>({time:Number(x[0]),open:Number(x[1]),high:Number(x[2]),low:Number(x[3]),close:Number(x[4]),volume:Number(x[5])||0})).filter(x=>[x.time,x.open,x.high,x.low,x.close].every(Number.isFinite)).reverse();
  // Newly launched pools can legitimately have one hourly OHLCV bucket.
  if(candles.length<1)throw Error('No candle data returned');
  const lo=Math.min(...candles.map(x=>x.low)),hi=Math.max(...candles.map(x=>x.high)),span=hi-lo||Math.max(Math.abs(hi)*.001,1e-12);
  const maxVol=Math.max(1,...candles.map(x=>x.volume)),step=576/candles.length,cw=Math.max(2,Math.min(7,step*.58));
  const y=v=>12+(hi-v)/span*112;
  const grid=[0,1,2,3].map(i=>{const gy=12+i*37;return '<line x1="12" y1="'+gy+'" x2="588" y2="'+gy+'" stroke="#29292e" stroke-width="1"/>'}).join('');
  const sticks=candles.map((x,i)=>{const cx=12+(i+.5)*step,up=x.close>=x.open,color=up?'#79efa7':'#ff5266',top=Math.min(y(x.open),y(x.close)),body=Math.max(1,Math.abs(y(x.open)-y(x.close))),volH=x.volume/maxVol*28;return '<line x1="'+cx.toFixed(2)+'" y1="'+y(x.high).toFixed(2)+'" x2="'+cx.toFixed(2)+'" y2="'+y(x.low).toFixed(2)+'" stroke="'+color+'" stroke-width="1.2"/><rect x="'+(cx-cw/2).toFixed(2)+'" y="'+top.toFixed(2)+'" width="'+cw.toFixed(2)+'" height="'+body.toFixed(2)+'" fill="'+color+'"/><rect x="'+(cx-cw/2).toFixed(2)+'" y="'+(158-volH).toFixed(2)+'" width="'+cw.toFixed(2)+'" height="'+volH.toFixed(2)+'" fill="'+color+'" opacity=".42"/>'}).join('');
  const last=candles[candles.length-1],change=((last.close-candles[0].open)/candles[0].open)*100,updated=new Date().toLocaleTimeString();
  const svg='<svg viewBox="0 0 600 170" preserveAspectRatio="none" role="img" aria-label="'+esc(c.name)+' '+esc(range)+' live candlestick chart">'+grid+sticks+'</svg>';
  boxes.forEach(box=>box.innerHTML=svg+'<div class="chart-readout"><b>'+fmt(last.close,6)+'</b><span class="'+(change>=0?'positive':'negative')+'">'+pct(change)+'</span><small>Updated '+updated+' · '+candles.length+' candles</small></div>');
 }catch(e){
  if(request!==chartRequest)return;
  console.warn('POKOBOT chart unavailable',e);
  boxes.forEach(box=>{if(!box.querySelector('svg'))box.innerHTML='<div class="muted" style="padding:18px">Chart data unavailable for this pool. Retry on the next refresh.</div>';else{const note=document.createElement('small');note.className='chart-stale';note.textContent='Refresh delayed · showing last successful chart';box.appendChild(note)}});
 }finally{if(request===chartRequest)chartBusy=false}
}

function deepFind(root,keys){const seen=new Set(),walk=o=>{if(!o||typeof o!=='object'||seen.has(o))return null;seen.add(o);for(const k of keys)if(o[k]!==undefined&&o[k]!==null)return o[k];for(const v of Object.values(o)){const found=walk(v);if(found!==null)return found}return null};return walk(root)}
function holderValue(obj,...keys){const v=deepFind(obj,keys);return v===null?null:Number(v)}
function pctLabel(v){return v===null||v===undefined||!Number.isFinite(Number(v))?'—':Number(v).toFixed(2)+'%'}
function renderHolderProfile(profile){const countValue=Number(profile.holder_count),top10=Number(profile.top10_percent),cards=$$('.audit-card');if(cards[1]?.querySelector('b'))cards[1].querySelector('b').textContent=count(countValue);if(cards[2]?.querySelector('b'))cards[2].querySelector('b').textContent=pctLabel(top10);const panel=$('[data-detail-panel="Holders"]'),holders=Array.isArray(profile.top_holders)?profile.top_holders:[];if(panel){panel.innerHTML='<h3 class="audit-title">On-chain holder distribution</h3><div class="holder-summary"><span>Unique holders <b>'+count(countValue)+'</b></span><span>Top 10 supply <b>'+pctLabel(top10)+'</b></span></div><p class="muted">Source: Solana public RPC · '+count(profile.scanned_accounts)+' non-zero token accounts checked. Wallet balances are aggregated across token accounts.</p><div class="holder-tags">'+holders.map((h,i)=>'<div class="holder-tag"><span>#'+(i+1)+' <a href="https://solscan.io/account/'+encodeURIComponent(h.owner)+'" target="_blank" rel="noopener noreferrer">'+esc(h.owner.slice(0,5)+'…'+h.owner.slice(-5))+'</a></span><b>'+pctLabel(h.percent_of_supply)+'</b><small>'+esc(h.amount)+' tokens</small></div>').join('')+'</div>'+(holders.length?'':'<p class="muted">No non-zero public holder accounts were returned.</p>')+'<p class="muted">Sniper, developer and bundler labels are not inferred from balances and remain unavailable without transaction-level evidence.</p>'}}
function renderQuickHolderProfile(profile){
 const panel=$('[data-detail-panel="Holders"]'),holders=Array.isArray(profile.sample_holders)?profile.sample_holders:[];
 if(!panel)return;
 panel.innerHTML='<h3 class="audit-title">Holder snapshot <span class="muted">· quick sample</span></h3><div class="holder-summary"><span>Wallets in sample <b>'+count(profile.sample_wallet_count)+'</b></span><span>Sample top 10 <b>'+pctLabel(profile.sample_top10_percent)+'</b></span></div><p class="muted">Fast preview from the 20 largest token accounts. This is not a complete holder count or full top-holder ranking. Full wallet aggregation is loading in the background.</p><div class="holder-tags">'+holders.map((h,i)=>'<div class="holder-tag"><span>#'+(i+1)+' <a href="https://solscan.io/account/'+encodeURIComponent(h.owner)+'" target="_blank" rel="noopener noreferrer">'+esc(h.owner.slice(0,5)+'…'+h.owner.slice(-5))+'</a></span><b>'+pctLabel(h.percent_of_supply)+'</b><small>'+esc(h.amount)+' tokens · sample</small></div>').join('')+'</div>';
}
function holderUiAmountClient(raw,decimals){
 const value=BigInt(raw||"0"),base=10n**BigInt(decimals),whole=value/base,fraction=(value%base).toString().padStart(decimals,"0").replace(/0+$/,"");
 return fraction?whole.toString()+"."+fraction:whole.toString();
}
function holderPercentClient(amount,supply){return supply>0n?Number(amount*100000n/supply)/1000:null}
async function loadCompleteHolderProfile(c,request,panel){
 const wallets=new Map();let supplyRaw=null,decimals=null,scannedAccounts=0,pages=0,programIndex=0,cursor=null;
 do{
  if(pages>=100)throw Error("Complete holder scan exceeded the 1,000,000-account safety limit. No partial totals are shown.");
  const url=HOLDER_PROFILE_API+"?token_address="+encodeURIComponent(c.mint)+"&mode=page&program="+programIndex+(cursor?"&cursor="+encodeURIComponent(cursor):"");
  const page=await get(url,30000);
  if(request!==holderRequest||selected?.mint!==c.mint)return null;
  if(page?.success!==true)throw Error(page?.detail||page?.error||"Holder page unavailable");
  if(Number.isInteger(page.program_index))programIndex=page.program_index;
  if(page.supply_amount){supplyRaw=page.supply_amount;decimals=page.decimals}
  scannedAccounts+=Number(page.account_count)||0;pages++;
  for(const holder of page.holders||[]){
   const amount=BigInt(holder.amount||"0");
   if(amount>0n)wallets.set(holder.owner,(wallets.get(holder.owner)||0n)+amount);
  }
  if(panel)panel.innerHTML='<div class="empty-note">Scanning complete on-chain holders… '+count(scannedAccounts)+' token accounts checked across '+pages+' pages. No partial totals are being presented.</div>';
  cursor=page.next_cursor||null;
 }while(cursor);
 if(!supplyRaw||!Number.isInteger(decimals))throw Error("Token supply unavailable after holder pagination");
 const supply=BigInt(supplyRaw),ranked=[...wallets.entries()].sort((a,b)=>a[1]===b[1]?0:a[1]>b[1]?-1:1),top10=ranked.slice(0,10).reduce((sum,item)=>sum+item[1],0n);
 return {success:true,mode:"full",complete:true,source:"Solana public RPC · complete paginated on-chain scan",coverage:"complete-visible-token-accounts",holder_count:wallets.size,top10_percent:holderPercentClient(top10,supply),scanned_accounts:scannedAccounts,decimals,top_holders:ranked.slice(0,20).map(([owner,amount])=>({owner,amount:holderUiAmountClient(amount.toString(),decimals),percent_of_supply:holderPercentClient(amount,supply)})),fetched_at:new Date().toISOString()};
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
 if(panel)panel.innerHTML='<div class="empty-note">Starting complete on-chain holder scan…</div>';
 try{
  const profile=await loadCompleteHolderProfile(c,request,panel);
  if(!profile||request!==holderRequest||selected?.mint!==c.mint)return;
  c.holders=profile.holder_count;
  try{localStorage.setItem('pokobot.holders.full.v1:'+c.mint,JSON.stringify(profile))}catch{}
  renderHolderProfile(profile);
 }catch(error){
  if(request===holderRequest&&selected?.mint===c.mint&&panel)panel.innerHTML='<div class="empty-note">'+esc(error.message||'Complete holder scan unavailable')+'. No estimated or partial totals are shown.</div>';
 }
}
function setLocalSort(scope,mode){
 const list=feedRows(mode);
 const host=scope==='standings'?$('#standingsRows'):$('#trendingRows');
 const nav=$('[data-sort-scope="'+scope+'"]');
 if(nav)nav.querySelectorAll('button[data-local-sort]').forEach(b=>b.classList.toggle('active',b.dataset.localSort===mode));
 renderList(host,list);
}
function setFeed(tab){const mode=tab.dataset.feedTab;activeFeed=mode;$$('[data-feed-tab]').forEach(x=>x.classList.toggle('active',x===tab));$('#feedTitle').textContent=mode==='New'?'New pairs':mode;renderFeed(mode)}
$('#coinRows').innerHTML='<div class="empty-note">Connecting to live Solana pools…</div>';$('#trendingRows').innerHTML='<div class="empty-note">Loading market activity…</div>';$('#standingsRows').innerHTML='<div class="empty-note">Loading movers…</div>';
readCache();document.addEventListener('click',e=>{const target=e.target instanceof Element?e.target:e.target?.parentElement;if(!target)return;const c=target.closest('[data-coin-mint]');if(c){e.preventDefault();const mint=c.dataset.coinMint;const byMint=coins.find(x=>String(x.mint)===String(mint));const index=Number(c.dataset.coinIndex);const coin=byMint||(Number.isInteger(index)?coins[index]:null);if(coin){try{showCoin(coin.mint)}catch(error){console.error('POKOBOT coin page failed to open',error);showScreen('detail');const title=$('#detailTitle');if(title)title.textContent=coin.name||coin.symbol||'Token';const symbol=$('#detailSymbol');if(symbol)symbol.textContent=(coin.symbol||'')+' · Solana';}}return}const s=target.closest('[data-screen]');if(s){e.preventDefault();showScreen(s.dataset.screen);return}const sort=target.closest('[data-local-sort]');if(sort){e.preventDefault();setLocalSort(sort.closest('[data-sort-scope]')?.dataset.sortScope,sort.dataset.localSort);return}const t=target.closest('[data-detail-tab]');if(t){e.preventDefault();$$('[data-detail-tab]').forEach(b=>b.classList.toggle('active',b===t));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!==t.dataset.detailTab);if(t.dataset.detailTab==='Holders'&&selected)loadHolderProfile(selected,'full');if(t.dataset.detailTab==='Callouts'&&selected)loadCallouts(selected)}} ,true);$$('[data-feed-tab]').forEach(b=>b.addEventListener('click',()=>setFeed(b)));$$('[data-range]').forEach(b=>b.addEventListener('click',()=>{$$('[data-range]').forEach(x=>x.classList.toggle('active',x===b));chartRange=b.dataset.range||b.textContent.trim().toLowerCase();if(selected)loadChart(selected,chartRange)}));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!=='Overview');
loadPools(true).then(()=>loadMarket(true));setInterval(()=>loadPools(),POLL_POOLS);setInterval(()=>loadMarket(),POLL_MARKET);chartTimer=setInterval(()=>{if(activeScreen==='detail'&&selected&&document.visibilityState==='visible'&&!chartBusy&&chartRange!=='1s')loadChart(selected,chartRange)},60000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){loadPools(true);loadMarket(true);if(activeScreen==='detail'&&selected&&!chartBusy)loadChart(selected,chartRange)}});
window.addEventListener('pagehide',()=>{if(cacheWriteTimer){clearTimeout(cacheWriteTimer);cacheWriteTimer=null;persistCache()}});
})();+n.toLocaleString(undefined,{maximumFractionDigits:2}):'—'}
function renderPerpsOverview(data){
 const status=$('#perpsStatus'),rows=$('#perpsMarketRows'),jlp=$('#perpsJlpSummary');
 if(!status||!rows)return;
 if(!data?.ok){status.textContent=data?.error||'Jupiter Perps market data is temporarily unavailable.';rows.innerHTML=(data?.markets||[]).map(m=>'<article class="perps-market-card"><b>'+esc(m.symbol||'Market')+'</b><p>'+esc(m.error||'Market data unavailable')+'</p></article>').join('');if(jlp)jlp.innerHTML='';return}
 status.textContent='Jupiter Perps · Updated '+new Date(data.fetchedAt||Date.now()).toLocaleTimeString();
 rows.innerHTML=(data.markets||[]).map(m=>m.ok?'<article class="perps-market-card"><div class="perps-market-head"><b>'+esc(m.symbol)+'-PERP</b><span>Live market</span></div><strong class="perps-price">'+esc(perpsUsd(m.price))+'</strong><div class="perps-metrics"><span><small>24h change</small><b>'+esc(m.priceChange24H??'—')+'</b></span><span><small>24h volume</small><b>'+esc(perpsUsd(m.volume))+'</b></span><span><small>24h high</small><b>'+esc(perpsUsd(m.priceHigh24H))+'</b></span><span><small>24h low</small><b>'+esc(perpsUsd(m.priceLow24H))+'</b></span></div></article>':'<article class="perps-market-card"><b>'+esc(m.symbol||'Market')+'-PERP</b><p>'+esc(m.error||'Market data unavailable')+'</p></article>').join('');
 const j=data.jlpInfo||{};
 if(jlp)jlp.innerHTML=j.jlpPriceUsdFormatted?'<article class="perps-jlp-card"><div class="perps-market-head"><b>Jupiter Liquidity Pool (JLP)</b><span>Pool metrics</span></div><div class="perps-metrics"><span><small>JLP price</small><b>'+esc('const c=coins.find(x=>x.mint===mint);if(!c)return;selected=c;renderCoinStats(c);$('#detailAvatar').innerHTML=tokenImageMarkup(c,true);$('#detailTitle').textContent=c.name;$('#detailSymbol').textContent=(c.symbol||c.mint.slice(0,6))+' · Solana';$('.detail-cap').innerHTML='<small>MARKET CAP</small>'+fmt(c.marketCap||c.fdv);const info=$('.desktop-side .muted');if(info)info.textContent='Pool: '+(c.pool||'Not supplied')+' · Data: '+c.source+' · Updated '+new Date().toLocaleTimeString();$$('[data-detail-tab]').forEach(b=>b.classList.toggle('active',b.dataset.detailTab==='Overview'));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!=='Overview');showScreen('detail');loadChart(c,chartRange);loadHolderProfile(c,'quick')}
function closeShrineStream(){if(liveReconnectTimer){clearTimeout(liveReconnectTimer);liveReconnectTimer=null}if(chartSocket){const ws=chartSocket;chartSocket=null;try{ws.close(1000,'chart closed')}catch(_){}}}
function renderLiveCandles(){
 const boxes=$$('.chart-placeholder');if(!liveCandles.length)return;
 const candles=liveCandles.slice(-100),lo=Math.min(...candles.map(x=>x[3])),hi=Math.max(...candles.map(x=>x[2])),span=hi-lo||Math.max(Math.abs(hi)*.001,1e-12),step=576/candles.length,cw=Math.max(2,Math.min(7,step*.58)),y=v=>12+(hi-v)/span*112,maxVol=Math.max(1,...candles.map(x=>x[5]));
 const grid=[0,1,2,3].map(i=>'<line x1="12" y1="'+(12+i*37)+'" x2="588" y2="'+(12+i*37)+'" stroke="#29292e"/>').join('');
 const bars=candles.map((x,i)=>{const cx=12+(i+.5)*step,up=x[4]>=x[1],color=up?'#79efa7':'#ff5266',top=Math.min(y(x[1]),y(x[4])),body=Math.max(1,Math.abs(y(x[1])-y(x[4]))),vh=x[5]/maxVol*28;return '<line x1="'+cx+'" y1="'+y(x[2])+'" x2="'+cx+'" y2="'+y(x[3])+'" stroke="'+color+'"/><rect x="'+(cx-cw/2)+'" y="'+top+'" width="'+cw+'" height="'+body+'" fill="'+color+'"/><rect x="'+(cx-cw/2)+'" y="'+(158-vh)+'" width="'+cw+'" height="'+vh+'" fill="'+color+'" opacity=".4"/>'}).join('');
 const last=candles[candles.length-1],first=candles[0],move=first[1]?((last[4]-first[1])/first[1])*100:0,readout='<div class="chart-readout"><b>'+fmt(last[4],8)+'</b><span class="'+(move>=0?'positive':'negative')+'">'+pct(move)+'</span><small>1-second candles · '+candles.length+' points</small></div>';
 boxes.forEach(box=>box.innerHTML='<svg viewBox="0 0 600 170" preserveAspectRatio="none" role="img" aria-label="'+esc(selected?.name||'Token')+' one-second live candlestick chart">'+grid+bars+'</svg>'+readout+'<div class="chart-live-state"><i></i> LIVE · 1S</div>');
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
  const config=range==='1d'?{tf:'day',agg:1}:range==='1h'?{tf:'hour',agg:1}:range==='15m'?{tf:'minute',agg:15}:range==='5m'?{tf:'minute',agg:5}:{tf:'minute',agg:1};
  const url=GT+'/networks/solana/pools/'+encodeURIComponent(c.pool)+'/ohlcv/'+config.tf+'?aggregate='+config.agg+'&limit=100&currency=usd&token=base';
  const data=await get(url,12000);
  if(request!==chartRequest)return;
  const rows=data.data?.attributes?.ohlcv_list||[];
  const candles=rows.map(x=>({time:Number(x[0]),open:Number(x[1]),high:Number(x[2]),low:Number(x[3]),close:Number(x[4]),volume:Number(x[5])||0})).filter(x=>[x.time,x.open,x.high,x.low,x.close].every(Number.isFinite)).reverse();
  // Newly launched pools can legitimately have one hourly OHLCV bucket.
  if(candles.length<1)throw Error('No candle data returned');
  const lo=Math.min(...candles.map(x=>x.low)),hi=Math.max(...candles.map(x=>x.high)),span=hi-lo||Math.max(Math.abs(hi)*.001,1e-12);
  const maxVol=Math.max(1,...candles.map(x=>x.volume)),step=576/candles.length,cw=Math.max(2,Math.min(7,step*.58));
  const y=v=>12+(hi-v)/span*112;
  const grid=[0,1,2,3].map(i=>{const gy=12+i*37;return '<line x1="12" y1="'+gy+'" x2="588" y2="'+gy+'" stroke="#29292e" stroke-width="1"/>'}).join('');
  const sticks=candles.map((x,i)=>{const cx=12+(i+.5)*step,up=x.close>=x.open,color=up?'#79efa7':'#ff5266',top=Math.min(y(x.open),y(x.close)),body=Math.max(1,Math.abs(y(x.open)-y(x.close))),volH=x.volume/maxVol*28;return '<line x1="'+cx.toFixed(2)+'" y1="'+y(x.high).toFixed(2)+'" x2="'+cx.toFixed(2)+'" y2="'+y(x.low).toFixed(2)+'" stroke="'+color+'" stroke-width="1.2"/><rect x="'+(cx-cw/2).toFixed(2)+'" y="'+top.toFixed(2)+'" width="'+cw.toFixed(2)+'" height="'+body.toFixed(2)+'" fill="'+color+'"/><rect x="'+(cx-cw/2).toFixed(2)+'" y="'+(158-volH).toFixed(2)+'" width="'+cw.toFixed(2)+'" height="'+volH.toFixed(2)+'" fill="'+color+'" opacity=".42"/>'}).join('');
  const last=candles[candles.length-1],change=((last.close-candles[0].open)/candles[0].open)*100,updated=new Date().toLocaleTimeString();
  const svg='<svg viewBox="0 0 600 170" preserveAspectRatio="none" role="img" aria-label="'+esc(c.name)+' '+esc(range)+' live candlestick chart">'+grid+sticks+'</svg>';
  boxes.forEach(box=>box.innerHTML=svg+'<div class="chart-readout"><b>'+fmt(last.close,6)+'</b><span class="'+(change>=0?'positive':'negative')+'">'+pct(change)+'</span><small>Updated '+updated+' · '+candles.length+' candles</small></div>');
 }catch(e){
  if(request!==chartRequest)return;
  console.warn('POKOBOT chart unavailable',e);
  boxes.forEach(box=>{if(!box.querySelector('svg'))box.innerHTML='<div class="muted" style="padding:18px">Chart data unavailable for this pool. Retry on the next refresh.</div>';else{const note=document.createElement('small');note.className='chart-stale';note.textContent='Refresh delayed · showing last successful chart';box.appendChild(note)}});
 }finally{if(request===chartRequest)chartBusy=false}
}

function deepFind(root,keys){const seen=new Set(),walk=o=>{if(!o||typeof o!=='object'||seen.has(o))return null;seen.add(o);for(const k of keys)if(o[k]!==undefined&&o[k]!==null)return o[k];for(const v of Object.values(o)){const found=walk(v);if(found!==null)return found}return null};return walk(root)}
function holderValue(obj,...keys){const v=deepFind(obj,keys);return v===null?null:Number(v)}
function pctLabel(v){return v===null||v===undefined||!Number.isFinite(Number(v))?'—':Number(v).toFixed(2)+'%'}
function renderHolderProfile(profile){const countValue=Number(profile.holder_count),top10=Number(profile.top10_percent),cards=$$('.audit-card');if(cards[1]?.querySelector('b'))cards[1].querySelector('b').textContent=count(countValue);if(cards[2]?.querySelector('b'))cards[2].querySelector('b').textContent=pctLabel(top10);const panel=$('[data-detail-panel="Holders"]'),holders=Array.isArray(profile.top_holders)?profile.top_holders:[];if(panel){panel.innerHTML='<h3 class="audit-title">On-chain holder distribution</h3><div class="holder-summary"><span>Unique holders <b>'+count(countValue)+'</b></span><span>Top 10 supply <b>'+pctLabel(top10)+'</b></span></div><p class="muted">Source: Solana public RPC · '+count(profile.scanned_accounts)+' non-zero token accounts checked. Wallet balances are aggregated across token accounts.</p><div class="holder-tags">'+holders.map((h,i)=>'<div class="holder-tag"><span>#'+(i+1)+' <a href="https://solscan.io/account/'+encodeURIComponent(h.owner)+'" target="_blank" rel="noopener noreferrer">'+esc(h.owner.slice(0,5)+'…'+h.owner.slice(-5))+'</a></span><b>'+pctLabel(h.percent_of_supply)+'</b><small>'+esc(h.amount)+' tokens</small></div>').join('')+'</div>'+(holders.length?'':'<p class="muted">No non-zero public holder accounts were returned.</p>')+'<p class="muted">Sniper, developer and bundler labels are not inferred from balances and remain unavailable without transaction-level evidence.</p>'}}
function renderQuickHolderProfile(profile){
 const panel=$('[data-detail-panel="Holders"]'),holders=Array.isArray(profile.sample_holders)?profile.sample_holders:[];
 if(!panel)return;
 panel.innerHTML='<h3 class="audit-title">Holder snapshot <span class="muted">· quick sample</span></h3><div class="holder-summary"><span>Wallets in sample <b>'+count(profile.sample_wallet_count)+'</b></span><span>Sample top 10 <b>'+pctLabel(profile.sample_top10_percent)+'</b></span></div><p class="muted">Fast preview from the 20 largest token accounts. This is not a complete holder count or full top-holder ranking. Full wallet aggregation is loading in the background.</p><div class="holder-tags">'+holders.map((h,i)=>'<div class="holder-tag"><span>#'+(i+1)+' <a href="https://solscan.io/account/'+encodeURIComponent(h.owner)+'" target="_blank" rel="noopener noreferrer">'+esc(h.owner.slice(0,5)+'…'+h.owner.slice(-5))+'</a></span><b>'+pctLabel(h.percent_of_supply)+'</b><small>'+esc(h.amount)+' tokens · sample</small></div>').join('')+'</div>';
}
function holderUiAmountClient(raw,decimals){
 const value=BigInt(raw||"0"),base=10n**BigInt(decimals),whole=value/base,fraction=(value%base).toString().padStart(decimals,"0").replace(/0+$/,"");
 return fraction?whole.toString()+"."+fraction:whole.toString();
}
function holderPercentClient(amount,supply){return supply>0n?Number(amount*100000n/supply)/1000:null}
async function loadCompleteHolderProfile(c,request,panel){
 const wallets=new Map();let supplyRaw=null,decimals=null,scannedAccounts=0,pages=0,programIndex=0,cursor=null;
 do{
  if(pages>=100)throw Error("Complete holder scan exceeded the 1,000,000-account safety limit. No partial totals are shown.");
  const url=HOLDER_PROFILE_API+"?token_address="+encodeURIComponent(c.mint)+"&mode=page&program="+programIndex+(cursor?"&cursor="+encodeURIComponent(cursor):"");
  const page=await get(url,30000);
  if(request!==holderRequest||selected?.mint!==c.mint)return null;
  if(page?.success!==true)throw Error(page?.detail||page?.error||"Holder page unavailable");
  if(Number.isInteger(page.program_index))programIndex=page.program_index;
  if(page.supply_amount){supplyRaw=page.supply_amount;decimals=page.decimals}
  scannedAccounts+=Number(page.account_count)||0;pages++;
  for(const holder of page.holders||[]){
   const amount=BigInt(holder.amount||"0");
   if(amount>0n)wallets.set(holder.owner,(wallets.get(holder.owner)||0n)+amount);
  }
  if(panel)panel.innerHTML='<div class="empty-note">Scanning complete on-chain holders… '+count(scannedAccounts)+' token accounts checked across '+pages+' pages. No partial totals are being presented.</div>';
  cursor=page.next_cursor||null;
 }while(cursor);
 if(!supplyRaw||!Number.isInteger(decimals))throw Error("Token supply unavailable after holder pagination");
 const supply=BigInt(supplyRaw),ranked=[...wallets.entries()].sort((a,b)=>a[1]===b[1]?0:a[1]>b[1]?-1:1),top10=ranked.slice(0,10).reduce((sum,item)=>sum+item[1],0n);
 return {success:true,mode:"full",complete:true,source:"Solana public RPC · complete paginated on-chain scan",coverage:"complete-visible-token-accounts",holder_count:wallets.size,top10_percent:holderPercentClient(top10,supply),scanned_accounts:scannedAccounts,decimals,top_holders:ranked.slice(0,20).map(([owner,amount])=>({owner,amount:holderUiAmountClient(amount.toString(),decimals),percent_of_supply:holderPercentClient(amount,supply)})),fetched_at:new Date().toISOString()};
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
 if(panel)panel.innerHTML='<div class="empty-note">Starting complete on-chain holder scan…</div>';
 try{
  const profile=await loadCompleteHolderProfile(c,request,panel);
  if(!profile||request!==holderRequest||selected?.mint!==c.mint)return;
  c.holders=profile.holder_count;
  try{localStorage.setItem('pokobot.holders.full.v1:'+c.mint,JSON.stringify(profile))}catch{}
  renderHolderProfile(profile);
 }catch(error){
  if(request===holderRequest&&selected?.mint===c.mint&&panel)panel.innerHTML='<div class="empty-note">'+esc(error.message||'Complete holder scan unavailable')+'. No estimated or partial totals are shown.</div>';
 }
}
function setLocalSort(scope,mode){
 const list=feedRows(mode);
 const host=scope==='standings'?$('#standingsRows'):$('#trendingRows');
 const nav=$('[data-sort-scope="'+scope+'"]');
 if(nav)nav.querySelectorAll('button[data-local-sort]').forEach(b=>b.classList.toggle('active',b.dataset.localSort===mode));
 renderList(host,list);
}
function setFeed(tab){const mode=tab.dataset.feedTab;activeFeed=mode;$$('[data-feed-tab]').forEach(x=>x.classList.toggle('active',x===tab));$('#feedTitle').textContent=mode==='New'?'New pairs':mode;renderFeed(mode)}
$('#coinRows').innerHTML='<div class="empty-note">Connecting to live Solana pools…</div>';$('#trendingRows').innerHTML='<div class="empty-note">Loading market activity…</div>';$('#standingsRows').innerHTML='<div class="empty-note">Loading movers…</div>';
readCache();document.addEventListener('click',e=>{const target=e.target instanceof Element?e.target:e.target?.parentElement;if(!target)return;const c=target.closest('[data-coin-mint]');if(c){e.preventDefault();const mint=c.dataset.coinMint;const byMint=coins.find(x=>String(x.mint)===String(mint));const index=Number(c.dataset.coinIndex);const coin=byMint||(Number.isInteger(index)?coins[index]:null);if(coin){try{showCoin(coin.mint)}catch(error){console.error('POKOBOT coin page failed to open',error);showScreen('detail');const title=$('#detailTitle');if(title)title.textContent=coin.name||coin.symbol||'Token';const symbol=$('#detailSymbol');if(symbol)symbol.textContent=(coin.symbol||'')+' · Solana';}}return}const s=target.closest('[data-screen]');if(s){e.preventDefault();showScreen(s.dataset.screen);return}const sort=target.closest('[data-local-sort]');if(sort){e.preventDefault();setLocalSort(sort.closest('[data-sort-scope]')?.dataset.sortScope,sort.dataset.localSort);return}const t=target.closest('[data-detail-tab]');if(t){e.preventDefault();$$('[data-detail-tab]').forEach(b=>b.classList.toggle('active',b===t));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!==t.dataset.detailTab);if(t.dataset.detailTab==='Holders'&&selected)loadHolderProfile(selected,'full');if(t.dataset.detailTab==='Callouts'&&selected)loadCallouts(selected)}} ,true);$$('[data-feed-tab]').forEach(b=>b.addEventListener('click',()=>setFeed(b)));$$('[data-range]').forEach(b=>b.addEventListener('click',()=>{$$('[data-range]').forEach(x=>x.classList.toggle('active',x===b));chartRange=b.dataset.range||b.textContent.trim().toLowerCase();if(selected)loadChart(selected,chartRange)}));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!=='Overview');
loadPools(true).then(()=>loadMarket(true));setInterval(()=>loadPools(),POLL_POOLS);setInterval(()=>loadMarket(),POLL_MARKET);chartTimer=setInterval(()=>{if(activeScreen==='detail'&&selected&&document.visibilityState==='visible'&&!chartBusy&&chartRange!=='1s')loadChart(selected,chartRange)},60000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){loadPools(true);loadMarket(true);if(activeScreen==='detail'&&selected&&!chartBusy)loadChart(selected,chartRange)}});
window.addEventListener('pagehide',()=>{if(cacheWriteTimer){clearTimeout(cacheWriteTimer);cacheWriteTimer=null;persistCache()}});
})();+j.jlpPriceUsdFormatted)+'</b></span><span><small>APR</small><b>'+esc(j.jlpAprPct??'—')+'%</b></span><span><small>APY</small><b>'+esc(j.jlpApyPct??'—')+'%</b></span><span><small>AUM</small><b>'+esc('const c=coins.find(x=>x.mint===mint);if(!c)return;selected=c;renderCoinStats(c);$('#detailAvatar').innerHTML=tokenImageMarkup(c,true);$('#detailTitle').textContent=c.name;$('#detailSymbol').textContent=(c.symbol||c.mint.slice(0,6))+' · Solana';$('.detail-cap').innerHTML='<small>MARKET CAP</small>'+fmt(c.marketCap||c.fdv);const info=$('.desktop-side .muted');if(info)info.textContent='Pool: '+(c.pool||'Not supplied')+' · Data: '+c.source+' · Updated '+new Date().toLocaleTimeString();$$('[data-detail-tab]').forEach(b=>b.classList.toggle('active',b.dataset.detailTab==='Overview'));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!=='Overview');showScreen('detail');loadChart(c,chartRange);loadHolderProfile(c,'quick')}
function closeShrineStream(){if(liveReconnectTimer){clearTimeout(liveReconnectTimer);liveReconnectTimer=null}if(chartSocket){const ws=chartSocket;chartSocket=null;try{ws.close(1000,'chart closed')}catch(_){}}}
function renderLiveCandles(){
 const boxes=$$('.chart-placeholder');if(!liveCandles.length)return;
 const candles=liveCandles.slice(-100),lo=Math.min(...candles.map(x=>x[3])),hi=Math.max(...candles.map(x=>x[2])),span=hi-lo||Math.max(Math.abs(hi)*.001,1e-12),step=576/candles.length,cw=Math.max(2,Math.min(7,step*.58)),y=v=>12+(hi-v)/span*112,maxVol=Math.max(1,...candles.map(x=>x[5]));
 const grid=[0,1,2,3].map(i=>'<line x1="12" y1="'+(12+i*37)+'" x2="588" y2="'+(12+i*37)+'" stroke="#29292e"/>').join('');
 const bars=candles.map((x,i)=>{const cx=12+(i+.5)*step,up=x[4]>=x[1],color=up?'#79efa7':'#ff5266',top=Math.min(y(x[1]),y(x[4])),body=Math.max(1,Math.abs(y(x[1])-y(x[4]))),vh=x[5]/maxVol*28;return '<line x1="'+cx+'" y1="'+y(x[2])+'" x2="'+cx+'" y2="'+y(x[3])+'" stroke="'+color+'"/><rect x="'+(cx-cw/2)+'" y="'+top+'" width="'+cw+'" height="'+body+'" fill="'+color+'"/><rect x="'+(cx-cw/2)+'" y="'+(158-vh)+'" width="'+cw+'" height="'+vh+'" fill="'+color+'" opacity=".4"/>'}).join('');
 const last=candles[candles.length-1],first=candles[0],move=first[1]?((last[4]-first[1])/first[1])*100:0,readout='<div class="chart-readout"><b>'+fmt(last[4],8)+'</b><span class="'+(move>=0?'positive':'negative')+'">'+pct(move)+'</span><small>1-second candles · '+candles.length+' points</small></div>';
 boxes.forEach(box=>box.innerHTML='<svg viewBox="0 0 600 170" preserveAspectRatio="none" role="img" aria-label="'+esc(selected?.name||'Token')+' one-second live candlestick chart">'+grid+bars+'</svg>'+readout+'<div class="chart-live-state"><i></i> LIVE · 1S</div>');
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
  const config=range==='1d'?{tf:'day',agg:1}:range==='1h'?{tf:'hour',agg:1}:range==='15m'?{tf:'minute',agg:15}:range==='5m'?{tf:'minute',agg:5}:{tf:'minute',agg:1};
  const url=GT+'/networks/solana/pools/'+encodeURIComponent(c.pool)+'/ohlcv/'+config.tf+'?aggregate='+config.agg+'&limit=100&currency=usd&token=base';
  const data=await get(url,12000);
  if(request!==chartRequest)return;
  const rows=data.data?.attributes?.ohlcv_list||[];
  const candles=rows.map(x=>({time:Number(x[0]),open:Number(x[1]),high:Number(x[2]),low:Number(x[3]),close:Number(x[4]),volume:Number(x[5])||0})).filter(x=>[x.time,x.open,x.high,x.low,x.close].every(Number.isFinite)).reverse();
  // Newly launched pools can legitimately have one hourly OHLCV bucket.
  if(candles.length<1)throw Error('No candle data returned');
  const lo=Math.min(...candles.map(x=>x.low)),hi=Math.max(...candles.map(x=>x.high)),span=hi-lo||Math.max(Math.abs(hi)*.001,1e-12);
  const maxVol=Math.max(1,...candles.map(x=>x.volume)),step=576/candles.length,cw=Math.max(2,Math.min(7,step*.58));
  const y=v=>12+(hi-v)/span*112;
  const grid=[0,1,2,3].map(i=>{const gy=12+i*37;return '<line x1="12" y1="'+gy+'" x2="588" y2="'+gy+'" stroke="#29292e" stroke-width="1"/>'}).join('');
  const sticks=candles.map((x,i)=>{const cx=12+(i+.5)*step,up=x.close>=x.open,color=up?'#79efa7':'#ff5266',top=Math.min(y(x.open),y(x.close)),body=Math.max(1,Math.abs(y(x.open)-y(x.close))),volH=x.volume/maxVol*28;return '<line x1="'+cx.toFixed(2)+'" y1="'+y(x.high).toFixed(2)+'" x2="'+cx.toFixed(2)+'" y2="'+y(x.low).toFixed(2)+'" stroke="'+color+'" stroke-width="1.2"/><rect x="'+(cx-cw/2).toFixed(2)+'" y="'+top.toFixed(2)+'" width="'+cw.toFixed(2)+'" height="'+body.toFixed(2)+'" fill="'+color+'"/><rect x="'+(cx-cw/2).toFixed(2)+'" y="'+(158-volH).toFixed(2)+'" width="'+cw.toFixed(2)+'" height="'+volH.toFixed(2)+'" fill="'+color+'" opacity=".42"/>'}).join('');
  const last=candles[candles.length-1],change=((last.close-candles[0].open)/candles[0].open)*100,updated=new Date().toLocaleTimeString();
  const svg='<svg viewBox="0 0 600 170" preserveAspectRatio="none" role="img" aria-label="'+esc(c.name)+' '+esc(range)+' live candlestick chart">'+grid+sticks+'</svg>';
  boxes.forEach(box=>box.innerHTML=svg+'<div class="chart-readout"><b>'+fmt(last.close,6)+'</b><span class="'+(change>=0?'positive':'negative')+'">'+pct(change)+'</span><small>Updated '+updated+' · '+candles.length+' candles</small></div>');
 }catch(e){
  if(request!==chartRequest)return;
  console.warn('POKOBOT chart unavailable',e);
  boxes.forEach(box=>{if(!box.querySelector('svg'))box.innerHTML='<div class="muted" style="padding:18px">Chart data unavailable for this pool. Retry on the next refresh.</div>';else{const note=document.createElement('small');note.className='chart-stale';note.textContent='Refresh delayed · showing last successful chart';box.appendChild(note)}});
 }finally{if(request===chartRequest)chartBusy=false}
}

function deepFind(root,keys){const seen=new Set(),walk=o=>{if(!o||typeof o!=='object'||seen.has(o))return null;seen.add(o);for(const k of keys)if(o[k]!==undefined&&o[k]!==null)return o[k];for(const v of Object.values(o)){const found=walk(v);if(found!==null)return found}return null};return walk(root)}
function holderValue(obj,...keys){const v=deepFind(obj,keys);return v===null?null:Number(v)}
function pctLabel(v){return v===null||v===undefined||!Number.isFinite(Number(v))?'—':Number(v).toFixed(2)+'%'}
function renderHolderProfile(profile){const countValue=Number(profile.holder_count),top10=Number(profile.top10_percent),cards=$$('.audit-card');if(cards[1]?.querySelector('b'))cards[1].querySelector('b').textContent=count(countValue);if(cards[2]?.querySelector('b'))cards[2].querySelector('b').textContent=pctLabel(top10);const panel=$('[data-detail-panel="Holders"]'),holders=Array.isArray(profile.top_holders)?profile.top_holders:[];if(panel){panel.innerHTML='<h3 class="audit-title">On-chain holder distribution</h3><div class="holder-summary"><span>Unique holders <b>'+count(countValue)+'</b></span><span>Top 10 supply <b>'+pctLabel(top10)+'</b></span></div><p class="muted">Source: Solana public RPC · '+count(profile.scanned_accounts)+' non-zero token accounts checked. Wallet balances are aggregated across token accounts.</p><div class="holder-tags">'+holders.map((h,i)=>'<div class="holder-tag"><span>#'+(i+1)+' <a href="https://solscan.io/account/'+encodeURIComponent(h.owner)+'" target="_blank" rel="noopener noreferrer">'+esc(h.owner.slice(0,5)+'…'+h.owner.slice(-5))+'</a></span><b>'+pctLabel(h.percent_of_supply)+'</b><small>'+esc(h.amount)+' tokens</small></div>').join('')+'</div>'+(holders.length?'':'<p class="muted">No non-zero public holder accounts were returned.</p>')+'<p class="muted">Sniper, developer and bundler labels are not inferred from balances and remain unavailable without transaction-level evidence.</p>'}}
function renderQuickHolderProfile(profile){
 const panel=$('[data-detail-panel="Holders"]'),holders=Array.isArray(profile.sample_holders)?profile.sample_holders:[];
 if(!panel)return;
 panel.innerHTML='<h3 class="audit-title">Holder snapshot <span class="muted">· quick sample</span></h3><div class="holder-summary"><span>Wallets in sample <b>'+count(profile.sample_wallet_count)+'</b></span><span>Sample top 10 <b>'+pctLabel(profile.sample_top10_percent)+'</b></span></div><p class="muted">Fast preview from the 20 largest token accounts. This is not a complete holder count or full top-holder ranking. Full wallet aggregation is loading in the background.</p><div class="holder-tags">'+holders.map((h,i)=>'<div class="holder-tag"><span>#'+(i+1)+' <a href="https://solscan.io/account/'+encodeURIComponent(h.owner)+'" target="_blank" rel="noopener noreferrer">'+esc(h.owner.slice(0,5)+'…'+h.owner.slice(-5))+'</a></span><b>'+pctLabel(h.percent_of_supply)+'</b><small>'+esc(h.amount)+' tokens · sample</small></div>').join('')+'</div>';
}
function holderUiAmountClient(raw,decimals){
 const value=BigInt(raw||"0"),base=10n**BigInt(decimals),whole=value/base,fraction=(value%base).toString().padStart(decimals,"0").replace(/0+$/,"");
 return fraction?whole.toString()+"."+fraction:whole.toString();
}
function holderPercentClient(amount,supply){return supply>0n?Number(amount*100000n/supply)/1000:null}
async function loadCompleteHolderProfile(c,request,panel){
 const wallets=new Map();let supplyRaw=null,decimals=null,scannedAccounts=0,pages=0,programIndex=0,cursor=null;
 do{
  if(pages>=100)throw Error("Complete holder scan exceeded the 1,000,000-account safety limit. No partial totals are shown.");
  const url=HOLDER_PROFILE_API+"?token_address="+encodeURIComponent(c.mint)+"&mode=page&program="+programIndex+(cursor?"&cursor="+encodeURIComponent(cursor):"");
  const page=await get(url,30000);
  if(request!==holderRequest||selected?.mint!==c.mint)return null;
  if(page?.success!==true)throw Error(page?.detail||page?.error||"Holder page unavailable");
  if(Number.isInteger(page.program_index))programIndex=page.program_index;
  if(page.supply_amount){supplyRaw=page.supply_amount;decimals=page.decimals}
  scannedAccounts+=Number(page.account_count)||0;pages++;
  for(const holder of page.holders||[]){
   const amount=BigInt(holder.amount||"0");
   if(amount>0n)wallets.set(holder.owner,(wallets.get(holder.owner)||0n)+amount);
  }
  if(panel)panel.innerHTML='<div class="empty-note">Scanning complete on-chain holders… '+count(scannedAccounts)+' token accounts checked across '+pages+' pages. No partial totals are being presented.</div>';
  cursor=page.next_cursor||null;
 }while(cursor);
 if(!supplyRaw||!Number.isInteger(decimals))throw Error("Token supply unavailable after holder pagination");
 const supply=BigInt(supplyRaw),ranked=[...wallets.entries()].sort((a,b)=>a[1]===b[1]?0:a[1]>b[1]?-1:1),top10=ranked.slice(0,10).reduce((sum,item)=>sum+item[1],0n);
 return {success:true,mode:"full",complete:true,source:"Solana public RPC · complete paginated on-chain scan",coverage:"complete-visible-token-accounts",holder_count:wallets.size,top10_percent:holderPercentClient(top10,supply),scanned_accounts:scannedAccounts,decimals,top_holders:ranked.slice(0,20).map(([owner,amount])=>({owner,amount:holderUiAmountClient(amount.toString(),decimals),percent_of_supply:holderPercentClient(amount,supply)})),fetched_at:new Date().toISOString()};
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
 if(panel)panel.innerHTML='<div class="empty-note">Starting complete on-chain holder scan…</div>';
 try{
  const profile=await loadCompleteHolderProfile(c,request,panel);
  if(!profile||request!==holderRequest||selected?.mint!==c.mint)return;
  c.holders=profile.holder_count;
  try{localStorage.setItem('pokobot.holders.full.v1:'+c.mint,JSON.stringify(profile))}catch{}
  renderHolderProfile(profile);
 }catch(error){
  if(request===holderRequest&&selected?.mint===c.mint&&panel)panel.innerHTML='<div class="empty-note">'+esc(error.message||'Complete holder scan unavailable')+'. No estimated or partial totals are shown.</div>';
 }
}
function setLocalSort(scope,mode){
 const list=feedRows(mode);
 const host=scope==='standings'?$('#standingsRows'):$('#trendingRows');
 const nav=$('[data-sort-scope="'+scope+'"]');
 if(nav)nav.querySelectorAll('button[data-local-sort]').forEach(b=>b.classList.toggle('active',b.dataset.localSort===mode));
 renderList(host,list);
}
function setFeed(tab){const mode=tab.dataset.feedTab;activeFeed=mode;$$('[data-feed-tab]').forEach(x=>x.classList.toggle('active',x===tab));$('#feedTitle').textContent=mode==='New'?'New pairs':mode;renderFeed(mode)}
$('#coinRows').innerHTML='<div class="empty-note">Connecting to live Solana pools…</div>';$('#trendingRows').innerHTML='<div class="empty-note">Loading market activity…</div>';$('#standingsRows').innerHTML='<div class="empty-note">Loading movers…</div>';
readCache();document.addEventListener('click',e=>{const target=e.target instanceof Element?e.target:e.target?.parentElement;if(!target)return;const c=target.closest('[data-coin-mint]');if(c){e.preventDefault();const mint=c.dataset.coinMint;const byMint=coins.find(x=>String(x.mint)===String(mint));const index=Number(c.dataset.coinIndex);const coin=byMint||(Number.isInteger(index)?coins[index]:null);if(coin){try{showCoin(coin.mint)}catch(error){console.error('POKOBOT coin page failed to open',error);showScreen('detail');const title=$('#detailTitle');if(title)title.textContent=coin.name||coin.symbol||'Token';const symbol=$('#detailSymbol');if(symbol)symbol.textContent=(coin.symbol||'')+' · Solana';}}return}const s=target.closest('[data-screen]');if(s){e.preventDefault();showScreen(s.dataset.screen);return}const sort=target.closest('[data-local-sort]');if(sort){e.preventDefault();setLocalSort(sort.closest('[data-sort-scope]')?.dataset.sortScope,sort.dataset.localSort);return}const t=target.closest('[data-detail-tab]');if(t){e.preventDefault();$$('[data-detail-tab]').forEach(b=>b.classList.toggle('active',b===t));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!==t.dataset.detailTab);if(t.dataset.detailTab==='Holders'&&selected)loadHolderProfile(selected,'full');if(t.dataset.detailTab==='Callouts'&&selected)loadCallouts(selected)}} ,true);$$('[data-feed-tab]').forEach(b=>b.addEventListener('click',()=>setFeed(b)));$$('[data-range]').forEach(b=>b.addEventListener('click',()=>{$$('[data-range]').forEach(x=>x.classList.toggle('active',x===b));chartRange=b.dataset.range||b.textContent.trim().toLowerCase();if(selected)loadChart(selected,chartRange)}));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!=='Overview');
loadPools(true).then(()=>loadMarket(true));setInterval(()=>loadPools(),POLL_POOLS);setInterval(()=>loadMarket(),POLL_MARKET);chartTimer=setInterval(()=>{if(activeScreen==='detail'&&selected&&document.visibilityState==='visible'&&!chartBusy&&chartRange!=='1s')loadChart(selected,chartRange)},60000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){loadPools(true);loadMarket(true);if(activeScreen==='detail'&&selected&&!chartBusy)loadChart(selected,chartRange)}});
window.addEventListener('pagehide',()=>{if(cacheWriteTimer){clearTimeout(cacheWriteTimer);cacheWriteTimer=null;persistCache()}});
})();+(j.aumUsdFormatted||'—'))+'</b></span></div></article>':'';
}
async function loadPerps(force=false){
 if(perpsCache&&!force&&Date.now()-perpsCache.at<60000){renderPerpsOverview(perpsCache.data);return}
 const request=++perpsRequest,status=$('#perpsStatus');
 if(status)status.textContent='Refreshing Jupiter Perps markets…';
 try{
  const data=await get(INTEL_API_BASE+'/api/perps-overview',20000);
  if(request!==perpsRequest)return;
  perpsCache={at:Date.now(),data};renderPerpsOverview(data);
 }catch(error){
  if(request!==perpsRequest)return;
  renderPerpsOverview({ok:false,error:error.message||'Jupiter Perps market data unavailable',markets:[]});
 }
}
function showCoin(mint){const c=coins.find(x=>x.mint===mint);if(!c)return;selected=c;renderCoinStats(c);$('#detailAvatar').innerHTML=tokenImageMarkup(c,true);$('#detailTitle').textContent=c.name;$('#detailSymbol').textContent=(c.symbol||c.mint.slice(0,6))+' · Solana';$('.detail-cap').innerHTML='<small>MARKET CAP</small>'+fmt(c.marketCap||c.fdv);const info=$('.desktop-side .muted');if(info)info.textContent='Pool: '+(c.pool||'Not supplied')+' · Data: '+c.source+' · Updated '+new Date().toLocaleTimeString();$$('[data-detail-tab]').forEach(b=>b.classList.toggle('active',b.dataset.detailTab==='Overview'));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!=='Overview');showScreen('detail');loadChart(c,chartRange);loadHolderProfile(c,'quick')}
function closeShrineStream(){if(liveReconnectTimer){clearTimeout(liveReconnectTimer);liveReconnectTimer=null}if(chartSocket){const ws=chartSocket;chartSocket=null;try{ws.close(1000,'chart closed')}catch(_){}}}
function renderLiveCandles(){
 const boxes=$$('.chart-placeholder');if(!liveCandles.length)return;
 const candles=liveCandles.slice(-100),lo=Math.min(...candles.map(x=>x[3])),hi=Math.max(...candles.map(x=>x[2])),span=hi-lo||Math.max(Math.abs(hi)*.001,1e-12),step=576/candles.length,cw=Math.max(2,Math.min(7,step*.58)),y=v=>12+(hi-v)/span*112,maxVol=Math.max(1,...candles.map(x=>x[5]));
 const grid=[0,1,2,3].map(i=>'<line x1="12" y1="'+(12+i*37)+'" x2="588" y2="'+(12+i*37)+'" stroke="#29292e"/>').join('');
 const bars=candles.map((x,i)=>{const cx=12+(i+.5)*step,up=x[4]>=x[1],color=up?'#79efa7':'#ff5266',top=Math.min(y(x[1]),y(x[4])),body=Math.max(1,Math.abs(y(x[1])-y(x[4]))),vh=x[5]/maxVol*28;return '<line x1="'+cx+'" y1="'+y(x[2])+'" x2="'+cx+'" y2="'+y(x[3])+'" stroke="'+color+'"/><rect x="'+(cx-cw/2)+'" y="'+top+'" width="'+cw+'" height="'+body+'" fill="'+color+'"/><rect x="'+(cx-cw/2)+'" y="'+(158-vh)+'" width="'+cw+'" height="'+vh+'" fill="'+color+'" opacity=".4"/>'}).join('');
 const last=candles[candles.length-1],first=candles[0],move=first[1]?((last[4]-first[1])/first[1])*100:0,readout='<div class="chart-readout"><b>'+fmt(last[4],8)+'</b><span class="'+(move>=0?'positive':'negative')+'">'+pct(move)+'</span><small>1-second candles · '+candles.length+' points</small></div>';
 boxes.forEach(box=>box.innerHTML='<svg viewBox="0 0 600 170" preserveAspectRatio="none" role="img" aria-label="'+esc(selected?.name||'Token')+' one-second live candlestick chart">'+grid+bars+'</svg>'+readout+'<div class="chart-live-state"><i></i> LIVE · 1S</div>');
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
  const config=range==='1d'?{tf:'day',agg:1}:range==='1h'?{tf:'hour',agg:1}:range==='15m'?{tf:'minute',agg:15}:range==='5m'?{tf:'minute',agg:5}:{tf:'minute',agg:1};
  const url=GT+'/networks/solana/pools/'+encodeURIComponent(c.pool)+'/ohlcv/'+config.tf+'?aggregate='+config.agg+'&limit=100&currency=usd&token=base';
  const data=await get(url,12000);
  if(request!==chartRequest)return;
  const rows=data.data?.attributes?.ohlcv_list||[];
  const candles=rows.map(x=>({time:Number(x[0]),open:Number(x[1]),high:Number(x[2]),low:Number(x[3]),close:Number(x[4]),volume:Number(x[5])||0})).filter(x=>[x.time,x.open,x.high,x.low,x.close].every(Number.isFinite)).reverse();
  // Newly launched pools can legitimately have one hourly OHLCV bucket.
  if(candles.length<1)throw Error('No candle data returned');
  const lo=Math.min(...candles.map(x=>x.low)),hi=Math.max(...candles.map(x=>x.high)),span=hi-lo||Math.max(Math.abs(hi)*.001,1e-12);
  const maxVol=Math.max(1,...candles.map(x=>x.volume)),step=576/candles.length,cw=Math.max(2,Math.min(7,step*.58));
  const y=v=>12+(hi-v)/span*112;
  const grid=[0,1,2,3].map(i=>{const gy=12+i*37;return '<line x1="12" y1="'+gy+'" x2="588" y2="'+gy+'" stroke="#29292e" stroke-width="1"/>'}).join('');
  const sticks=candles.map((x,i)=>{const cx=12+(i+.5)*step,up=x.close>=x.open,color=up?'#79efa7':'#ff5266',top=Math.min(y(x.open),y(x.close)),body=Math.max(1,Math.abs(y(x.open)-y(x.close))),volH=x.volume/maxVol*28;return '<line x1="'+cx.toFixed(2)+'" y1="'+y(x.high).toFixed(2)+'" x2="'+cx.toFixed(2)+'" y2="'+y(x.low).toFixed(2)+'" stroke="'+color+'" stroke-width="1.2"/><rect x="'+(cx-cw/2).toFixed(2)+'" y="'+top.toFixed(2)+'" width="'+cw.toFixed(2)+'" height="'+body.toFixed(2)+'" fill="'+color+'"/><rect x="'+(cx-cw/2).toFixed(2)+'" y="'+(158-volH).toFixed(2)+'" width="'+cw.toFixed(2)+'" height="'+volH.toFixed(2)+'" fill="'+color+'" opacity=".42"/>'}).join('');
  const last=candles[candles.length-1],change=((last.close-candles[0].open)/candles[0].open)*100,updated=new Date().toLocaleTimeString();
  const svg='<svg viewBox="0 0 600 170" preserveAspectRatio="none" role="img" aria-label="'+esc(c.name)+' '+esc(range)+' live candlestick chart">'+grid+sticks+'</svg>';
  boxes.forEach(box=>box.innerHTML=svg+'<div class="chart-readout"><b>'+fmt(last.close,6)+'</b><span class="'+(change>=0?'positive':'negative')+'">'+pct(change)+'</span><small>Updated '+updated+' · '+candles.length+' candles</small></div>');
 }catch(e){
  if(request!==chartRequest)return;
  console.warn('POKOBOT chart unavailable',e);
  boxes.forEach(box=>{if(!box.querySelector('svg'))box.innerHTML='<div class="muted" style="padding:18px">Chart data unavailable for this pool. Retry on the next refresh.</div>';else{const note=document.createElement('small');note.className='chart-stale';note.textContent='Refresh delayed · showing last successful chart';box.appendChild(note)}});
 }finally{if(request===chartRequest)chartBusy=false}
}

function deepFind(root,keys){const seen=new Set(),walk=o=>{if(!o||typeof o!=='object'||seen.has(o))return null;seen.add(o);for(const k of keys)if(o[k]!==undefined&&o[k]!==null)return o[k];for(const v of Object.values(o)){const found=walk(v);if(found!==null)return found}return null};return walk(root)}
function holderValue(obj,...keys){const v=deepFind(obj,keys);return v===null?null:Number(v)}
function pctLabel(v){return v===null||v===undefined||!Number.isFinite(Number(v))?'—':Number(v).toFixed(2)+'%'}
function renderHolderProfile(profile){const countValue=Number(profile.holder_count),top10=Number(profile.top10_percent),cards=$$('.audit-card');if(cards[1]?.querySelector('b'))cards[1].querySelector('b').textContent=count(countValue);if(cards[2]?.querySelector('b'))cards[2].querySelector('b').textContent=pctLabel(top10);const panel=$('[data-detail-panel="Holders"]'),holders=Array.isArray(profile.top_holders)?profile.top_holders:[];if(panel){panel.innerHTML='<h3 class="audit-title">On-chain holder distribution</h3><div class="holder-summary"><span>Unique holders <b>'+count(countValue)+'</b></span><span>Top 10 supply <b>'+pctLabel(top10)+'</b></span></div><p class="muted">Source: Solana public RPC · '+count(profile.scanned_accounts)+' non-zero token accounts checked. Wallet balances are aggregated across token accounts.</p><div class="holder-tags">'+holders.map((h,i)=>'<div class="holder-tag"><span>#'+(i+1)+' <a href="https://solscan.io/account/'+encodeURIComponent(h.owner)+'" target="_blank" rel="noopener noreferrer">'+esc(h.owner.slice(0,5)+'…'+h.owner.slice(-5))+'</a></span><b>'+pctLabel(h.percent_of_supply)+'</b><small>'+esc(h.amount)+' tokens</small></div>').join('')+'</div>'+(holders.length?'':'<p class="muted">No non-zero public holder accounts were returned.</p>')+'<p class="muted">Sniper, developer and bundler labels are not inferred from balances and remain unavailable without transaction-level evidence.</p>'}}
function renderQuickHolderProfile(profile){
 const panel=$('[data-detail-panel="Holders"]'),holders=Array.isArray(profile.sample_holders)?profile.sample_holders:[];
 if(!panel)return;
 panel.innerHTML='<h3 class="audit-title">Holder snapshot <span class="muted">· quick sample</span></h3><div class="holder-summary"><span>Wallets in sample <b>'+count(profile.sample_wallet_count)+'</b></span><span>Sample top 10 <b>'+pctLabel(profile.sample_top10_percent)+'</b></span></div><p class="muted">Fast preview from the 20 largest token accounts. This is not a complete holder count or full top-holder ranking. Full wallet aggregation is loading in the background.</p><div class="holder-tags">'+holders.map((h,i)=>'<div class="holder-tag"><span>#'+(i+1)+' <a href="https://solscan.io/account/'+encodeURIComponent(h.owner)+'" target="_blank" rel="noopener noreferrer">'+esc(h.owner.slice(0,5)+'…'+h.owner.slice(-5))+'</a></span><b>'+pctLabel(h.percent_of_supply)+'</b><small>'+esc(h.amount)+' tokens · sample</small></div>').join('')+'</div>';
}
function holderUiAmountClient(raw,decimals){
 const value=BigInt(raw||"0"),base=10n**BigInt(decimals),whole=value/base,fraction=(value%base).toString().padStart(decimals,"0").replace(/0+$/,"");
 return fraction?whole.toString()+"."+fraction:whole.toString();
}
function holderPercentClient(amount,supply){return supply>0n?Number(amount*100000n/supply)/1000:null}
async function loadCompleteHolderProfile(c,request,panel){
 const wallets=new Map();let supplyRaw=null,decimals=null,scannedAccounts=0,pages=0,programIndex=0,cursor=null;
 do{
  if(pages>=100)throw Error("Complete holder scan exceeded the 1,000,000-account safety limit. No partial totals are shown.");
  const url=HOLDER_PROFILE_API+"?token_address="+encodeURIComponent(c.mint)+"&mode=page&program="+programIndex+(cursor?"&cursor="+encodeURIComponent(cursor):"");
  const page=await get(url,30000);
  if(request!==holderRequest||selected?.mint!==c.mint)return null;
  if(page?.success!==true)throw Error(page?.detail||page?.error||"Holder page unavailable");
  if(Number.isInteger(page.program_index))programIndex=page.program_index;
  if(page.supply_amount){supplyRaw=page.supply_amount;decimals=page.decimals}
  scannedAccounts+=Number(page.account_count)||0;pages++;
  for(const holder of page.holders||[]){
   const amount=BigInt(holder.amount||"0");
   if(amount>0n)wallets.set(holder.owner,(wallets.get(holder.owner)||0n)+amount);
  }
  if(panel)panel.innerHTML='<div class="empty-note">Scanning complete on-chain holders… '+count(scannedAccounts)+' token accounts checked across '+pages+' pages. No partial totals are being presented.</div>';
  cursor=page.next_cursor||null;
 }while(cursor);
 if(!supplyRaw||!Number.isInteger(decimals))throw Error("Token supply unavailable after holder pagination");
 const supply=BigInt(supplyRaw),ranked=[...wallets.entries()].sort((a,b)=>a[1]===b[1]?0:a[1]>b[1]?-1:1),top10=ranked.slice(0,10).reduce((sum,item)=>sum+item[1],0n);
 return {success:true,mode:"full",complete:true,source:"Solana public RPC · complete paginated on-chain scan",coverage:"complete-visible-token-accounts",holder_count:wallets.size,top10_percent:holderPercentClient(top10,supply),scanned_accounts:scannedAccounts,decimals,top_holders:ranked.slice(0,20).map(([owner,amount])=>({owner,amount:holderUiAmountClient(amount.toString(),decimals),percent_of_supply:holderPercentClient(amount,supply)})),fetched_at:new Date().toISOString()};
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
 if(panel)panel.innerHTML='<div class="empty-note">Starting complete on-chain holder scan…</div>';
 try{
  const profile=await loadCompleteHolderProfile(c,request,panel);
  if(!profile||request!==holderRequest||selected?.mint!==c.mint)return;
  c.holders=profile.holder_count;
  try{localStorage.setItem('pokobot.holders.full.v1:'+c.mint,JSON.stringify(profile))}catch{}
  renderHolderProfile(profile);
 }catch(error){
  if(request===holderRequest&&selected?.mint===c.mint&&panel)panel.innerHTML='<div class="empty-note">'+esc(error.message||'Complete holder scan unavailable')+'. No estimated or partial totals are shown.</div>';
 }
}
function setLocalSort(scope,mode){
 const list=feedRows(mode);
 const host=scope==='standings'?$('#standingsRows'):$('#trendingRows');
 const nav=$('[data-sort-scope="'+scope+'"]');
 if(nav)nav.querySelectorAll('button[data-local-sort]').forEach(b=>b.classList.toggle('active',b.dataset.localSort===mode));
 renderList(host,list);
}
function setFeed(tab){const mode=tab.dataset.feedTab;activeFeed=mode;$$('[data-feed-tab]').forEach(x=>x.classList.toggle('active',x===tab));$('#feedTitle').textContent=mode==='New'?'New pairs':mode;renderFeed(mode)}
$('#coinRows').innerHTML='<div class="empty-note">Connecting to live Solana pools…</div>';$('#trendingRows').innerHTML='<div class="empty-note">Loading market activity…</div>';$('#standingsRows').innerHTML='<div class="empty-note">Loading movers…</div>';
readCache();document.addEventListener('click',e=>{const target=e.target instanceof Element?e.target:e.target?.parentElement;if(!target)return;const c=target.closest('[data-coin-mint]');if(c){e.preventDefault();const mint=c.dataset.coinMint;const byMint=coins.find(x=>String(x.mint)===String(mint));const index=Number(c.dataset.coinIndex);const coin=byMint||(Number.isInteger(index)?coins[index]:null);if(coin){try{showCoin(coin.mint)}catch(error){console.error('POKOBOT coin page failed to open',error);showScreen('detail');const title=$('#detailTitle');if(title)title.textContent=coin.name||coin.symbol||'Token';const symbol=$('#detailSymbol');if(symbol)symbol.textContent=(coin.symbol||'')+' · Solana';}}return}const s=target.closest('[data-screen]');if(s){e.preventDefault();showScreen(s.dataset.screen);return}const sort=target.closest('[data-local-sort]');if(sort){e.preventDefault();setLocalSort(sort.closest('[data-sort-scope]')?.dataset.sortScope,sort.dataset.localSort);return}const t=target.closest('[data-detail-tab]');if(t){e.preventDefault();$$('[data-detail-tab]').forEach(b=>b.classList.toggle('active',b===t));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!==t.dataset.detailTab);if(t.dataset.detailTab==='Holders'&&selected)loadHolderProfile(selected,'full');if(t.dataset.detailTab==='Callouts'&&selected)loadCallouts(selected)}} ,true);$$('[data-feed-tab]').forEach(b=>b.addEventListener('click',()=>setFeed(b)));$$('[data-range]').forEach(b=>b.addEventListener('click',()=>{$$('[data-range]').forEach(x=>x.classList.toggle('active',x===b));chartRange=b.dataset.range||b.textContent.trim().toLowerCase();if(selected)loadChart(selected,chartRange)}));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!=='Overview');
loadPools(true).then(()=>loadMarket(true));setInterval(()=>loadPools(),POLL_POOLS);setInterval(()=>loadMarket(),POLL_MARKET);chartTimer=setInterval(()=>{if(activeScreen==='detail'&&selected&&document.visibilityState==='visible'&&!chartBusy&&chartRange!=='1s')loadChart(selected,chartRange)},60000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){loadPools(true);loadMarket(true);if(activeScreen==='detail'&&selected&&!chartBusy)loadChart(selected,chartRange)}});
window.addEventListener('pagehide',()=>{if(cacheWriteTimer){clearTimeout(cacheWriteTimer);cacheWriteTimer=null;persistCache()}});
})();