(()=>{'use strict';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const API='https://api.dexscreener.com',GT='https://api.geckoterminal.com/api/v2';
const CACHE_KEY='pokobot.livefeed.v2',MAYHEM_KEY='pokobot.mayhem.mints.v1',POLL_MARKET=20000,POLL_POOLS=15000;
const excludedMayhemMints=loadMayhemMints();
const renderedSignatures=new WeakMap();
let cacheWriteTimer=null;
let coins=[],activeFeed='New',discoverSort='Trending',standingsSort='Movers',activeScreen='coins',selected=null,lastMarketAt=0,lastPoolsAt=0,marketBusy=false,poolsBusy=false,chartBusy=false,chartRequest=0,chartRange='1h',chartTimer=null,chartSocket=null,liveCandles=[],livePool=null,liveReconnectTimer=null,liveReconnectDelay=1000,liveHistoryAt=0,poolCache=[],newPoolCache=[],trendingPoolCache=[],migratedPoolCache=[],holderRequest=0,coinBriefRequest=0;
let solOnly=false,minLiq=0,minCap=0,searchQuery='',standingsBoard=[],standingsBusy=false,youngBudget=0,buySol=0.1,buyQuote=null,buyBusy=false,walletKey='',exitArm=null,exitBusy=false,exitHoldUntil=0;
const watch=loadWatch(),alerts=loadAlerts(),alertSeen=new Map();
let marketSocket=null,marketReconnectTimer=null,marketReconnectDelay=1000,marketStreamState='connecting',marketLastEventAt=0,marketSocketConnected=false,chartSubscribedPool=null;
const INTEL_API_BASE=(window.POKOBOT_API_BASE||'https://pokobot-intel.calebpoko12.workers.dev').replace(/\/$/,'');
const ON_PAGES=location.hostname.endsWith('github.io');
const HOLDER_PROFILE_API=INTEL_API_BASE+'/api/holder-profile';
const holderAvatarCache=new Map();
const holderAvatarInflight=new Map();
let calloutRequest=0;const calloutCache=new Map(),coinBriefCache=new Map();let perpsRequest=0,perpsTimer=null,perpsCache=null;
const SHRINE_STREAM_PROXY=window.POKOBOT_SHRINE_STREAM_URL||'wss://pokobot-intel.calebpoko12.workers.dev/api/shrine-stream';
const fmt=(n,d=2)=>{n=Number(n);if(!Number.isFinite(n))return '—';if(n>=1e9)return '$'+(n/1e9).toFixed(2)+'B';if(n>=1e6)return '$'+(n/1e6).toFixed(2)+'M';if(n>=1e3)return '$'+(n/1e3).toFixed(1)+'K';if(n>=1)return '$'+n.toFixed(d);if(n>0)return '$'+n.toPrecision(3);return '—'};
const pct=n=>n===null||n===undefined||n===''||!Number.isFinite(Number(n))?'—':(Number(n)>=0?'+':'')+Number(n).toFixed(1)+'%';
const count=n=>{n=Number(n);if(!Number.isFinite(n))return '—';if(n>=1e6)return (n/1e6).toFixed(1)+'M';if(n>=1e3)return (n/1e3).toFixed(1)+'K';return String(Math.round(n))};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ago=t=>{const n=Date.now()-new Date(t||0).getTime();if(!Number.isFinite(n)||n<0)return '—';if(n<60000)return Math.max(1,Math.floor(n/1000))+'s';if(n<3600000)return Math.floor(n/60000)+'m';if(n<86400000)return Math.floor(n/3600000)+'h';return Math.floor(n/86400000)+'d'};
async function get(url,timeout=9000){const c=new AbortController(),timer=setTimeout(()=>c.abort(),timeout);try{const r=await fetch(url,{signal:c.signal,cache:'default'});if(!r.ok)throw Error('HTTP '+r.status);return await r.json()}finally{clearTimeout(timer)}}
function mayhemFlag(record){if(!record||typeof record!=='object')return false;for(const [key,value] of Object.entries(record))if(/mayhem/i.test(key)&&(value===true||value===1||value==='true'||value==='1'))return true;return ['pool','platform','launchpad','mode','type'].some(key=>typeof record[key]==='string'&&/mayhem/i.test(record[key]))}
function isMayhemMode(coin){return coin?.isMayhemMode===true||mayhemFlag(coin)||mayhemFlag(coin?.raw)}
function loadMayhemMints(){try{const rows=JSON.parse(localStorage.getItem(MAYHEM_KEY)||'[]');return new Set(Array.isArray(rows)?rows.filter(mint=>typeof mint==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)):[])}catch{return new Set()}}
function saveMayhemMints(){try{localStorage.setItem(MAYHEM_KEY,JSON.stringify([...excludedMayhemMints]))}catch{}}
function withoutMayhem(rows){let changed=false;const visible=(Array.isArray(rows)?rows:[]).filter(coin=>{if(!coin?.mint)return false;const mint=String(coin.mint);if(isMayhemMode(coin)){if(!excludedMayhemMints.has(mint)){excludedMayhemMints.add(mint);changed=true}return false}return !excludedMayhemMints.has(mint)});if(changed)saveMayhemMints();return visible}
function purgeMayhemTokens(){const wasSelected=selected&&isMayhemMode(selected);coins=withoutMayhem(coins);newPoolCache=withoutMayhem(newPoolCache);trendingPoolCache=withoutMayhem(trendingPoolCache);migratedPoolCache=withoutMayhem(migratedPoolCache);poolCache=withoutMayhem(poolCache);standingsBoard=withoutMayhem(standingsBoard);if(wasSelected){selected=null;if(activeScreen==='detail')showScreen('coins')}}
function removeMayhemMint(mint){excludedMayhemMints.add(String(mint));saveMayhemMints();const keep=rows=>rows.filter(coin=>coin?.mint!==mint);coins=keep(coins);newPoolCache=keep(newPoolCache);trendingPoolCache=keep(trendingPoolCache);migratedPoolCache=keep(migratedPoolCache);poolCache=keep(poolCache);standingsBoard=keep(standingsBoard);if(selected?.mint===mint){selected=null;if(activeScreen==='detail')showScreen('coins')}writeCache();renderAll()}
function normalizePool(p,tokenMap={}){const a=p.attributes||{},rel=p.relationships||{},id=rel.base_token?.data?.id||'',mint=id.includes('_')?id.split('_').slice(1).join('_'):'',token=tokenMap[id]||tokenMap['solana_'+mint]||{},ta=token.attributes||{},num=v=>{const n=Number(v);return Number.isFinite(n)?n:0},change=Number(a.price_change_percentage?.h24);return {mint,pool:a.address||p.id?.split('_').slice(1).join('_')||'',name:ta.name||a.name?.split(' / ')[0]||'Unknown token',symbol:ta.symbol||'',price:num(a.base_token_price_usd),priceNative:num(a.base_token_price_native_currency),quoteSymbol:(a.name||'').split(' / ')[1]||'SOL',liquidity:num(a.reserve_in_usd),volume:num(a.volume_usd?.h24),change:Number.isFinite(change)?change:null,change1h:Number.isFinite(Number(a.price_change_percentage?.h1))?Number(a.price_change_percentage.h1):null,created:a.pool_created_at||a.created_at||null,source:'GeckoTerminal',image:ta.image_url||ta.image||null,marketCap:num(a.market_cap_usd),fdv:num(a.fdv_usd),txns:a.transactions?.h24||null,socials:[],description:typeof ta.description==='string'?ta.description:'',isMayhemMode:mayhemFlag(p)||mayhemFlag(a)||mayhemFlag(token)||mayhemFlag(ta)}}
function normalizeDex(p){return {mint:p.baseToken?.address,pool:p.pairAddress,marketUpdatedAt:Date.now(),name:p.baseToken?.name||p.baseToken?.symbol||'Unknown',symbol:p.baseToken?.symbol||'',price:Number(p.priceUsd)||0,priceNative:Number(p.priceNative)||0,quoteSymbol:p.quoteToken?.symbol||'',liquidity:Number(p.liquidity?.usd)||0,volume:Number(p.volume?.h24)||0,change:Number(p.priceChange?.h24),change1h:Number(p.priceChange?.h1),created:parseCreatedAt(p.pairCreatedAt??null),image:p.info?.imageUrl||null,marketCap:Number(p.marketCap)||0,fdv:Number(p.fdv)||0,txns:p.txns?.h24||null,dex:p.dexId,source:'DexScreener',url:p.url,socials:[...(p.info?.socials||[]),...(p.info?.websites||[])].filter(x=>x?.url).slice(0,4),isMayhemMode:mayhemFlag(p)||mayhemFlag(p.baseToken)}}
function readCache(){try{const c=JSON.parse(localStorage.getItem(CACHE_KEY)||'null');if(c?.coins?.length){const age=Date.now()-Number(c.at||0);coins=withoutMayhem(c.coins).slice(0,80);newPoolCache=withoutMayhem(c.newPools).slice(0,80);trendingPoolCache=withoutMayhem(c.trendingPools).slice(0,80);migratedPoolCache=withoutMayhem(c.migratedPools).slice(0,80);poolCache=[...newPoolCache,...trendingPoolCache,...migratedPoolCache].filter((x,i,a)=>a.findIndex(y=>y.mint===x.mint)===i);renderAll();status(age>300000?'Old cached market data · refreshing live':'Cached market data · refreshing live');}}catch{}}
function persistCache(){try{purgeMayhemTokens();localStorage.setItem(CACHE_KEY,JSON.stringify({at:Date.now(),coins:withoutMayhem(coins).slice(0,60),newPools:withoutMayhem(newPoolCache).slice(0,60),trendingPools:withoutMayhem(trendingPoolCache).slice(0,60),migratedPools:withoutMayhem(migratedPoolCache).slice(0,60)}))}catch{}}
function writeCache(){if(cacheWriteTimer)return;cacheWriteTimer=setTimeout(()=>{cacheWriteTimer=null;persistCache()},350)}
function status(s){const el=$('.feed-tools span');if(el)el.textContent='Solana · '+s;const market=$('#marketStatus');if(market)market.textContent=s}
function merge(list){const map=new Map();for(const c of [...withoutMayhem(list),...withoutMayhem(coins)]){if(!c?.mint)continue;const old=map.get(c.mint);if(!old){map.set(c.mint,{...c});continue}const merged={...old,...c,isMayhemMode:isMayhemMode(old)||isMayhemMode(c)};merged.marketUpdatedAt=Math.max(Number(old.marketUpdatedAt)||0,Number(c.marketUpdatedAt)||0)||null;for(const key of ['price','liquidity','volume','marketCap','marketCapSol','fdv','priceNative','vSol','devBuySol'])if(!(Number(c[key])>0)&&Number(old[key])>0)merged[key]=old[key];for(const key of ['change','change1h'])if(!Number.isFinite(Number(c[key])))merged[key]=old[key];for(const key of ['image','uri','deployer','pool','migrationPool','oldPool','url','quoteSymbol','dex','name','symbol','created','socials','txns','holders','holdersComplete','firstSeenAt'])if((c[key]==null||c[key]===''||(Array.isArray(c[key])&&!c[key].length))&&old[key]!=null)merged[key]=old[key];if(old.migrated||c.migrated){merged.migrated=true;merged.migrationPool=c.migrationPool||old.migrationPool||c.pool||old.pool||'';merged.pool=merged.migrationPool||merged.pool}const launchSources=['PumpPortal','PumpData','Shrine live launch stream','Shrine live migration stream'];if(launchSources.includes(old.source)&&!launchSources.includes(c.source))merged.source=old.source;if(c.source==='Shrine live migration stream'||c.source==='Shrine live launch stream')merged.source=c.source;map.set(c.mint,merged)}coins=[...map.values()].map(c=>{if(!c.raw)return c;const {raw,...rest}=c;return rest}).sort(newestFirst).slice(0,60);purgeMayhemTokens();writeCache();renderAll()}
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
  for(const pair of result.value){if(pair?.chainId!=='solana'||!pair.baseToken?.address)continue;const coin=normalizeDex(pair),profile=profileByMint.get(coin.mint);if(profile?.icon)coin.image=profile.icon;if(coin.mint&&!isMayhemMode(coin))fresh.push(coin)}
 }
 if(fresh.length){
  const byMint=new Map(newPoolCache.filter(c=>c?.mint).map(c=>[c.mint,c]));
  for(const c of fresh){const old=byMint.get(c.mint);byMint.set(c.mint,old?{...old,...c,pool:old.migrated?(old.migrationPool||old.pool||c.pool):(c.pool||old.pool),migrationPool:old.migrated?(old.migrationPool||old.pool||c.pool):old.migrationPool,oldPool:old.oldPool||c.oldPool,migrated:!!(old.migrated||c.migrated),source:old.migrated?'Shrine live migration stream':c.source,price:c.price||old.price,liquidity:c.liquidity||old.liquidity,image:c.image||old.image,marketCap:c.marketCap||old.marketCap,volume:c.volume||old.volume}:c)}
  newPoolCache=[...byMint.values()].sort((a,b)=>new Date(b.created||0)-new Date(a.created||0)).slice(0,80);merge(fresh)
 }
 return fresh.length;
}
function poolsFromResult(result){if(result.status!=='fulfilled'||!Array.isArray(result.value?.data))return [];const tokenMap=Object.fromEntries((result.value.included||[]).map(x=>[x.id,x]));return withoutMayhem(result.value.data.map(p=>normalizePool(p,tokenMap)).filter(x=>x.pool))}
function pumpDataRows(payload){if(Array.isArray(payload))return payload;if(Array.isArray(payload?.launches)){const columns=Array.isArray(payload.columns)?payload.columns:[],prices=Array.isArray(payload.prices)?payload.prices:[];return payload.launches.map((record,index)=>{const row=Array.isArray(record)&&columns.length?Object.fromEntries(columns.map((column,i)=>[column,record[i]])):record;if(!row||typeof row!=='object'||Array.isArray(row))return null;const price=prices[index];return Array.isArray(price)?{...row,market_cap_sol_now:price[0]??row.market_cap_sol_now,market_cap_usd_now:price[1]??row.market_cap_usd_now,price_sol:price[2]??row.price_sol,venue_now:price[3]??row.venue_now,curve_progress:price[4]??row.curve_progress}:row}).filter(Boolean)}if(Array.isArray(payload?.new)||Array.isArray(payload?.hot))return [...(payload.new||[]),...(payload.hot||[])];for(const key of ['events','coins','tokens','data','results','items'])if(Array.isArray(payload?.[key]))return payload[key];return []}
function parseCreatedAt(value){if(value==null||value==='')return null;const numeric=typeof value==='number'||(/^\d{9,13}$/.test(String(value).trim()))?Number(value):NaN;const date=Number.isFinite(numeric)?new Date(numeric<1e12?numeric*1000:numeric):new Date(value);return Number.isNaN(date.getTime())?null:date.toISOString()}
function newestFirst(a,b){const at=Date.parse(a?.created||'');const bt=Date.parse(b?.created||'');const av=Number.isFinite(at)?at:(Number(a?.firstSeenAt)||-Infinity),bv=Number.isFinite(bt)?bt:(Number(b?.firstSeenAt)||-Infinity);return bv-av}
function normalizePumpData(row){
 const mint=row?.mint||row?.token_mint||row?.address||row?.ca;
 if(!mint||!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(String(mint)))return null;
 const n=(...values)=>{for(const value of values){const x=Number(value);if(value!=null&&value!==''&&Number.isFinite(x))return x}return 0};
 const optional=value=>value==null||value===''?null:n(value);
 const created=parseCreatedAt(row.created_at||row.created||row.timestamp||row.block_time||row.launch_time||null);
 const buyersInWindow=Array.isArray(row.buyers_in_window)?row.buyers_in_window.length:optional(row.buyers_in_window);
 return {
  mint:String(mint),pool:row.pool||row.pool_address||row.pair_address||row.pair?.address||'',
  firstSeenAt:Number(row.first_seen_at||row.firstSeenAt)||Date.now(),
  name:row.name||row.token_name||row.symbol||'Unknown token',symbol:row.symbol||row.ticker||'',
  price:n(row.price_usd,row.price),priceNative:n(row.price_sol,row.price_native),quoteSymbol:row.price_sol!=null?'SOL':'',
  liquidity:n(row.liquidity_usd,row.liquidity),volume:n(row.volume_24h_usd,row.volume_24h,row.volume_usd),
  change:n(row.change_24h_pct,row.price_change_24h,row.change_24h)||null,created,source:'PumpData',
  image:row.image_url||row.image||row.icon||null,
  marketCap:n(row.market_cap_usd_now,row.market_cap_usd,row.market_cap,row.mcap_usd),
  marketCapSol:n(row.market_cap_sol_now,row.market_cap_sol),curveProgress:optional(row.curve_progress),
  migrated:!!row.migrated_at||row.migrated===true,
  netSol:optional(row.net_sol),netSol1h:optional(row.net_sol_1h),buySol:optional(row.buy_sol),sellSol:optional(row.sell_sol),
  buyersInWindow,tradesInWindow:n(row.trades),largestBuySol:optional(row.largest_buy_sol),
  earlyConcentrationShare:optional(row.early_concentration_share),dustShare:optional(row.dust_share),
  graduated:row.graduated===true,fdv:n(row.fdv_usd,row.fdv),
  txns:{buys:n(row.buys_24h,row.buys),sells:n(row.sells_24h,row.sells)},
  deployer:row.deployer?.address||row.deployer||row.creator||null,
  buyersFirst10s:optional(row.buyers_first_10s),bundleSupplyShare:optional(row.bundle_supply_share),
  deployerLaunchesBefore:n(row.deployer_launches_before),deployerGraduationsBefore:n(row.deployer_graduations_before),
  deployerGapSeconds:optional(row.deployer_gap_s),deployerLaunchesLastDay:n(row.deployer_launches_last_day),isMayhemMode:mayhemFlag(row),raw:row
 };
}
function normalizePumpDataMigration(row){
 const mint=String(row?.mint||row?.token_mint||row?.address||row?.ca||'');
 if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint))return null;
 const migrationPool=String(row?.pool||row?.new_pool||row?.migration_pool||row?.pair_address||row?.pair?.address||row?.raydium_pool||'');
 if(!migrationPool||!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(migrationPool))return null;
 const base=normalizePumpData({...row,mint,pool:migrationPool});
 if(!base)return null;
 return {...base,pool:migrationPool,migrationPool,oldPool:String(row?.old_pool||row?.pump_pool||''),migrated:true,source:'PumpData migration',dex:'pump/raydium',firstSeenAt:Number(row?.at||row?.timestamp||Date.now())||Date.now(),created:parseCreatedAt(row?.created_at||row?.created||row?.timestamp||null)||base.created};
}
let pumpDataBusy=null,lastPumpDataAt=0;
async function loadPumpDataFallback(){
 if(pumpDataBusy)return pumpDataBusy;
 if(Date.now()-lastPumpDataAt<30000)return {launches:0,trending:0,cached:true};
 lastPumpDataAt=Date.now();
 pumpDataBusy=(async()=>{
  const [launchResult,trendResult,eventResult]=await Promise.allSettled([
   get(INTEL_API_BASE+'/api/free/pumpdata/launches',9000),
   get(INTEL_API_BASE+'/api/free/pumpdata/trending?window=6h',9000),
   get(INTEL_API_BASE+'/api/free/pumpdata/events?kinds=graduation,migration',9000)
  ]);
  const launches=launchResult.status==='fulfilled'&&launchResult.value?.ok?pumpDataRows(launchResult.value.data):[],trends=trendResult.status==='fulfilled'&&trendResult.value?.ok?pumpDataRows(trendResult.value.data):[];
  const eventRows=eventResult.status==='fulfilled'&&eventResult.value?.ok?pumpDataRows(eventResult.value.data):[];
  const freshLaunches=withoutMayhem(launches.map(normalizePumpData)),freshTrends=withoutMayhem(trends.map(normalizePumpData));
  const freshMigrations=withoutMayhem(eventRows.map(row=>normalizePumpDataMigration({...row,migrated:true})));
  const mergeByMint=(existing,incoming)=>{const byMint=new Map(withoutMayhem(existing).map(c=>[c.mint,c]));for(const c of withoutMayhem(incoming)){const old=byMint.get(c.mint);byMint.set(c.mint,old?{...old,...c,isMayhemMode:isMayhemMode(old)||isMayhemMode(c),pool:old.migrated?(old.migrationPool||old.pool||c.pool):(c.pool||old.pool),migrationPool:old.migrated?(old.migrationPool||old.pool||c.pool):old.migrationPool,oldPool:old.oldPool||c.oldPool,migrated:!!(old.migrated||c.migrated),source:old.migrated?'Shrine live migration stream':c.source,price:c.price||old.price,liquidity:c.liquidity||old.liquidity,image:c.image||old.image,marketCap:c.marketCap||old.marketCap,volume:c.volume||old.volume,firstSeenAt:old.firstSeenAt||c.firstSeenAt}:c)}return [...byMint.values()].sort((a,b)=>new Date(b.created||0)-new Date(a.created||0)).slice(0,80)};
  if(freshLaunches.length)newPoolCache=mergeByMint(newPoolCache,freshLaunches);
  if(freshTrends.length)trendingPoolCache=mergeByMint(trendingPoolCache,freshTrends);
  if(freshMigrations.length){
   const byMint=new Map(migratedPoolCache.map(c=>[c.mint,c]));
   for(const c of freshMigrations){const old=byMint.get(c.mint);byMint.set(c.mint,old?{...old,...c,pool:c.migrationPool||c.pool,migrationPool:c.migrationPool||old.migrationPool,migrated:true}:c)}
   migratedPoolCache=[...byMint.values()].sort(newestFirst).slice(0,80);
  }
  purgeMayhemTokens();
  const combined=[...freshLaunches,...freshTrends,...freshMigrations];
  if(combined.length){poolCache=[...newPoolCache,...trendingPoolCache].filter((x,i,a)=>a.findIndex(y=>y.mint===x.mint)===i);merge(combined);renderAll()}
  return {launches:freshLaunches.length,trending:freshTrends.length,migrated:freshMigrations.length};
 })();
 try{return await pumpDataBusy}finally{pumpDataBusy=null}
}
async function loadPools(force=false){
 if(document.visibilityState==='hidden'||poolsBusy||(!force&&Date.now()-lastPoolsAt<POLL_POOLS))return;
 poolsBusy=true;
 try{
  let freshNew=[],freshTrending=[],feedStale=false;
  const keep=rows=>withoutMayhem(rows).filter(c=>c.pool);
  try{
   const local=ON_PAGES?await get(INTEL_API_BASE+'/api/market-feed',8000):await get('/api/live-feed',8000);
   if(local?.ok){freshNew=keep(local.newPairs);freshTrending=keep(local.trending);feedStale=local.stale===true}
  }catch(_){}
  /* Resolve each feed independently: a healthy trending response must not suppress new-pair discovery. */
  const needNew=!freshNew.length,needTrending=!freshTrending.length;
  if(needNew||needTrending){
   const requests=[];
   if(needNew)requests.push(get(GT+'/networks/solana/new_pools?page=1&include=base_token'));
   if(needTrending)requests.push(get(GT+'/networks/solana/trending_pools?page=1&include=base_token'));
   const results=await Promise.allSettled(requests);let at=0;
   if(needNew){freshNew=poolsFromResult(results[at++]);}
   if(needTrending){freshTrending=poolsFromResult(results[at++]);}
   if(results.some(x=>x.status==='fulfilled'))feedStale=false;
  }
  const liveLaunches=withoutMayhem(newPoolCache).filter(c=>['PumpPortal','PumpData','Shrine live launch stream','Shrine live migration stream'].includes(c.source));
  if(freshNew.length){
   const byMint=new Map();
   for(const c of [...freshNew,...liveLaunches]){const old=byMint.get(c.mint);const merged=old?{...old,...c,pool:c.pool||old.pool,created:c.created||old.created,image:c.image||old.image,firstSeenAt:old.firstSeenAt||c.firstSeenAt}:c;if(old?.migrated||c.migrated){merged.migrated=true;merged.source='Shrine live migration stream';merged.migrationPool=old?.migrationPool||c.migrationPool||old?.pool||c.pool||'';merged.oldPool=old?.oldPool||c.oldPool||'';merged.pool=merged.migrationPool||old?.pool||merged.pool}byMint.set(c.mint,merged)}
   newPoolCache=withoutMayhem([...byMint.values()]).sort(newestFirst).slice(0,80);
  }
  if(freshTrending.length)trendingPoolCache=withoutMayhem(freshTrending);
  poolCache=[...newPoolCache,...trendingPoolCache].filter((x,i,a)=>a.findIndex(y=>y.mint===x.mint)===i);
  if(poolCache.length)merge(poolCache);
  const pump=await loadPumpDataFallback();
  if(!newPoolCache.length){
   status('New-pair index unavailable · checking DexScreener');
   const fallbackCount=await loadDexFallback();
   if(!fallbackCount&&!newPoolCache.length&&!pump.launches)throw Error('No verified Solana launches returned by GeckoTerminal, DexScreener or PumpData');
  }
  if(newPoolCache.length){
   status((feedStale?'Cached feed · ':'New pairs · ')+newPoolCache.length+' tokens · '+new Date().toLocaleTimeString());
   renderAll();
  }else{status('New-pair feed unavailable · retrying');renderAll()}
  if(!trendingPoolCache.length&&pump.trending)status('PumpData trending feed · '+pump.trending+' tokens');
 }catch(error){status('Discovery providers delayed · cached data shown');renderAll()}
 finally{lastPoolsAt=Date.now();poolsBusy=false}
}
async function loadMarket(force=false){if(document.visibilityState==='hidden'||marketBusy||(!force&&Date.now()-lastMarketAt<POLL_MARKET))return;const addresses=[...new Set([...coins,...poolCache].map(c=>c.mint).filter(Boolean))].slice(0,60);if(!addresses.length){await loadPools(true);return}marketBusy=true;try{const chunks=[];for(let i=0;i<addresses.length;i+=30)chunks.push(addresses.slice(i,i+30));const results=await Promise.allSettled(chunks.map(a=>get(ON_PAGES?API+'/tokens/v1/solana/'+a.join(','):'/api/dex-tokens?mints='+encodeURIComponent(a.join(',')))));const fresh=[];for(const r of results)if(r.status==='fulfilled'&&Array.isArray(r.value))fresh.push(...r.value.map(normalizeDex));if(fresh.length)merge(fresh);lastMarketAt=Date.now();status('Live market refresh · '+new Date().toLocaleTimeString())}catch(e){status('Market refresh delayed · cached data shown')}finally{marketBusy=false}}
function tokenImageMarkup(c,detail=false){const fallback=esc((c.symbol||c.name||'?').slice(0,2).toUpperCase()),direct=typeof c.image==='string'&&c.image.startsWith('https://')&&c.image.length<500?c.image:'',params=new URLSearchParams({mint:c.mint||'',symbol:(c.symbol||c.name||'?').slice(0,12)});if(direct)params.set('source',direct);const proxy=INTEL_API_BASE+'/api/token-image?'+params.toString();const src=proxy;return '<span class="ph">'+fallback+'</span><img data-token-image="1" data-mint="'+esc(c.mint||'')+'" data-fallback-text="'+fallback+'" data-proxy-src="'+esc(proxy)+'" data-image-status="proxied" src="'+esc(src)+'" alt="" decoding="async" referrerpolicy="no-referrer"'+(detail?' style="width:100%;height:100%;object-fit:cover;border-radius:10px"':'')+'>'}
document.addEventListener('error',function(e){const img=e.target;if(!(img instanceof HTMLImageElement)||!img.hasAttribute('data-token-image'))return;if(!img.dataset.fallback){const mint=img.dataset.mint||'';img.dataset.fallback='1';img.src=img.dataset.proxySrc||'/api/token-image?mint='+encodeURIComponent(img.dataset.mint)+'&symbol='+encodeURIComponent(img.dataset.fallbackText||'?');return}if(img.dataset.fallback==='1'){img.dataset.fallback='2';const label=(img.dataset.fallbackText||'?').replace(/[^A-Z0-9]/gi,'').slice(0,3)||'?';const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="24" fill="#171717"/><text x="64" y="75" text-anchor="middle" font-family="Arial,sans-serif" font-size="42" font-weight="700" fill="#b7b7b7">'+label+'</text></svg>';img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);return}const holder=img.parentElement;if(holder){holder.textContent=img.dataset.fallbackText||'?';holder.setAttribute('aria-label','Token image unavailable')}} ,true);
let solUsd=60;
function usdCap(c){const mc=Number(c?.marketCap);if(mc>0)return mc;const px=Number(c?.price);if(px>0&&(c?.dex==='pump'||c?.source==='PumpPortal'||String(c?.mint||'').endsWith('pump')))return px*1e9;const sol=Number(c?.marketCapSol);if(sol>0&&solUsd>0)return sol*solUsd;const fdv=Number(c?.fdv);if(!(fdv>0))return 0;const age=Date.now()-new Date(c?.created||0).getTime();if(age>=0&&age<6*3600000&&fdv>2e6)return 0;return fdv}
function capText(c){const usd=usdCap(c);if(usd>0)return fmt(usd);return '—'}
function capMarkup(c){const age=Date.now()-new Date(c?.created||0).getTime(),move=Number.isFinite(Number(c?.change))?Number(c.change):Number(c?.change1h),show=Number.isFinite(move)&&Math.abs(move)>=0.05&&Math.abs(move)<120&&!(age>=0&&age<45*60*1000),pill=show?'<span class="pump-chg '+(move>=0?'up':'down')+'">'+(move>=0?'↑ ':'↓ ')+Math.abs(move).toFixed(1)+'%</span>':'';return '<b class="pump-mc">'+capText(c)+'</b>'+pill}
function riskNote(c){const liq=Number(c?.liquidity),cap=usdCap(c),buys=Number(c?.txns?.buys)||0,sells=Number(c?.txns?.sells)||0,total=buys+sells,parts=[];if(liq>0&&cap>0&&liq/cap<0.05)parts.push('Thin liquidity');if(total>=8){const share=Math.round(buys/total*100);if(share>=80||share<=25)parts.push(share+'% buys')}if(c?.mintAuthKnown&&c.mintAuthority)parts.push('Mint authority on');if(c?.mintAuthKnown&&c.freezeAuthority)parts.push('Freeze on');if(Number(c?.transferFeeBps)>0)parts.push('Transfer fee '+Number(c.transferFeeBps)+' bps');if(Number(c?.top10Pct)>=25)parts.push('Top 10 '+Math.round(Number(c.top10Pct))+'%');if(Number(c?.devPct)>=5)parts.push('Dev holds '+Math.round(Number(c.devPct))+'%');if(Number(c?.bundlerPct)>=10)parts.push('Bundlers '+Math.round(Number(c.bundlerPct))+'%');if(Number(c?.devBuySol)>=2)parts.push('Dev bought '+Number(c.devBuySol).toFixed(1)+' SOL at launch');const sym=String(c?.symbol||'').trim().toLowerCase();if(sym.length>1){const n=coins.filter(x=>x.mint!==c.mint&&String(x.symbol||'').trim().toLowerCase()===sym).length;if(n)parts.push('Same ticker ×'+(n+1))}return parts.join(' · ')}
function curvePct(c){const vSol=Number(c?.vSol);if(Number.isFinite(vSol)&&vSol>=29)return Math.max(0,Math.min(100,(vSol-30)/85.005*100));const mc=Number(c?.marketCapSol);if(!(Number.isFinite(mc)&&mc>=27&&mc<450))return null;return Math.max(0,Math.min(100,(Math.sqrt(mc*32.19)-30)/85.005*100))}
function coinHtml(c,i,mode){const age=ago(c.created),image=tokenImageMarkup(c),sub=(c.symbol?esc(c.symbol):'')+(age&&age!=='—'? ' <em>'+esc(age)+'</em>':'')+(c.socials||[]).slice(0,2).map(s=>' <i class="soc">'+(s.type==='twitter'?'X':'W')+'</i>').join(''),tx=c.txns||{},buys=Number(tx.buys)||0,sells=Number(tx.sells)||0,total=buys+sells,vol=Number(c.volume),mc=capText(c),move=mode==='Movers'&&Number.isFinite(Number(c.change1h))?Number(c.change1h):null,pctN=n=>!Number.isFinite(Number(n))?'':(Math.abs(Number(n))<0.5?'0':String(Math.round(Number(n))))+'%';const extra=[];if(Number(c.holders)>0&&c.holdersComplete===true)extra.push('<span>'+count(c.holders)+'</span>');else if(Number(c.holders)>0)extra.push('<span>~'+count(c.holders)+'</span>');if(Number.isFinite(c.devPct))extra.push('<span>dev '+pctN(c.devPct)+'</span>');if(Number.isFinite(c.bundlerPct))extra.push('<span>bund '+pctN(c.bundlerPct)+'</span>');if(Number.isFinite(c.top10Pct))extra.push('<span class="'+(c.top10Pct>=25?'bad':'')+'">top '+pctN(c.top10Pct)+'</span>');const metrics=(vol>0?'<span class="kv"><i>V</i>'+fmt(vol)+'</span>':'')+(mc!=='—'? '<span class="kv"><i>MC</i>'+mc+'</span>':'');const fee=Number(c.fees)>0?'<span class="kv"><i>F</i>'+(c.fees>=1000?fmt(c.fees):Number(c.fees).toFixed(c.fees>=100?0:1))+'</span>':'';const bar=total>0?'<span class="split"><i style="width:'+(buys/total*100).toFixed(1)+'%"></i></span>':'';const txLine=total>0?'<span class="tx">TX '+count(total)+'</span>':'';const moveHtml=move!=null?'<span class="coin-move '+(move>=0?'positive':'negative')+'">'+pct(move)+'</span>':'';const curve=curvePct(c),curveHtml=curve==null?'':'<span class="row-curve" title="Bonding curve"><i style="width:'+curve.toFixed(1)+'%"></i></span>';const star='<span class="star'+(watch.has(c.mint)?' on':'')+'" data-watch="'+esc(c.mint)+'" role="button" aria-label="Save coin">'+(watch.has(c.mint)?'★':'☆')+'</span>';return '<button type="button" class="coin-row" data-coin-mint="'+esc(c.mint)+'" data-coin-index="'+i+'"><span class="coin-main"><span class="coin-image">'+image+'</span><span class="coin-meta"><b class="coin-name">'+esc(c.name)+'</b><span class="coin-sub">'+sub+'</span>'+(extra.length?'<span class="extras">'+extra.join('')+'</span>':'')+curveHtml+'</span></span><span class="coin-side">'+star+'<span class="metrics">'+metrics+'</span>'+fee+bar+txLine+moveHtml+'</span></button>'}
function renderList(el,arr,mode){
 if(!el)return;
 const signature=JSON.stringify([mode,solOnly,minLiq,minCap,searchQuery,arr.map(c=>[c.mint,c.name,c.symbol,c.price,c.marketCap,c.marketCapSol,c.vSol,c.image,c.created,c.change,c.change1h,c.netSol,c.buyersInWindow,c.tradesInWindow,c.holders,c.holdersSample,c.devPct,c.bundlerPct,c.top10Pct,c.fees,c.txns&&c.txns.buys,c.socials&&c.socials.length,watch.has(c.mint),c.mintAuthority,c.freezeAuthority,c.transferFeeBps])]);
 if(renderedSignatures.get(el)===signature)return;
 const empty={Watch:'No saved coins yet. Tap the star on a row.','Recently launched':'Nothing launched in the last day is in this feed yet.',Migrated:'No verified migrations are available in the current provider window.'}[mode]||'Waiting for verified Solana pools…';
 el.innerHTML=arr.length?arr.map(c=>coinHtml(c,coins.indexOf(c),mode)).join(''):'<div class="empty-note">'+empty+'</div>';
 renderedSignatures.set(el,signature);
 if(el.id==='coinRows')reportTab('Coins',arr.length>0,arr.length?arr.length+' coins on this list':'the coin list is empty');
 else if(el.id==='trendingRows')reportTab('Discover',arr.length>0,arr.length?arr.length+' trending':'discover list is empty');
 else if(el.id==='standingsRows')reportTab('Standings',arr.length>0,arr.length?arr.length+' ranked':'rankings are empty');
}
function coinAge(c){const n=Date.now()-new Date(c?.created||0).getTime();return Number.isFinite(n)&&n>=0?n:Infinity}
function passesDesk(c){if(!c?.mint)return false;if(solOnly){const q=String(c.quoteSymbol||'').toUpperCase();const pump=c.dex==='pump'||c.source==='PumpPortal'||c.source==='PumpData'||String(c.mint).endsWith('pump');if(q&&q!=='SOL'&&q!=='WSOL'&&!pump)return false}if(minLiq>0&&Number(c.liquidity)>0&&Number(c.liquidity)<minLiq)return false;if(minCap>0&&usdCap(c)>0&&usdCap(c)<minCap)return false;if(searchQuery){const q=searchQuery.toLowerCase();if(!((c.name||'')+' '+(c.symbol||'')+' '+(c.mint||'')).toLowerCase().includes(q))return false}return true}
function sortByMode(rows,mode){if(mode==='Trending')rows.sort((a,b)=>{const rank=c=>c.netSol!=null&&Number.isFinite(Number(c.netSol))?Number(c.netSol):Number(c.volume)||0;return rank(b)-rank(a)});else if(mode==='Standings')rows.sort((a,b)=>(b.volume||0)-(a.volume||0));else if(mode==='Movers')rows.sort((a,b)=>{const move=c=>Number.isFinite(c.change1h)?c.change1h:(c.change??-Infinity);return move(b)-move(a)});else if(mode==='Most holders')rows.sort((a,b)=>{const rank=c=>c.holdersComplete===true&&Number.isFinite(Number(c.holders))?Number(c.holders):-1;const av=rank(a),bv=rank(b);if(av<0&&bv<0)return newestFirst(a,b);return bv-av});else if(mode==='Recently launched')rows.sort(newestFirst);else rows.sort(newestFirst);return rows}
function feedRows(mode=activeFeed){let rows;if(mode==='Watch')rows=withoutMayhem(coins).filter(c=>watch.has(c.mint));else if(mode==='New')rows=withoutMayhem(newPoolCache).map(x=>coins.find(c=>c.mint===x.mint)||x);else if(mode==='Trending')rows=withoutMayhem(trendingPoolCache).map(x=>coins.find(c=>c.mint===x.mint)||x);else if(mode==='Migrated')rows=withoutMayhem(migratedPoolCache).map(x=>coins.find(c=>c.mint===x.mint)||x);else rows=withoutMayhem(coins);rows=rows.filter(passesDesk);if(mode==='New'){const fresh=rows.filter(c=>{const age=coinAge(c),launch=['PumpPortal','PumpData','Shrine live launch stream'].includes(c.source),observed=Number(c.firstSeenAt),observedAge=Number.isFinite(observed)?Date.now()-observed:Infinity;return !c.migrated&&c.source!=='Shrine live migration stream'&&(age<45*60*1000||(launch&&Number.isFinite(observedAge)&&observedAge>=0&&observedAge<45*60*1000))});return fresh.sort(newestFirst)}if(mode==='Recently launched'){const day=rows.filter(c=>coinAge(c)<24*3600000);return sortByMode((day.length?day:rows).slice(),'Recently launched')}return sortByMode(rows.slice(),mode)}
function standingsList(){const source=withoutMayhem(standingsBoard.length?standingsBoard:coins).map(x=>coins.find(c=>c.mint===x.mint)||x).filter(passesDesk);return sortByMode(source.slice(),standingsSort).slice(0,40)}
function renderFeed(mode=activeFeed){renderList($('#coinRows'),feedRows(mode),mode)}
const tabHealth={},tabJobs={Coins:'coin list',Discover:'trending list',Standings:'rankings',Perps:'perps feed',Holders:'holder snapshot',About:'token record',Intel:'evidence brief',Pairs:'pair list'};
function activeTabName(){if(activeScreen==='detail')return document.querySelector('[data-detail-tab].active')?.dataset.detailTab||'Holders';return {coins:'Coins',trending:'Discover',standings:'Standings',perps:'Perps'}[activeScreen]||'Coins'}
function paintTabReport(){const el=$('#tabReport');if(!el)return;const name=activeTabName(),row=tabHealth[name],job=tabJobs[name]||name;if(!row){el.className='tab-report';el.textContent=name+' · '+job+' · not checked yet';return}el.className='tab-report '+(row.ok?'ok':'down');el.textContent=name+' · '+(row.ok?'working':'problem')+' · '+row.text}
function markTab(name){const panel=$('[data-detail-panel="'+name+'"]');if(!panel||!selected?.mint)return;panel.dataset.forMint=selected.mint;panel.dataset.forAt=String(Date.now())}
function tabFresh(name,ms){const panel=$('[data-detail-panel="'+name+'"]');return !!(panel&&selected?.mint&&panel.dataset.forMint===selected.mint&&Date.now()-Number(panel.dataset.forAt||0)<ms)}
const tabRetried=new Set();
function retryTab(name){const key=name+'|'+(selected?.mint||activeScreen||'');if(tabRetried.has(key))return;tabRetried.add(key);setTimeout(()=>{if(name==='Holders'&&selected)loadHolderProfile(selected,'quick');else if(name==='About'&&selected)loadTokenAbout(selected);else if(name==='Intel'&&selected)loadCoinBrief(selected);else if(name==='Pairs'&&selected)loadTokenPairs(selected);else if(name==='Perps')loadPerps(true);else if(name==='Coins'||name==='Discover')loadPools(true);else if(name==='Standings')loadStandingsBoard()},1400)}
function reportTab(name,ok,text){tabHealth[name]={ok:!!ok,text:String(text||'').slice(0,140)};if(name===activeTabName())paintTabReport();if(ok)markTab(name);else retryTab(name)}
function renderAll(){if(activeScreen==='coins'||activeScreen==='detail')renderFeed();if(activeScreen==='trending')renderList($('#trendingRows'),feedRows(discoverSort),discoverSort);if(activeScreen==='standings')renderList($('#standingsRows'),standingsList(),standingsSort);if(activeScreen==='callouts')renderList($('#calloutCoinRows'),feedRows('New').slice(0,12),'New');if(activeScreen==='coins'||activeScreen==='detail')renderPairTape();if(selected&&activeScreen==='detail'){const fresh=coins.find(c=>c.mint===selected.mint);if(fresh){selected=fresh;renderCoinStats(fresh);const cap=document.querySelector('.detail-cap');if(cap)cap.innerHTML=capMarkup(fresh)}}}
function renderPairTape(){const host=$('#pairTape');if(!host)return;const rows=coins.filter(c=>c&&c.mint).slice(0,14);host.innerHTML=rows.length?rows.map(c=>'<button type="button" class="pair-tick" data-coin-mint="'+esc(c.mint)+'"><b>'+esc(c.symbol||c.name||'NEW')+'</b><span>'+capText(c)+'</span></button>').join(''):''}
function showScreen(id){activeScreen=id;document.body.classList.toggle('token-open',id==='detail');if(id!=='detail')closeShrineStream();$$('.screen').forEach(s=>s.classList.toggle('active',s.id===id+'Screen'));$$('.bottom-nav button').forEach(b=>b.classList.toggle('active',b.dataset.screen===id));$$('.launch-rail [data-screen]').forEach(b=>b.classList.toggle('active',b.dataset.screen===id));$$('.market-switch button').forEach(b=>b.classList.toggle('active',id==='perps'?b.dataset.screen==='perps':b.dataset.screen==='coins'));if(id==='callouts')loadCallouts(selected);if(id==='standings')loadStandingsBoard();if(id==='perps'){loadPerps();if(!perpsTimer)perpsTimer=setInterval(()=>loadPerps(true),60000)}else if(perpsTimer){clearInterval(perpsTimer);perpsTimer=null}if(id==='coins')renderFeed();else if(id==='trending')renderList($('#trendingRows'),feedRows(discoverSort),discoverSort);else if(id==='standings')renderList($('#standingsRows'),standingsList(),standingsSort);else if(id==='callouts')renderList($('#calloutCoinRows'),feedRows('New').slice(0,12),'New');paintTabReport()}
function renderCoinStats(c){
 const host=$('#detailStatsData');if(!host||!c)return;
 const tx=c.txns||{},buys=Number(tx.buys)||0,sells=Number(tx.sells)||0,total=buys+sells,change=Number(c.change);
 const cell=(k,v,cls)=>'<div><span>'+k+'</span><b'+(cls?' class="'+cls+'"':'')+'>'+v+'</b></div>';
 const cells=[];
 if(Number(c.price)>0)cells.push(cell('Price',fmt(c.price)));
 if(Number.isFinite(Number(c.change1h)))cells.push(cell('1h',pct(Number(c.change1h)),Number(c.change1h)>=0?'positive':'negative'));
 if(Number.isFinite(change)&&!(change===0&&!Number(c.volume)))cells.push(cell('24h',pct(change),change>=0?'positive':'negative'));
 if(Number(c.volume)>0)cells.push(cell('Volume',fmt(c.volume)));
 if(Number(c.liquidity)>0)cells.push(cell('Liquidity',fmt(c.liquidity)));
 if(total)cells.push(cell('Txns',count(total)));
 if(Number(c.holders)>0)cells.push(cell('Holders',count(c.holders)));
 if(Number.isFinite(Number(c.top10Pct)))cells.push(cell('Top 10',pctLabel(c.top10Pct)));
 const curve=curvePct(c);
 host.innerHTML=(cells.length?'<div class="tape">'+cells.join('')+'</div>':'')+(curve==null?'':'<p class="curve-note"><span class="coin-curve"><i style="width:'+curve.toFixed(1)+'%"></i></span><b>Curve '+curve.toFixed(0)+'%</b></p>')+(total?'<div class="buy-sell"><div class="bar"><i style="width:'+(buys/total*100).toFixed(1)+'%"></i><i style="width:'+(sells/total*100).toFixed(1)+'%"></i></div></div>':'');
 paintChartRisk(c);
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
function renderPumpRecord(body){
 if(!body)return '';
 if(body.ok!==true)return '<div class="integration-state"><b>Pump record unavailable</b><p>'+esc(body.error||'PumpData did not return this mint.')+'</p></div>';
 const data=body.data||{},lines=Array.isArray(data.answer)?data.answer.slice(0,6):[],flags=Array.isArray(data.flags)?data.flags.map(f=>typeof f==='string'?f:(f&&(f.name||f.rule||f.id))||'').filter(Boolean).slice(0,8):[],say=data.rules_say?String(data.rules_say):'';
 return '<div class="callout-section-head"><b>Pump record</b><strong>'+esc(say||'keyed')+'</strong></div>'+lines.map(line=>'<p>'+esc(String(line))+'</p>').join('')+(flags.length?'<p class="muted">Flags: '+esc(flags.join(', '))+'</p>':'');
}
function renderCalloutMarkup(c,health,pump,x,pumpRecord){
 const pumpConfigured=health?.pumpCalloutsConfigured===true,xConfigured=health?.xConfigured===true;
 let pumpHtml='';
 if(!pumpConfigured)pumpHtml='';
 else if(!pump?.ok)pumpHtml='<div class="integration-state"><b>Pump.fun callouts request failed</b><p>'+esc(pump?.error||'The provider did not return verified callout data.')+'</p></div>';
 else{
  const data=pump.data||{},items=Array.isArray(data)?data:Array.isArray(data.data)?data.data:Array.isArray(data.callouts)?data.callouts:Array.isArray(data.items)?data.items:Array.isArray(data.results)?data.results:[];
  const declared=Number(data?.count??data?.total??data?.total_count),calloutCount=Number.isFinite(declared)?count(declared):items.length?count(items.length):'Not supplied';
  pumpHtml='<div class="callout-section-head"><b>Official Pump.fun callouts</b><strong>'+esc(calloutCount)+'</strong></div>'+(items.length?renderCalloutItems(items):'<p class="muted">'+(calloutCount==='Not supplied'?'Pump.fun returned a response without a recognized callout list or count.':'No callouts were returned for this token.')+'</p>');
 }
 let xHtml='';
 if(!xConfigured)xHtml='';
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
 return '<div class="callout-token-head"><b>'+esc(c.name||c.symbol||c.mint)+'</b><small>'+esc(c.symbol||c.mint)+'</small></div>'+renderPumpRecord(pumpRecord)+pumpHtml+xHtml+'<p class="callout-source-note">Sources: PumpData record on the configured worker key, plus Pump.fun and X only when those keys are present. Counts and posts are shown only when returned.</p>';
}
let chatSocket=null,chatMint='',chatRows=[];
function xTarget(url){try{const u=new URL(url),host=u.hostname.replace(/^www\./,'').toLowerCase();if(host!=='x.com'&&host!=='twitter.com'&&!host.endsWith('.x.com'))return null;const parts=u.pathname.split('/').filter(Boolean);if(!parts[0]||['search','i','home','intent'].includes(parts[0]))return null;if(parts[1]==='status'&&/^\d+$/.test(parts[2]||''))return {handle:parts[0],status:parts[2]};return {handle:parts[0],status:''}}catch{return null}}
function renderPumpChat(){const hosts=$$('[data-live-chat]');if(!hosts.length)return;const html=chatRows.length?chatRows.slice(0,20).map(row=>{const who=row.username|| (typeof row.userAddress==='string'?row.userAddress.slice(0,4)+'…'+row.userAddress.slice(-4):'anon');const wallet=typeof row.userAddress==='string'?'<a href="https://solscan.io/account/'+encodeURIComponent(row.userAddress)+'" target="_blank" rel="noopener noreferrer">'+esc(who)+'</a>':esc(who);return '<article class="callout-post"><div class="callout-post-head"><b>'+wallet+(row.isCreator?' · creator':'')+'</b><span>'+esc(row.timestamp?new Date(row.timestamp).toLocaleString():'')+'</span></div><p>'+esc(row.message||'')+'</p></article>'}).join(''):'<p class="muted">No pump.fun room messages for this token yet. The room is open.</p>';hosts.forEach(host=>{host.innerHTML='<div class="callout-section-head"><b>Pump.fun room</b><strong>'+count(chatRows.length)+'</strong></div>'+html})}
function pushChatRows(rows){for(const row of rows){if(!row||typeof row.message!=='string'||row.roomId!==chatMint)continue;if(row.id&&chatRows.some(item=>item.id===row.id))continue;chatRows.unshift(row)}chatRows=chatRows.slice(0,20);renderPumpChat()}
function loadPumpChat(c){if(!c?.mint)return;if(chatSocket&&chatMint===c.mint&&chatSocket.readyState<=1)return;if(chatSocket){try{chatSocket.close()}catch{} chatSocket=null}chatMint=c.mint;chatRows=[];renderPumpChat();let ws;try{ws=new WebSocket('wss://livechat.pump.fun/socket.io/?EIO=4&transport=websocket')}catch{return}chatSocket=ws;const mint=c.mint;ws.onmessage=event=>{const packet=String(event.data||'');if(packet.startsWith('0')&&!packet.startsWith('40')){try{ws.send('40'+JSON.stringify({origin:'https://pump.fun',timestamp:Date.now(),token:null}))}catch{}return}if(packet.startsWith('40')){try{ws.send('420'+JSON.stringify(['joinRoom',{roomId:mint,username:null}]));ws.send('421'+JSON.stringify(['getMessageHistory',{roomId:mint,limit:20,before:null}]))}catch{}return}if(packet==='2'){try{ws.send('3')}catch{}return}if(chatMint!==mint)return;if(packet.startsWith('431')){try{const payload=JSON.parse(packet.slice(3));const rows=Array.isArray(payload?.[0])?payload[0]:[];chatRows=rows.filter(row=>row&&typeof row.message==='string').slice(0,20);renderPumpChat()}catch{}return}if(packet.startsWith('42')){try{const parsed=JSON.parse(packet.slice(2)),payload=parsed?.[1];if(payload&&typeof payload.message==='string')pushChatRows([payload])}catch{}}};ws.onclose=()=>{if(chatSocket===ws)chatSocket=null}}
async function loadLinkedX(c){const hosts=$$('[data-linked-x]');if(!hosts.length||!c)return;hosts.forEach(host=>{host.innerHTML='<div class="callout-section-head"><b>X mentions</b></div><p class="muted">Checking the linked X post…</p>'});const urls=[];for(const item of c.socials||[])if(item?.url)urls.push(item.url);if(c.url)urls.push(c.url);let target=urls.map(xTarget).find(Boolean)||null;if(!target){try{const rows=await get(API+'/tokens/v1/solana/'+encodeURIComponent(c.mint),6000);const pair=Array.isArray(rows)?rows[0]:null;const socials=pair?.info?.socials||[];target=(socials.map(item=>xTarget(item?.url)).find(Boolean))||null}catch{}}if(chatMint&&c.mint!==selected?.mint)return;if(!target){hosts.forEach(host=>{host.innerHTML='<div class="callout-section-head"><b>X mentions</b></div><p class="muted">This token has no linked X account in the market record.</p>'});return}try{const path=target.status?target.handle+'/status/'+target.status:target.handle;const body=await get('https://api.fxtwitter.com/'+encodeURIComponent(target.handle)+(target.status?'/status/'+target.status:''),8000);if(selected?.mint!==c.mint)return;const tweet=body?.tweet,user=body?.user;if(tweet?.text){const author=tweet.author||{},url=safeExternalUrl(tweet.url)||'https://x.com/'+target.handle+'/status/'+target.status;hosts.forEach(host=>{host.innerHTML='<div class="callout-section-head"><b>X mentions</b><strong>1</strong></div><article class="callout-post"><div class="callout-post-head"><b>@'+esc(author.screen_name||target.handle)+'</b><span>'+esc(tweet.created_at?new Date(tweet.created_timestamp||tweet.created_at).toLocaleString():'')+'</span></div><p>'+esc(tweet.text)+'</p><small>'+count(tweet.likes||0)+' likes · '+count(tweet.retweets||0)+' reposts · '+count(tweet.replies||0)+' replies</small><a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">View on X</a></article>'});return}if(user?.screen_name){hosts.forEach(host=>{host.innerHTML='<div class="callout-section-head"><b>X mentions</b></div><article class="callout-post"><div class="callout-post-head"><b>@'+esc(user.screen_name)+'</b><span>'+count(user.followers||0)+' followers</span></div><p>'+esc(user.raw_description||user.description||'No public bio returned.')+'</p><a href="'+esc(safeExternalUrl(user.url)||'https://x.com/'+user.screen_name)+'" target="_blank" rel="noopener noreferrer">View on X</a></article>'});return}}catch{}if(selected?.mint!==c.mint)return;hosts.forEach(host=>{host.innerHTML='<div class="callout-section-head"><b>X mentions</b></div><p class="muted">The linked X account did not return a public post.</p><a href="https://x.com/'+encodeURIComponent(target.handle)+'" target="_blank" rel="noopener noreferrer">Open @'+esc(target.handle)+'</a>'})}
async function loadCallouts(c){
 const hosts=[$('#calloutsRows'),$('#detailCalloutRows')];
 if(!c?.mint){
  const request=++calloutRequest;hosts.forEach(host=>{if(host)host.innerHTML='<div class="empty-note">Checking Callouts provider readiness…</div>'});
  try{
   const health=await get(INTEL_API_BASE+'/health',10000);if(request!==calloutRequest)return;
   const pumpText=health.pumpCalloutsConfigured?'Pump.fun API is configured; select a token to load its official callouts.':'Pump.fun callouts unavailable: PUMP_API_KEY is not configured.';
   const xText=health.xConfigured?'X API is configured; select a token to load public mentions.':'X mentions unavailable: X_BEARER_TOKEN is not configured.';
   const html='<div class="integration-state"><b>Callouts provider status</b><p>Pick a coin below. Its Pump room and launch record load with the coin.</p><p>'+esc(pumpText)+'</p><p>'+esc(xText)+'</p></div>';
   hosts.forEach(host=>{if(host)host.innerHTML=html});
  }catch(error){const html='<div class="integration-state"><b>Callout service unavailable</b><p>'+esc(error.message||'Provider health could not be checked.')+'</p></div>';hosts.forEach(host=>{if(host)host.innerHTML=html})}
  return;
 }
 const request=++calloutRequest,cacheKey=c.mint,cached=calloutCache.get(cacheKey);
 if(cached&&Date.now()-cached.at<45000){const html=renderCalloutMarkup(c,cached.health,cached.pump,cached.x,cached.pumpRecord);hosts.forEach(host=>{if(host)host.innerHTML=html});return}
 hosts.forEach(host=>{if(host)host.innerHTML='<div class="empty-note">Checking configured callout sources for '+esc(c.name||c.symbol||'this token')+'…</div>'});
 try{
  const health=await get(INTEL_API_BASE+'/health',10000);
  const params=new URLSearchParams({mint:c.mint,name:c.name||'',symbol:c.symbol||''});
  const [pump,x,pumpRecord]=await Promise.all([
   health.pumpCalloutsConfigured?get(INTEL_API_BASE+'/api/pump-callouts?mint='+encodeURIComponent(c.mint),30000).catch(error=>({ok:false,error:error.message})):Promise.resolve(null),
   health.xConfigured?get(INTEL_API_BASE+'/api/x-intel?'+params.toString(),30000).catch(error=>({ok:false,error:error.message})):Promise.resolve(null),
   get(INTEL_API_BASE+'/api/free/pumpdata/check?mint='+encodeURIComponent(c.mint),12000).catch(error=>({ok:false,error:error.message}))
  ]);
  if(request!==calloutRequest||selected?.mint!==c.mint)return;
  calloutCache.set(cacheKey,{at:Date.now(),health,pump,x,pumpRecord});
  const html=renderCalloutMarkup(c,health,pump,x,pumpRecord);hosts.forEach(host=>{if(host)host.innerHTML=html});
 }catch(error){
  if(request!==calloutRequest)return;
  const html='<div class="integration-state"><b>Callout service unavailable</b><p>'+esc(error.message||'Provider health could not be checked.')+'</p></div>';
  hosts.forEach(host=>{if(host)host.innerHTML=html});
 }
}
function perpsUsd(value){const n=Number(value);return Number.isFinite(n)?'$'+n.toLocaleString(undefined,{maximumFractionDigits:2}):'—'}
function renderPerpsOverview(data){
 const status=$('#perpsStatus'),rows=$('#perpsMarketRows'),jlp=$('#perpsJlpSummary');
 if(!status||!rows)return;
 if(!data?.ok){status.textContent=data?.error||'Jupiter Perps market data is temporarily unavailable.';rows.innerHTML=(data?.markets||[]).map(m=>'<article class="perps-market-card"><b>'+esc(m.symbol||'Market')+'</b><p>'+esc(m.error||'Market data unavailable')+'</p></article>').join('');if(jlp)jlp.innerHTML='';return}
 status.textContent='Jupiter Perps · Updated '+new Date(data.fetchedAt||Date.now()).toLocaleTimeString();
 rows.innerHTML=(data.markets||[]).map(m=>m.ok?'<article class="perps-market-card"><div class="perps-market-head"><b>'+esc(m.symbol)+'-PERP</b><span>Live market</span></div><strong class="perps-price">'+esc(perpsUsd(m.price))+'</strong><div class="perps-metrics"><span><small>24h change</small><b>'+esc(pct(Number(m.priceChange24H)))+'</b></span><span><small>24h volume</small><b>'+esc(perpsUsd(m.volume))+'</b></span><span><small>24h high</small><b>'+esc(perpsUsd(m.priceHigh24H))+'</b></span><span><small>24h low</small><b>'+esc(perpsUsd(m.priceLow24H))+'</b></span></div></article>':'<article class="perps-market-card"><b>'+esc(m.symbol||'Market')+'-PERP</b><p>'+esc(m.error||'Market data unavailable')+'</p></article>').join('');
 const j=data.jlpInfo||{};
 if(jlp)jlp.innerHTML=j.jlpPriceUsdFormatted?'<article class="perps-jlp-card"><div class="perps-market-head"><b>Jupiter Liquidity Pool (JLP)</b><span>Pool metrics</span></div><div class="perps-metrics"><span><small>JLP price</small><b>'+esc('$'+j.jlpPriceUsdFormatted)+'</b></span><span><small>APR</small><b>'+esc(j.jlpAprPct??'—')+'%</b></span><span><small>APY</small><b>'+esc(j.jlpApyPct??'—')+'%</b></span><span><small>AUM</small><b>'+esc('$'+(j.aumUsdFormatted||'—'))+'</b></span></div></article>':'';
}
async function loadPerps(force=false){
 if(document.visibilityState==='hidden')return;
 if(perpsCache&&!force&&Date.now()-perpsCache.at<60000){renderPerpsOverview(perpsCache.data);return}
 const request=++perpsRequest,status=$('#perpsStatus');
 if(status)status.textContent='Refreshing Jupiter Perps markets…';
 try{
  const data=await get(INTEL_API_BASE+'/api/perps-overview',20000);
  if(request!==perpsRequest)return;
  perpsCache={at:Date.now(),data};renderPerpsOverview(data);reportTab('Perps',data?.ok!==false,data?.ok===false?(data.error||'perps feed failed'):'markets loaded');
 }catch(error){
  if(request!==perpsRequest)return;
  renderPerpsOverview({ok:false,error:error.message||'Jupiter Perps market data unavailable',markets:[]});reportTab('Perps',false,error.message||'perps feed failed');
 }
}
function dataIntegrityReport(c){
 const checks=[],valid=v=>typeof v==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v),num=v=>v!==null&&v!==''&&Number.isFinite(Number(v));
 const add=(name,state,detail)=>checks.push({name,state,detail});
 add('Token mint',valid(c?.mint)?'pass':'fail',valid(c?.mint)?'Valid Solana address':'Missing or malformed mint address');
 const pool=c?.pool||'',mp=c?.migrationPool||'';
 add('Pool address',valid(pool)?'pass':pool?'warn':'unknown',valid(pool)?'Valid address format':pool?'Malformed pool address':'No pool supplied');
 if(c?.migrated){const ok=valid(mp)&&pool===mp;add('Migration pool',ok?'pass':'fail',ok?'Active pool matches migration pool':'Authoritative migration pool missing or mismatched')}
 const age=Number(c?.marketUpdatedAt)>0?Date.now()-Number(c.marketUpdatedAt):null;
 add('Market freshness',age===null?'unknown':age<0?'warn':age<=90000?'pass':age<=300000?'warn':'fail',age===null?'Per-token refresh time unavailable':age<0?'Provider refresh timestamp is in the future':age<=90000?'Refreshed '+Math.round(age/1000)+'s ago':'Market row is '+Math.round(age/60000)+'m old');
 const keys=['price','liquidity','volume','marketCap','fdv'],bad=keys.filter(k=>c?.[k]!=null&&c[k]!==''&&(!num(c[k])||Number(c[k])<0));
 add('Market metrics',bad.length?'fail':keys.some(k=>num(c?.[k])&&Number(c[k])>0)?'pass':'unknown',bad.length?'Invalid values: '+bad.join(', '):'No negative or non-numeric values detected');
 const liq=num(c?.liquidity)&&Number(c.liquidity)>0,cap=num(c?.marketCap||c?.fdv)&&Number(c.marketCap||c.fdv)>0;
 add('Liquidity coverage',liq&&cap?'pass':liq||cap?'warn':'unknown',liq&&cap?'Liquidity and market cap supplied; reserves not independently verified':'Liquidity or market cap is missing');
 const hc=num(c?.holders)&&Number(c.holders)>0,complete=c?.holdersComplete===true;
 add('Holder provenance',complete?'pass':hc?'warn':'unknown',complete?'Paginated on-chain scan marked complete':hc?'Indexed/sample estimate, not a complete wallet count':'No holder count available');
 const tx=c?.txns||{},n=(Number(tx.buys)||0)+(Number(tx.sells)||0);
 add('Trade-flow provenance',n>0&&c?.txnsSource?'pass':n>0?'warn':'unknown',n>0?(c.txnsSource||'Source not recorded')+' · '+(c.txnsWindow||'window unknown'):'No trade counts supplied');
 const created=c?.created?new Date(c.created).getTime():null;
 add('Launch timestamp',created===null?'unknown':Number.isFinite(created)&&created<=Date.now()+300000?'pass':'warn',created===null?'Provider creation time not supplied':Number.isFinite(created)?'Timestamp parsed':'Invalid or future timestamp');
 return {checks,failed:checks.filter(x=>x.state==='fail').length,warnings:checks.filter(x=>x.state==='warn').length,unknown:checks.filter(x=>x.state==='unknown').length};
}
function renderDataIntegrity(c){
 if(!c)return '';
 const r=dataIntegrityReport(c),state=r.failed?'fail':r.warnings?'warn':'pass',label=r.failed?'Issues detected':r.warnings?'Review evidence':'No structural issues detected';
 return '<section class="integrity-card"><div class="integrity-head"><b>Data integrity</b><span class="integrity-state '+state+'">'+label+'</span></div><div class="integrity-counts"><span>'+r.failed+' issues</span><span>'+r.warnings+' warnings</span><span>'+r.unknown+' unknown</span></div><ul>'+r.checks.map(x=>'<li class="integrity-'+x.state+'"><span>'+esc(x.name)+'</span><b>'+esc(x.detail)+'</b></li>').join('')+'</ul><p class="muted">Checks validate field consistency and provenance, not token safety or on-chain truth. Unknown means evidence is unavailable.</p></section>';
}
function renderCoinBrief(data){
 const host=$('#coinBrief');if(!host)return;
 if(!data?.ok||!data.ai){const integrity=renderDataIntegrity(selected);host.innerHTML=integrity+'<div class="coin-brief-card"><div class="coin-brief-head"><b>POKOBOT AI brief</b><span class="brief-risk unknown">UNAVAILABLE</span></div><p class="muted">'+esc(data?.error||'Evidence-led analysis is temporarily unavailable.')+'</p></div>';reportTab('Intel',false,data?.error||'brief unavailable');return}
 const a=data.ai,level=['LOW','MEDIUM','HIGH'].includes(a.riskLevel)?a.riskLevel:'UNKNOWN',confidence=['LOW','MEDIUM','HIGH'].includes(a.confidence)?a.confidence:'LOW';
 const list=(title,items)=>items?.length?'<div class="brief-list"><b>'+title+'</b><ul>'+items.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></div>':'';
 const integrity=renderDataIntegrity(coins.find(x=>x.mint===data?.mint)||selected);host.innerHTML=integrity+'<article class="coin-brief-card"><div class="coin-brief-head"><b>POKOBOT AI brief</b><span class="brief-risk '+level.toLowerCase()+'">Risk signals: '+level+'</span></div><p class="brief-summary">'+esc(a.summary||'No concise summary was returned.')+'</p><p>'+esc(a.marketRead||'Market structure could not be assessed from supplied fields.')+'</p><div class="brief-meta"><span>Confidence: '+confidence+'</span><span>Model: '+esc(data.model||'Workers AI')+'</span><span>Updated: '+esc(new Date(data.scannedAt||Date.now()).toLocaleTimeString())+'</span></div><p class="brief-history">'+esc(a.historicalComparison||'Insufficient comparable historical evidence.')+'</p><div class="brief-columns">'+list('Strengths',a.strengths)+list('Risk signals',a.risks)+list('Missing evidence',a.missing)+list('Next checks',a.nextChecks)+'</div><p class="brief-disclaimer">Evidence-limited analysis, not a safety guarantee or a buy/sell instruction. UNKNOWN means the available evidence is insufficient.</p></article>';
 reportTab('Intel',true,'brief is on screen');
}
function tradeVerdict(c){if(!c?.mint)return {level:'wait',label:'Checking',text:'Open a coin.'};const hasMetric=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v)),liquidity=Number(c.liquidity),marketCapValue=usdCap(c),holdersKnown=hasMetric(c.top10Pct)||hasMetric(c.devPct)||hasMetric(c.bundlerPct),marketAt=Number(c.marketUpdatedAt),marketAge=Date.now()-marketAt;if(!(liquidity>0&&marketCapValue>0))return {level:'wait',label:'Checking',text:'Market depth or valuation is missing. Do not treat this coin as cleared.'};if(!holdersKnown)return {level:'wait',label:'Checking',text:'Holder concentration evidence is missing. Check the holder list before considering a trade.'};if(!Number.isFinite(marketAt)||marketAt<=0||marketAge>180000)return {level:'wait',label:'Stale data',text:'Market data is missing a verified refresh time or is more than three minutes old. Refresh before making a decision.'};const hard=[];if(c.mintAuthKnown&&c.mintAuthority)hard.push('Mint can still print tokens');if(c.mintAuthKnown&&c.freezeAuthority)hard.push('Freeze is on');if(Number(c.transferFeeBps)>0)hard.push('A transfer fee is on');if(Number(c.top10Pct)>=50)hard.push('Top 10 hold '+Math.round(Number(c.top10Pct))+'%');if(Number(c.devPct)>=15)hard.push('Dev holds '+Math.round(Number(c.devPct))+'%');if(Number(c.bundlerPct)>=25)hard.push('Bundlers hold '+Math.round(Number(c.bundlerPct))+'%');const liq=Number(c.liquidity),cap=usdCap(c);if(liq>0&&cap>0&&liq/cap<0.02)hard.push('Almost no liquidity against the market cap');if(hard.length)return {level:'skip',label:'Skip',text:'Do not buy. '+hard.slice(0,3).join('. ')+'.'};const soft=riskNote(c);if(soft)return {level:'caution',label:'Caution',text:'Not clean. '+soft+'. Size small or wait.'};if(!c.mintAuthKnown)return {level:'wait',label:'Checking',text:'Still reading mint and freeze. No buy until that comes back.'};if(c.holdersComplete!==true&&!hasMetric(c.top10Pct)&&!hasMetric(c.devPct)&&!hasMetric(c.bundlerPct))return {level:'wait',label:'Checking',text:'Holder concentration has not been measured. No clearance without holder evidence.'};return {level:'clear',label:'Clear',text:'No hard flags in the available market, authority and concentration checks. This is not a buy signal.'}}
function chartWatch(){const rows=chartView.candles||[];if(!selected?.mint||!rows.length)return null;const key=String(chartView.key||'');if(key&&!key.includes(selected.mint))return null;const slice=rows.slice(-20).filter(x=>Number(x.close)>0);if(!slice.length)return null;const last=Number(slice[slice.length-1].close);if(slice.length<4)return {range:chartView.range||'',change:0,off:0,move:'only '+slice.length+' candle'+(slice.length>1?'s':''),last};const first=Number(slice[0].close),highs=slice.map(x=>Number(x.high)).filter(x=>x>0),high=highs.length?Math.max(...highs):last,change=(last-first)/first*100,off=high>0?(last-high)/high*100:0;let move='flat';if(change<=-12)move='dumping';else if(off<=-18)move='off the high';else if(change>=12&&off<-8)move='fading';else if(change>=12)move='running';return {range:chartView.range||'',change:Math.round(change),off:Math.round(off),move,last}}
function loadExitArm(){try{exitArm=JSON.parse(localStorage.getItem('pokobot-exit')||'null')}catch{exitArm=null}if(!exitArm?.mint)exitArm=null}
function saveExitArm(){if(exitArm)localStorage.setItem('pokobot-exit',JSON.stringify(exitArm));else localStorage.removeItem('pokobot-exit')}
function toggleExitArm(){if(!selected?.mint)return;if(exitArm?.mint===selected.mint){exitArm=null;saveExitArm();paintTradeBot(selected);return}const w=chartWatch();exitArm={mint:selected.mint,entry:w?.last||Number(selected.price)||0,liq:Number(selected.liquidity)||0,at:Date.now()};exitHoldUntil=0;saveExitArm();paintTradeBot(selected)}
function paintTradeBot(c){const el=$('#tradeBot');if(!el)return;if(!c){el.hidden=true;return}const v=tradeVerdict(c),w=chartWatch(),armed=exitArm?.mint===c.mint;el.hidden=false;el.className='trade-bot '+v.level+(armed?' armed':'');const call=$('#tradeBotCall'),text=$('#tradeBotText'),chart=$('#tradeBotChart'),arm=el.querySelector('[data-bot-arm]');if(call)call.textContent=armed?'Exit armed':v.label;let line=v.text;if(armed)line='Watching with you. I will open your wallet to sell if price falls 12% from here, liquidity drops, or a hard risk appears. You still approve the sell.';if(text&&text.textContent!==line)text.textContent=line;const chartLine=!w?'Chart has not printed a candle yet.':w.move.indexOf('only ')===0?'Chart · '+w.range+' · '+w.move+' so far.':'Chart · '+w.range+' · '+(w.change>0?'up '+w.change+'%':'down '+Math.abs(w.change)+'%')+' · '+w.move+(w.off<0?' · '+Math.abs(w.off)+'% off the high':'');if(chart&&chart.textContent!==chartLine)chart.textContent=chartLine;if(arm)arm.textContent=armed?'Disarm':'Arm exit';paintTweet(c)}
function paintChartRisk(c){const el=$('#chartRisk');if(el){el.hidden=true;el.textContent=''}paintTradeBot(c);maybeWatchExit()}
async function solRpc(method,params){const payload=JSON.stringify({jsonrpc:'2.0',id:1,method,params});for(const rpc of ['https://solana-rpc.publicnode.com','https://api.mainnet-beta.solana.com']){try{const r=await fetch(rpc,{method:'POST',headers:{'content-type':'application/json'},body:payload,signal:AbortSignal.timeout(8000)});const body=await r.json();if(body&&!body.error)return body.result}catch{}}return null}
async function tokenRawBalance(owner,mint){const result=await solRpc('getTokenAccountsByOwner',[owner,{mint},{encoding:'jsonParsed'}]);let sum=0n;for(const row of result?.value||[]){const amt=row?.account?.data?.parsed?.info?.tokenAmount?.amount;if(amt)sum+=BigInt(amt)}return sum}
async function takeMeOut(reason){if(exitBusy||!selected?.mint||!exitArm||exitArm.mint!==selected.mint)return;const mint=selected.mint,text=$('#tradeBotText');exitBusy=true;exitHoldUntil=Date.now()+20000;try{if(!walletKey)await connectWallet();if(!walletKey)throw Error('Open this page in a supported wallet and connect it first');const raw=await tokenRawBalance(walletKey,mint);if(raw<=0n){if(text)text.textContent='Exit is armed, but this wallet holds none of this coin.';return}if(text)text.textContent='Jarvis is preparing an exit: '+reason+'. Approve the sell in your wallet.';const order=await jupOrder(mint,SOL_MINT,raw.toString(),walletKey);const transaction=order?.transaction||order?.swapTransaction;if(!transaction||!order?.requestId)throw Error(order?.error||'No executable sell route');const provider=walletProvider();if(!provider?.signTransaction&&!provider?.signAndSendTransaction)throw Error('This wallet cannot sign from the page');const mod=await import('https://esm.sh/@solana/web3.js@1.98.0');const tx=mod.VersionedTransaction.deserialize(Uint8Array.from(atob(transaction),c=>c.charCodeAt(0)));let sig='';if(provider.signTransaction){const signed=await provider.signTransaction(tx);const bytes=signed?.serialize?signed.serialize():tx.serialize();const encoded=btoa(String.fromCharCode(...bytes));const result=await jupExecute(encoded,order.requestId,order.lastValidBlockHeight);sig=String(result?.signature||result?.txid||result?.transactionSignature||'')}else{const sent=await provider.signAndSendTransaction(tx);sig=typeof sent==='string'?sent:String(sent?.signature||'')}exitArm=null;saveExitArm();if(text)text.innerHTML=sig?'Sell submitted. <a href="https://solscan.io/tx/'+encodeURIComponent(sig)+'" target="_blank" rel="noopener noreferrer">View transaction</a>':'Sell submitted to the wallet.';paintTradeBot(selected)}catch(error){const msg=String(error?.message||error);if(text)text.textContent=(/reject|cancel|denied|closed/i.test(msg)?'Wallet closed the sell. Exit stays armed.':msg.slice(0,180));exitHoldUntil=Date.now()+45000}finally{exitBusy=false}}
function maybeWatchExit(){if(!exitArm||!selected||exitArm.mint!==selected.mint||exitBusy||Date.now()<exitHoldUntil)return;const v=tradeVerdict(selected),w=chartWatch();let reason='';if(v.level==='skip')reason='a hard risk appeared';else if(w?.last&&exitArm.entry>0&&w.last<=exitArm.entry*0.88)reason='price is down '+Math.round((1-w.last/exitArm.entry)*100)+'% from where you armed it';else if(exitArm.liq>1000&&Number(selected.liquidity)>0&&Number(selected.liquidity)<=exitArm.liq*0.6)reason='liquidity dropped';if(reason)takeMeOut(reason)}
function chartRead(c){if(!c?.mint||String(chartView.key||'').indexOf(c.mint)===-1||chartView.candles.length<3)return null;const rows=chartView.candles.slice(-24);const first=Number(rows[0].open||rows[0].close),last=Number(rows[rows.length-1].close);const highs=rows.map(x=>Number(x.high)).filter(x=>x>0);if(!(first>0)||!(last>0)||!highs.length)return null;const high=Math.max(...highs),change=(last-first)/first*100,offHigh=(last-high)/high*100;let read='mixed over the visible candles';if(change>=25&&offHigh<-15)read='rose then gave back part of the move';else if(change>=20)read='rising over the visible candles';else if(change<=-20)read='falling over the visible candles';else if(offHigh<=-30)read='well off the visible high';else if(Math.abs(change)<8)read='flat over the visible candles';return {range:chartView.range||'',candles:rows.length,changePct:Math.round(change),offHighPct:Math.round(offHigh),read}}
function briefEvidence(c){const n=v=>v==null||v===''||!Number.isFinite(Number(v))?null:Number(v);const fdv=n(c.fdv),marketCap=n(c.marketCap),liq=n(c.liquidity),cap=fdv||marketCap,tx=c.txns||{};const flags=riskNote(c).split(' · ').filter(Boolean);if(liq>0&&cap>0)flags.push('Liquidity is '+Math.round(liq/cap*100)+'% of '+(fdv?'FDV':'market cap'));return {mint:c.mint,name:c.name||'',symbol:c.symbol||'',description:c.description||c.raw?.description||'',launchpad:c.source||'Unknown source',narrative:'UNCLASSIFIED',narrativeEvidence:'No independently verified narrative evidence supplied by the current market record.',market:{price:n(c.price),fdv,marketCap,liquidity:liq,volume1h:null,volume24:n(c.volume),priceChange1h:n(c.change1h),buys1h:null,sells1h:null,supply:null},holders:{count:n(c.holders),top10Pct:n(c.top10Pct),devPct:n(c.devPct),bundlerPct:n(c.bundlerPct),complete:c.holdersComplete===true},authorities:{known:c.mintAuthKnown===true,mintOn:!!c.mintAuthority,freezeOn:!!c.freezeAuthority,transferFeeBps:c.mintAuthKnown?n(c.transferFeeBps):null},flow:{buys:n(tx.buys),sells:n(tx.sells),window:c.txnsWindow||'provider-reported window unknown',source:c.txnsSource||'market-row provider; not transaction-level wallet attribution'},chart:chartRead(c),riskFlags:flags.slice(0,10),dataSources:[c.source||'Live market feed','On-page holder and mint checks']}}
function briefStamp(c){const e=briefEvidence(c);return [e.market.price,e.market.fdv,e.market.marketCap,e.market.liquidity,e.market.volume24,e.market.priceChange1h,c.marketUpdatedAt,e.holders.top10Pct,e.holders.devPct,e.holders.bundlerPct,e.holders.count,e.holders.complete,e.authorities.known,e.authorities.mintOn,e.authorities.freezeOn,e.authorities.transferFeeBps,e.flow.buys,e.flow.sells,e.flow.window,e.chart&&e.chart.read,e.riskFlags.join('|')].join('~')}
function paintTweet(c){const el=$('#tradeBotTweet');if(!el)return;const read=c?.tweetRead;if(!read){el.textContent=c?.tweetPending?'Reading the linked post…':'';return}if(read.empty){el.textContent=read.summary||'No post linked.';return}el.textContent=(read.heat||'Post')+' · '+read.summary+' '+read.why+'. '+read.note}
function maybeRefreshBrief(){const panel=$('[data-detail-panel="Intel"]');if(panel&&!panel.hidden&&selected)loadCoinBrief(selected)}
function localCoinBrief(c){const v=tradeVerdict(c),flags=riskNote(c).split(' · ').filter(Boolean),level=v.level==='skip'?'HIGH':v.level==='caution'?'MEDIUM':v.level==='clear'?'LOW':'UNKNOWN';return {ok:true,model:'evidence on this coin',ai:{summary:v.text+' This uses the figures already on the coin.',marketRead:flags.length?flags.join('. ')+'.':'No extra risk note was measured.',historicalComparison:'No archive comparison was added.',strengths:[],risks:flags.slice(0,4),missing:[],nextChecks:['Check holders and the chart before you size.'],confidence:'LOW',riskLevel:level}}}
async function readPublicTweet(handle,status){const path=status?encodeURIComponent(handle)+'/status/'+encodeURIComponent(status):encodeURIComponent(handle);const body=await get('https://api.fxtwitter.com/'+path,8000);const tweet=body?.tweet||null,user=tweet?.author||body?.user||null;if(body?.code!==200||!user)throw Error('unread');const followers=Number(user.followers)||0,joined=Date.parse(user.joined||''),ageDays=Number.isFinite(joined)?(Date.now()-joined)/86400000:null,likes=Number(tweet?.likes)||0,reposts=Number(tweet?.retweets)||0,replies=Number(tweet?.replies)||0,buzz=likes+reposts+replies;let heat='Quiet';if(ageDays!=null&&ageDays<14)heat='New account';else if(buzz>=500||(followers>=5000&&likes>=80))heat='Hot';else if(buzz>=40)heat='Warm';const since=ageDays==null?'age unknown':ageDays<365?Math.max(1,Math.round(ageDays))+'d old':Math.round(ageDays/365)+'y old';const text=String(tweet?.text||user.description||'').replace(/\s+/g,' ').trim();return {ok:true,heat,summary:text?text.slice(0,180)+(text.length>180?'…':''):'The post has no text.',why:since+' · '+followers.toLocaleString('en-US')+' followers'+(tweet?' · '+likes.toLocaleString('en-US')+' likes':''),note:'Public counts only. Not a credibility score.'}}
async function lookTweet(c){if(!c?.mint)return;const urls=[];for(const item of c.socials||[])if(item?.url)urls.push(item.url);if(c.url)urls.push(c.url);let target=urls.map(xTarget).find(Boolean)||null;if(!target&&!c.tweetDexChecked){c.tweetDexChecked=true;try{const rows=await get(API+'/tokens/v1/solana/'+encodeURIComponent(c.mint),6000);const pair=Array.isArray(rows)?rows[0]:null;target=(pair?.info?.socials||[]).map(item=>xTarget(item?.url)).find(Boolean)||null;if(target){c.socials=[...(c.socials||[]),{type:'twitter',url:'https://x.com/'+target.handle+(target.status?'/status/'+target.status:'')}]}}catch{}}if(selected?.mint!==c.mint)return;const key=target?target.handle+'/'+(target.status||''):'none';if(c.tweetKey===key&&c.tweetRead){paintTweet(c);return}c.tweetKey=key;if(!target){c.tweetRead={empty:true,summary:'No tweet is linked on this coin.'};paintTweet(c);return}c.tweetPending=true;c.tweetRead=null;paintTweet(c);let data=null;try{data=await readPublicTweet(target.handle,target.status)}catch{}if(!data){try{const q='handle='+encodeURIComponent(target.handle)+(target.status?'&status='+encodeURIComponent(target.status):'');data=await get(INTEL_API_BASE+'/api/x-look?'+q,8000)}catch{}}if(selected?.mint!==c.mint)return;c.tweetPending=false;c.tweetRead=data&&data.ok?data:{empty:true,summary:'Could not read that post.'};paintTweet(c)}
async function loadCoinBrief(c){
 const host=$('#coinBrief');if(!host||!c?.mint)return;
 const stamp=briefStamp(c),cached=coinBriefCache.get(c.mint);
 if(cached&&cached.stamp===stamp&&Date.now()-cached.at<180000){renderCoinBrief(cached.data);return}
 if(host.dataset.briefMint===c.mint&&host.dataset.briefStamp===stamp)return;
 const request=++coinBriefRequest;
 host.dataset.briefMint=c.mint;host.dataset.briefStamp=stamp;
 host.innerHTML='<div class="coin-brief-card"><div class="coin-brief-head"><b>POKOBOT AI brief</b><span>Analysing supplied evidence…</span></div><p class="muted">Holder, authority and chart facts already on this coin are included. Missing ones stay unknown.</p></div>';
 const payload=briefEvidence(c);
 try{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  let response;try{response=await fetch(INTEL_API_BASE+'/api/coin-brief',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:controller.signal})}finally{clearTimeout(timer)}
  const data=await response.json().catch(()=>({ok:false,error:'AI brief returned an unreadable response'}));
  if(request!==coinBriefRequest||selected?.mint!==c.mint)return;
  if(!response.ok||data.ok!==true)throw Error(data.error||'AI brief unavailable (HTTP '+response.status+')');
  coinBriefCache.set(c.mint,{at:Date.now(),data});renderCoinBrief(data);
 }catch(error){
  if(request!==coinBriefRequest||selected?.mint!==c.mint)return;
  const data=localCoinBrief(c);coinBriefCache.set(c.mint,{at:Date.now(),stamp,data});renderCoinBrief(data);
 }
}
function loadTokenAbout(c){
 const panel=$('[data-detail-panel="About"]');if(!panel||!c)return;
 const links=(c.socials||[]).map(item=>({label:item.type||item.platform||'Website',url:safeExternalUrl(item.url)})).filter(x=>x.url);
 const mintUrl='https://solscan.io/token/'+encodeURIComponent(c.mint);
 const created=c.created?new Date(c.created):null;
 const createdLabel=created&&!Number.isNaN(created.getTime())?created.toLocaleString():'Not supplied by market source';
 const rows=[['Token name',c.name||'Not supplied'],['Ticker',c.symbol||'Not supplied'],['Network','Solana'],['Mint address',c.mint],['First pool',c.pool||'Not supplied'],['Market data source',c.source||'Not supplied'],['First seen',createdLabel],['DEX',c.dex||'Not supplied'],['Creator',c.deployer||'Not verified']];if(c.mintAuthKnown)rows.push(['Mint authority',c.mintAuthority?'On · '+c.mintAuthority:'Revoked'],['Freeze authority',c.freezeAuthority?'On · '+c.freezeAuthority:'Off'],['Transfer fee',Number(c.transferFeeBps)>0?Number(c.transferFeeBps)+' bps':'None on the mint']);else if(c.mintAuthError)rows.push(['Mint authority','Check unavailable']);
 const blurb=c.description?'<p class="token-description">'+esc(c.description)+'</p>':'';
 panel.innerHTML=blurb+'<h3 class="audit-title">Token information</h3><div class="about-grid">'+rows.map(([label,value])=>'<div class="about-row"><span>'+esc(label)+'</span><b>'+esc(String(value))+'</b></div>').join('')+'</div><div class="about-actions"><a href="'+mintUrl+'" target="_blank" rel="noopener noreferrer">View mint on Solscan ↗</a></div><h3 class="audit-title">Project links</h3>'+(links.length?'<div class="about-links">'+links.map(x=>'<a href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">'+esc(x.label)+' ↗</a>').join('')+'</div>':'<p class="muted">No project website or social links were supplied by the market metadata source. No links have been inferred.</p>')+'<p class="muted">Metadata is source-provided and may be incomplete. A missing field is not treated as a negative safety finding.</p>';
 reportTab('About',true,'name, mint and links are on screen');
}
async function loadTokenPairs(c){
 const panel=$('[data-detail-panel="Pairs"]');if(!panel||!c?.mint)return;
 panel.innerHTML='<div class="empty-note">Loading verified Solana trading pairs…</div>';
 try{
  const pairResponse=await fetch(INTEL_API_BASE+'/token-pairs/v1/solana/'+encodeURIComponent(c.mint),{signal:AbortSignal.timeout(12000)});
  let pairBody;
  try{pairBody=await pairResponse.json()}catch{throw Error('Pair provider returned an unreadable response')}
  if(!pairResponse.ok){
   const providers=pairBody?.providers||{};
   const describe=(name,label)=>{const item=providers[name];return item?(label+' '+(item.status?'HTTP '+item.status:item.error||'unavailable')):label+' status unknown'};
   const detail=[describe('dexscreener','DexScreener'),describe('geckoterminal','GeckoTerminal')].join(' · ');
   throw Error((pairBody?.error||'Pair providers unavailable')+' ('+detail+')');
  }
  const rows=pairBody;
  if(selected?.mint!==c.mint)return;
  if(!Array.isArray(rows)||!rows.length)throw Error('No additional pairs were returned by DexScreener');
  const pairs=rows.filter(x=>x?.chainId==='solana'&&x?.pairAddress).sort((a,b)=>(Number(b.liquidity?.usd)||0)-(Number(a.liquidity?.usd)||0)).slice(0,20);
  if(!pairs.length)throw Error('No valid Solana pair records were returned');
  const pairSource=pairs.some(x=>x?.source==='GeckoTerminal')?'GeckoTerminal':'DexScreener';
  panel.innerHTML='<h3 class="audit-title">Verified trading pairs</h3><p class="muted">Source: '+pairSource+' · sorted by reported liquidity. Pair records are not proof of executable liquidity.</p><div class="pair-list">'+pairs.map((p,i)=>{
   const url=safeExternalUrl(p.url),pair=String(p.pairAddress),quote=p.quoteToken?.symbol||'Unknown quote';
   return '<button type="button" class="pair-card" data-use-pair="'+esc(pair)+'" data-pair-dex="'+esc(p.dexId||'')+'" data-pair-liq="'+esc(String(Number(p.liquidity?.usd)||0))+'"><div class="pair-card-head"><b>#'+(i+1)+' '+esc(p.dexId||'DEX')+'</b><span>'+esc(p.baseToken?.symbol||c.symbol||'TOKEN')+' / '+esc(quote)+'</span></div><div class="pair-metrics"><span>Liquidity <b>'+fmt(Number(p.liquidity?.usd)||0)+'</b></span><span>24h volume <b>'+fmt(Number(p.volume?.h24)||0)+'</b></span><span>24h change <b>'+pct(Number(p.priceChange?.h24))+'</b></span></div><div class="pair-card-foot"><code>'+esc(pair.slice(0,8)+'…'+pair.slice(-6))+'</code><span>Open here</span></div></button>';
  }).join('')+'</div>';
  reportTab('Pairs',true,pairs.length+' pairs');
 }catch(error){
  if(selected?.mint!==c.mint)return;
  const primary=c.pool?'<button type="button" class="pair-card" data-use-pair="'+esc(c.pool)+'" data-pair-dex="'+esc(c.dex||'')+'" data-pair-liq="'+esc(String(Number(c.liquidity)||0))+'"><div class="pair-card-head"><b>Primary pool</b><span>'+esc(c.dex||'Solana')+'</span></div><div class="pair-metrics"><span>Price <b>'+fmt(Number(c.price)||0,8)+'</b></span><span>Liquidity <b>'+fmt(Number(c.liquidity)||0)+'</b></span><span>24h volume <b>'+fmt(Number(c.volume)||0)+'</b></span></div><div class="pair-card-foot"><code>'+esc(String(c.pool).slice(0,8)+'…'+String(c.pool).slice(-6))+'</code><span>Open here</span></div></button>':'';
  panel.innerHTML='<h3 class="audit-title">Trading pairs</h3>'+(primary?'<p class="muted">Additional pair lookup unavailable: '+esc(error.message||'provider unavailable')+'. Showing the selected token’s primary pool from the live market feed.</p><div class="pair-list">'+primary+'</div>':'<div class="empty-note">'+esc(error.message||'Pair data is temporarily unavailable')+'. No verified pool address is available for this token.</div>');
  reportTab('Pairs',false,String(error.message||'pair lookup failed').slice(0,120));
 }
}
let liveTrades=[],liveTradeMint=null,tradeTapeRequest=0;
function tradeTime(t){if(typeof t?.timestamp==='number')return t.timestamp<1e12?t.timestamp*1000:t.timestamp;const n=Date.parse(t?.timestamp||'');return Number.isNaN(n)?0:n}
const fundingEvidenceCache=new Map();
const fundingAddressPattern=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
function fundingScalarRows(value,path='',rows=[],depth=0){
 if(depth>5||rows.length>=60||value==null)return rows;
 if(Array.isArray(value)){value.slice(0,12).forEach((v,i)=>fundingScalarRows(v,path+'['+i+']',rows,depth+1));return rows}
 if(typeof value==='object'){for(const [k,v] of Object.entries(value).slice(0,24))fundingScalarRows(v,path?path+'.'+k:k,rows,depth+1);return rows}
 if(typeof value==='string'||typeof value==='number'||typeof value==='boolean')rows.push([path,String(value)]);return rows
}
function fundingPathAddresses(value,set=new Set(),depth=0,field=''){
 if(depth>7||value==null)return set;
 if(Array.isArray(value)){value.slice(0,20).forEach(v=>fundingPathAddresses(v,set,depth+1,field));return set}
 if(typeof value==='object'){for(const [k,v] of Object.entries(value).slice(0,32))fundingPathAddresses(v,set,depth+1,k);return set}
 if(typeof value==='string'&&fundingAddressPattern.test(value)&&/(wallet|address|funder|sender|from|account|owner)/i.test(field))set.add(value);
 return set
}
function fundingBusyAddresses(data,set=new Set()){
 const stop=data?.stop;
 if(stop&&((stop.reason||'').toLowerCase()==='busy'||Number(stop.transactions_over)>5000)&&fundingAddressPattern.test(String(stop.wallet||'')))set.add(stop.wallet);
 for(const hop of Array.isArray(data?.hops)?data.hops:[])if(Number(hop?.wallet_transactions)>5000&&fundingAddressPattern.test(String(hop?.wallet||'')))set.add(hop.wallet);
 return set
}
function renderFundingOverlap(){
 const now=Date.now(),byAddress=new Map(),traced=[],busy=new Set();
 for(const [wallet,item] of fundingEvidenceCache){if(now-item.at>120000)continue;for(const address of fundingBusyAddresses(item.data))busy.add(address);const addresses=fundingPathAddresses(item.data);addresses.delete(wallet);if(!addresses.size)continue;traced.push(wallet);for(const address of addresses){if(busy.has(address))continue;const set=byAddress.get(address)||new Set();set.add(wallet);byAddress.set(address,set)}}
 for(const address of busy)byAddress.delete(address);
 const overlaps=[...byAddress.entries()].filter(([,wallets])=>wallets.size>=2).sort((a,b)=>b[1].size-a[1].size).slice(0,5);
 if(traced.length<2)return '<p class="muted">Trace at least two early buyers to compare their first-SOL paths. Comparisons use cached traces for 2 minutes.</p>';
 if(!overlaps.length)return '<div class="trade-cap">First-SOL path comparison · '+traced.length+' wallets checked</div><p class="muted">No repeated non-hub address was found in the parsed first-SOL paths. Busy hubs (over 5,000 transactions) are excluded. This does not rule out later shared funding.</p>';
 return '<div class="trade-cap">Repeated non-hub funding addresses · '+traced.length+' wallets checked</div>'+overlaps.map(([address,wallets])=>'<div class="trade-row"><span><a href="https://solscan.io/account/'+encodeURIComponent(address)+'" target="_blank" rel="noopener noreferrer">'+esc(address.slice(0,5)+'…'+address.slice(-5))+'</a></span><b>'+wallets.size+' buyer paths</b></div>').join('')+'<p class="muted">These addresses appear in multiple first-SOL paths and are leads for review, not proof of common ownership or coordination. Known busy hubs (over 5,000 transactions) are excluded. The provider traces first incoming SOL only, up to five hops.</p>'
}
async function loadWalletFunding(wallet,button){const host=$('#walletFundingEvidence');if(!host||!wallet)return;const old=fundingEvidenceCache.get(wallet);if(old&&Date.now()-old.at<120000){renderWalletFunding(wallet,old.data,host);return}button.disabled=true;button.textContent='Tracing…';host.hidden=false;host.innerHTML='<p class="muted">Checking first SOL funding path…</p>';try{let data,payload;try{data=await get(INTEL_API_BASE+'/api/free/pumpdata/funding?address='+encodeURIComponent(wallet),12000);if(!data||data.error||data.ok===false)throw new Error(data?.error||'Funding record unavailable');payload=data.data||data;if(payload?.stop?.reason==='not_walked'||payload?.status==='not_walked'||payload?.not_walked===true)throw new Error('PumpData has no completed trace')}catch(providerError){const fallback=await get(INTEL_API_BASE+'/api/wallet-funding?address='+encodeURIComponent(wallet),12000);if(!fallback||fallback.ok!==true||!fallback.data)throw new Error((providerError?.message||'PumpData trace unavailable')+'; RPC fallback: '+(fallback?.error||'unavailable'));payload=fallback.data}fundingEvidenceCache.set(wallet,{at:Date.now(),data:payload});renderWalletFunding(wallet,payload,host)}catch(error){host.hidden=false;host.innerHTML='<p class="muted">Funding trace unavailable: '+esc(String(error?.message||error))+'</p>'}finally{button.disabled=false;button.textContent='Trace funding'}}
function renderWalletFunding(wallet,data,host){const rows=fundingScalarRows(data);host.hidden=false;host.innerHTML='<div class="trade-cap">Funding path · <a href="https://solscan.io/account/'+encodeURIComponent(wallet)+'" target="_blank" rel="noopener noreferrer">'+esc(wallet.slice(0,5)+'…'+wallet.slice(-5))+'</a></div>'+(rows.length?rows.map(([key,value])=>'<div class="trade-row"><span>'+esc(key)+'</span><b>'+(fundingAddressPattern.test(value)?'<a href="https://solscan.io/account/'+encodeURIComponent(value)+'" target="_blank" rel="noopener noreferrer">'+esc(value.slice(0,5)+'…'+value.slice(-5))+'</a>':esc(value))+'</b></div>').join(''):'<p class="muted">No funding-path fields returned.</p>')+renderFundingOverlap()+'<p class="muted">PumpData first-SOL funding trail, up to five hops. A common path address is a lead, not proof of common ownership or coordination.</p>'}
function renderTradeTape(){
 const host=$('#tradeTape');if(!host)return;
 if(!liveTrades.length||activeScreen!=='detail'){host.hidden=true;host.innerHTML='';return}
 host.hidden=false;
 const validWallet=w=>typeof w==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(w);
 const wallets=new Map();
 for(const t of liveTrades){if(!validWallet(t.wallet))continue;const row=wallets.get(t.wallet)||{buys:0,sells:0,signatures:0,last:0,firstBuy:0,buySol:0,sellSol:0};const at=tradeTime(t);if(t.is_buy===true){row.buys++;row.firstBuy=row.firstBuy?Math.min(row.firstBuy,at):at;const n=Number(t.quote_amount);if(Number.isFinite(n)&&n>0)row.buySol+=n}else if(t.is_buy===false){row.sells++;const n=Number(t.quote_amount);if(Number.isFinite(n)&&n>0)row.sellSol+=n}if(t.signature)row.signatures++;row.last=Math.max(row.last,at);wallets.set(t.wallet,row)}
 const ranked=[...wallets.entries()].sort((a,b)=>(a[1].firstBuy||Infinity)-(b[1].firstBuy||Infinity)).slice(0,5);
 const earlyHtml=ranked.length?'<div class="trade-cap">Earliest observed buyers · current sample</div>'+ranked.map(([wallet,row])=>{const short=wallet.slice(0,5)+'…'+wallet.slice(-5),marks=holderMarks(wallet),first=row.firstBuy?new Date(row.firstBuy).toLocaleTimeString():'—';return '<div class="trade-row"><span><a href="https://solscan.io/account/'+encodeURIComponent(wallet)+'" target="_blank" rel="noopener noreferrer">'+esc(short)+'</a>'+marks+' <small>'+esc(first)+'</small></span><b>'+(row.buys?'B '+row.buys:'')+(row.buys&&row.sells?' · ':'')+(row.sells?'S '+row.sells:'')+'</b><button type="button" class="mini-btn" data-wallet-funding="'+esc(wallet)+'">Trace funding</button></div>'}).join('')+'<p class="muted">Buy-side SOL total is an observed quote-amount sum; quote assets may not all be SOL. Earliest means first seen in this retained trade sample, not the wallet’s first-ever buy. No shared-funder or bundle claim is made.</p>':'<p class="muted">No validated buyer wallets in the current trade sample.</p>';
 const walletHtml='<div class="trade-cap">Wallet activity · '+wallets.size+' unique wallets</div>'+earlyHtml
 host.innerHTML='<div class="trade-cap">Trades · latest '+Math.min(12,liveTrades.length)+' shown / '+liveTrades.length+' retained</div>'+liveTrades.slice(0,12).map(t=>{const side=t.is_buy?'Buy':'Sell',sol=Number(t.quote_amount),amt=Number.isFinite(sol)?(sol>=1?sol.toFixed(2):sol.toFixed(3)):'—',unit=t.quote_symbol||'',who=validWallet(t.wallet)?t.wallet.slice(0,4)+'…'+t.wallet.slice(-4):'',sig=typeof t.signature==='string'?t.signature:'',href=sig?'https://solscan.io/tx/'+encodeURIComponent(sig):'';return '<div class="trade-row '+(t.is_buy?'buy':'sell')+'"><b>'+side+'</b><span>'+amt+(unit?' '+unit:'')+'</span>'+(href?'<a href="'+href+'" target="_blank" rel="noopener noreferrer">'+esc(who)+'</a>':'<span>'+esc(who)+'</span>')+'</div>'}).join('')+walletHtml;
}
const historyArchive={last:new Map(),busy:false,tradeSeen:new Set()};
async function archivePost(path,payload){
 try{const response=await fetch(INTEL_API_BASE+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),keepalive:true,signal:AbortSignal.timeout(7000)});const data=await response.json().catch(()=>null);return response.ok&&data?.ok===true}catch{return false}
}
function archiveMarketSnapshot(c){
 if(!c?.mint)return;
 const now=Date.now(),last=historyArchive.last.get(c.mint)||0;if(now-last<290000)return;
 const tx=c.txns||{},cap=Number(c.fdv||c.marketCap)||null,price=Number(c.price)||null,liq=Number(c.liquidity)||null;
 const payload={mint:c.mint,name:c.name||'',symbol:c.symbol||'',launchpad:c.launchpad||c.source||'Unknown',narrative:c.narrative||'UNCLASSIFIED',ageSeconds:Math.max(0,Math.floor((now-new Date(c.created||now).getTime())/1000)),market:{price,fdv:cap,liquidity:liq,volume1h:null,volume24:Number(c.volume)||null,priceChange1h:c.change1h!=null&&Number.isFinite(Number(c.change1h))?Number(c.change1h):null,buys1h:Number.isFinite(Number(tx.buys))?Number(tx.buys):null,sells1h:Number.isFinite(Number(tx.sells))?Number(tx.sells):null},dataSources:[c.source||'market feed',c.dex||'']};
 historyArchive.last.set(c.mint,now);
 return archivePost('/api/history/observe',payload).then(ok=>{if(!ok)historyArchive.last.delete(c.mint)});
}
async function archiveMarketBatch(){
 if(historyArchive.busy||document.visibilityState==='hidden')return;
 historyArchive.busy=true;
 try{
  const ranked=[...feedRows(activeFeed),...poolCache,...coins].filter(c=>c?.mint).filter((c,i,a)=>a.findIndex(x=>x.mint===c.mint)===i).slice(0,24);
  for(let i=0;i<ranked.length;i+=6)await Promise.all(ranked.slice(i,i+6).map(archiveMarketSnapshot));
 }finally{historyArchive.busy=false}
}
function archiveConfirmedTrade(t){
 const mint=String(t?.mint||liveTradeMint||selected?.mint||''),wallet=String(t?.wallet||''),signature=String(t?.signature||'');
 if(!mint||!wallet||!signature||!(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wallet))||historyArchive.tradeSeen.has(signature))return;
 historyArchive.tradeSeen.add(signature);if(historyArchive.tradeSeen.size>500)historyArchive.tradeSeen.delete(historyArchive.tradeSeen.values().next().value);
 archivePost('/api/history/trade',{mint,wallet,signature,type:t.is_buy===true?'BUY':'SELL',observedAt:Date.now(),tokenAmount:Number.isFinite(Number(t.token_amount))?Number(t.token_amount):null,solAmount:Number.isFinite(Number(t.quote_amount))?Number(t.quote_amount):null,source:t.source||'confirmed live trade stream'});
}
function pushTrade(t){if(!t||typeof t.signature!=='string'||!t.signature)return;if(liveTrades.some(x=>x.signature===t.signature))return;liveTrades.push(t);liveTrades.sort((a,b)=>tradeTime(b)-tradeTime(a));liveTrades=liveTrades.slice(0,100);if(t.live===true)archiveConfirmedTrade(t);renderTradeTape();if(activeScreen==='detail'&&chartView.candles.length)drawChart()}
function subscribeLiveTrades(mint){if(!mint)return;const prev=liveTradeMint;liveTradeMint=mint;if(!marketSocket||marketSocket.readyState!==WebSocket.OPEN||!marketSocketConnected)return;if(prev&&prev!==mint){try{marketSocket.send('426["unsubscribe_trades",'+JSON.stringify({mint:prev})+']')}catch{}}try{marketSocket.send('425["subscribe_trades",'+JSON.stringify({mint})+']')}catch{}}
async function loadTradeTape(c){const request=++tradeTapeRequest;liveTrades=[];renderTradeTape();if(c?.mint)subscribeLiveTrades(c.mint);if(!c?.pool)return;try{const data=await get(GT+'/networks/solana/pools/'+encodeURIComponent(c.pool)+'/trades',6000);if(request!==tradeTapeRequest||selected?.mint!==c.mint||!Array.isArray(data?.data))return;for(const row of data.data){const a=row.attributes||{};const buy=a.kind==='buy',solMint='So11111111111111111111111111111111111111112',quoteMint=buy?a.from_token_address:a.to_token_address;pushTrade({is_buy:buy,quote_amount:Number(buy?a.from_token_amount:a.to_token_amount),quote_symbol:quoteMint===solMint?'◎':'',wallet:a.tx_from_address,signature:a.tx_hash,timestamp:a.block_timestamp})} }catch{}}
function showCoin(mint){const c=coins.find(x=>x.mint===mint);if(!c)return;selected=c;renderCoinStats(c);paintDetailMeta(c);const briefHost=$('#coinBrief');if(briefHost)briefHost.innerHTML='<div class="empty-note">Open Intel for the evidence brief.</div>';$('#detailAvatar').innerHTML=tokenImageMarkup(c,true);$('#detailTitle').textContent=c.name;const addr=String(c.mint||''),short=addr.length>10?addr.slice(0,4)+'…'+addr.slice(-4):addr;$('#detailSymbol').textContent=[c.symbol,ago(c.created),short].filter(x=>x&&x!=='—').join(' · ');$('.detail-cap').innerHTML=capMarkup(c);$$('[data-detail-tab]').forEach(b=>b.classList.toggle('active',b.dataset.detailTab==='Holders'));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!=='Holders');showScreen('detail');if(c.uri&&!c.description)resolveLaunchImage(c.mint,c.uri);const born=Date.now()-new Date(c.created||0).getTime();if(born>=0&&born<3*3600000&&chartRange!=='1s'&&chartRange!=='1m'&&chartRange!=='5m'){chartRange='1m';$$('[data-range]').forEach(b=>b.classList.toggle('active',b.dataset.range==='1m'))}loadPumpChat(c);loadLinkedX(c);void openCoinFlow(c)}
function bestPair(rows){const list=(Array.isArray(rows)?rows:[]).filter(p=>p&&p.pairAddress&&(p.chainId==='solana'||!p.chainId));list.sort((a,b)=>{const score=p=>(Number(p.liquidity?.usd)||0)+(Number(p.marketCap)||0);return score(b)-score(a)});return list[0]||null}
async function ensurePool(c){
 try{
  const rows=await get(ON_PAGES?API+'/tokens/v1/solana/'+encodeURIComponent(c.mint):'/api/dex-tokens?mints='+encodeURIComponent(c.mint),7000);
  let pair=bestPair(rows);
  if(c.migrated){
   const authoritative=c.migrationPool||c.pool;
   const candidates=Array.isArray(rows)?rows:[];
   pair=candidates.find(x=>x?.pairAddress===authoritative)||null;
   if(!pair)return;
  }
  if(!pair||selected?.mint!==c.mint)return;
  const next=pair.pairAddress;
  if(c.migrated&&next!==(c.migrationPool||c.pool))return;
  const changed=c.pool!==next;
  c.pool=c.migrated?(c.migrationPool||next):next;
  if(c.migrated)c.migrationPool=c.pool;
  c.marketUpdatedAt=Date.now();
  c.dex=pair.dexId||c.dex;
  if(Number(pair.priceUsd)>0)c.price=Number(pair.priceUsd);
  if(Number(pair.liquidity?.usd)>0)c.liquidity=Number(pair.liquidity.usd);
  if(Number(pair.marketCap)>0)c.marketCap=Number(pair.marketCap);
  if(Number(pair.fdv)>0)c.fdv=Number(pair.fdv);
  if(Number(pair.volume?.h24)>0)c.volume=Number(pair.volume.h24);
  const ch=Number(pair.priceChange?.h24),ch1=Number(pair.priceChange?.h1);
  if(Number.isFinite(ch))c.change=ch;
  if(Number.isFinite(ch1))c.change1h=ch1;
  if(pair.txns?.h24)c.txns=pair.txns.h24;
  const cap=document.querySelector('.detail-cap');if(cap)cap.innerHTML=capMarkup(c);
  const mint=String(c.mint||''),short=mint.length>10?mint.slice(0,4)+'…'+mint.slice(-4):mint;
  const sub=$('#detailSymbol');if(sub)sub.textContent=[c.symbol,ago(c.created),short].filter(x=>x&&x!=='—').join(' · ');
  renderCoinStats(c);if(changed)loadChart(c,chartRange);else drawChart();
 }catch{}
}

function closeShrineMarketStream(){
 if(marketReconnectTimer){clearTimeout(marketReconnectTimer);marketReconnectTimer=null}
 marketSocketConnected=false;chartSubscribedPool=null;
 if(marketSocket){const ws=marketSocket;marketSocket=null;try{ws.close(1000,'market stream closed')}catch(_){}}
}
function marketStreamStatus(label){
 marketStreamState=label;
 const el=$('#marketStatus');
 if(el)el.textContent=label==='live'?'Solana · LIVE STREAM':label==='listening'?'Solana · Connected · awaiting market events':label==='connecting'?'Solana · Connecting live feed':label==='retrying'?'Solana · Reconnecting live feed':'Solana · Live feed unavailable';
}
function subscribeLiveChart(){
 if(!marketSocket||marketSocket.readyState!==WebSocket.OPEN||!marketSocketConnected||activeScreen!=='detail'||chartRange!=='1s')return;
 const target=livePool||selected?.mint||'';
 if(!target||chartSubscribedPool===target)return;
 chartSubscribedPool=target;
 const body=livePool?{pool:livePool}:{mint:selected.mint};
 marketSocket.send('423["subscribe_ohlcv",'+JSON.stringify(body)+']');
 if(Date.now()-liveHistoryAt>55000){liveHistoryAt=Date.now();marketSocket.send('424["ohlcv_history",'+JSON.stringify(body)+']')}
}
function connectShrineMarketStream(){
 closeShrineMarketStream();
 let ws;
 try{ws=new WebSocket(SHRINE_STREAM_PROXY.replace(/\/$/,'')+'/socket.io/?EIO=4&transport=websocket')}
 catch(_){marketStreamStatus('unavailable');return}
 marketSocket=ws;let connected=false;
 ws.onmessage=event=>{
  const packet=String(event.data||'');
  if(packet.startsWith('0')){try{ws.send('40')}catch(_){};return}
  if(packet==='2'){try{ws.send('3')}catch(_){};return}
  if(packet.startsWith('40')){
   if(connected)return;connected=true;marketSocketConnected=true;marketReconnectDelay=1000;
   // Shrine market-wide subscriptions are launches and migrations. Trades
   // require a specific mint or pool; protocols-only subscribe_trades is invalid.
   marketStreamStatus('listening');
   ws.send('421["subscribe_new_tokens",'+JSON.stringify({protocols:['PUMPFUN']})+']');
   ws.send('422["subscribe_migrations",'+JSON.stringify({protocols:['PUMPFUN']})+']');
   subscribeLiveChart();
   if(liveTradeMint){try{ws.send('425["subscribe_trades",'+JSON.stringify({mint:liveTradeMint})+']')}catch{}}
   return;
  }
  if(packet.startsWith('42')){
   try{
    const parsed=JSON.parse(packet.slice(2)),name=parsed[0],data=parsed[1]||{};
    if(name==='ohlcv'&&Array.isArray(data)){
     if(activeScreen==='detail'&&chartRange==='1s'&&selected&&livePool===selected.pool){for(const row of data)mergeLiveCandle(row);renderLiveCandles()}
    }else if(name==='new_token'){
     const mint=data.mint||data.token_mint||data.address;
     if(mint&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(String(mint))){
      const created=parseCreatedAt(data.time??data.timestamp??data.created_at??data.created??null);
      const coin={mint:String(mint),pool:data.pool||data.bonding_curve||'',name:data.name||data.token_name||data.symbol||'New token',symbol:data.symbol||'',price:0,priceNative:0,quoteSymbol:'',liquidity:0,volume:0,change:null,created,firstSeenAt:Date.now(),source:'Shrine live launch stream',image:data.image_uri||data.image||null,uri:data.uri||null,deployer:data.creator||data.wallet||null,marketCap:0,fdv:0,txns:null,launchpad:data.protocol||'PUMPFUN',isMayhemMode:mayhemFlag(data)};
      newPoolCache=[coin,...newPoolCache.filter(x=>x.mint!==coin.mint)].slice(0,100);
      poolCache=[coin,...poolCache.filter(x=>x.mint!==coin.mint)].slice(0,150);
      merge([coin]);if(coin.uri)resolveLaunchImage(coin.mint,coin.uri);status('Live launches · '+newPoolCache.length+' tracked');
     }
    }else if(name==='trade'||name==='token_update'){
     const mint=data.mint||data.token_mint;
     if(name==='trade'&&data.signature&&String(mint)===liveTradeMint&&activeScreen==='detail')pushTrade({is_buy:data.is_buy===true,quote_amount:Number(data.quote_amount),wallet:data.wallet,signature:data.signature,timestamp:data.timestamp,mint:String(mint),live:true,source:'Shrine live trade stream'});
     if(mint){
      const existing=coins.find(x=>x.mint===mint)||poolCache.find(x=>x.mint===mint);
      if(existing){
       if(name==='trade'&&existing.deployer&&String(data.wallet)===existing.deployer&&data.is_buy===false&&(watch.has(String(mint))||selected?.mint===mint))pushAlert(existing,'Dev sold');
       const price=Number(data.priceUSD??data.price_usd??data.price);
       const updated={...existing};
       if(Number.isFinite(price)&&price>0)updated.price=price;
       const vol=Number(data.volumeUSD??data.volume_usd);
       if(Number.isFinite(vol)&&vol>=0)updated.volume=vol;
       if(data.pool)updated.pool=data.pool;
       updated.lastTradeAt=data.timestamp||data.time||Date.now()/1000;
       merge([updated]);
      }
     }
    }else if(name==='migration'){
     const mint=String(data.mint||data.token_mint||'');
     if(mint&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)){
      const newPool=data.new_pool||data.pool_address||data.pool||null,oldPool=data.old_pool||data.oldPool||null;
      const collections=[newPoolCache,trendingPoolCache,poolCache,coins];
      let existing=null;
      for(const collection of collections){const found=collection.find(x=>x.mint===mint);if(found){existing=found;break}}
      const migrated={...(existing||{}),mint,pool:newPool||existing?.migrationPool||existing?.pool||'',migrationPool:newPool||existing?.migrationPool||existing?.pool||'',oldPool:oldPool||existing?.oldPool||existing?.pool||'',migrated:true,source:'Shrine live migration stream',launchpad:existing?.launchpad||data.protocol||'PUMPFUN'};
      if(data.name||data.token_name)migrated.name=data.name||data.token_name;
      if(data.symbol)migrated.symbol=data.symbol;
      if(data.image||data.image_uri)migrated.image=data.image||data.image_uri;
      if(data.timestamp||data.time){const created=parseCreatedAt(data.timestamp??data.time);if(created)migrated.created=migrated.created||created}
      for(const collection of collections){
       const at=collection.findIndex(x=>x.mint===mint);
       if(at>=0)collection[at]={...collection[at],...migrated,pool:newPool||collection[at].migrationPool||collection[at].pool||'',migrationPool:newPool||collection[at].migrationPool||collection[at].pool||''};
      }
      if(!coins.some(x=>x.mint===mint))coins.unshift(migrated);
      if(!poolCache.some(x=>x.mint===mint))poolCache.unshift(migrated);
      if(selected?.mint===mint){selected={...selected,...migrated,pool:newPool||selected.migrationPool||selected.pool||'',migrationPool:newPool||selected.migrationPool||selected.pool||''};if(newPool&&activeScreen==='detail'&&chartRange==='1s')connectShrineStream(newPool);}
      const moved=coins.find(x=>x.mint===mint)||migrated;
      if(watch.has(mint)||selected?.mint===mint)pushAlert(moved,'Graduated to a live pool');
      writeCache();renderAll();
     }
    }else if(name==='subscription_error'){
     console.warn('POKOBOT market subscription error',data);
     marketStreamStatus('listening');
     return;
    }
    marketLastEventAt=Date.now();marketStreamStatus('live');
   }catch(error){console.warn('POKOBOT market stream packet parse failed',error)}
  }
  if(packet.startsWith('43')){try{const match=packet.match(/^43\d+(.*)$/),ack=match?JSON.parse(match[1]):null;if(ack?.ok&&Array.isArray(ack.data)&&ack.data.some(row=>Array.isArray(row)&&row.length>=6)){liveCandles=ack.data.filter(row=>Array.isArray(row)&&row.length>=6).slice(-240);if(activeScreen==='detail'&&chartRange==='1s')renderLiveCandles()}if(ack?.error||ack?.ok===false){console.warn('POKOBOT market stream subscription rejected',ack);marketStreamStatus('retrying')}else if(ack?.ok===true){marketStreamStatus('listening')}}catch(_){}}
 };
 ws.onerror=()=>{marketStreamStatus('retrying')};
 ws.onclose=()=>{
  if(marketSocket===ws)marketSocket=null;
  marketSocketConnected=false;chartSubscribedPool=null;
  marketStreamStatus('retrying');
  marketReconnectTimer=setTimeout(connectShrineMarketStream,marketReconnectDelay);
  marketReconnectDelay=Math.min(30000,marketReconnectDelay*2);
 };
}

function closeShrineStream(){
 if(liveReconnectTimer){clearTimeout(liveReconnectTimer);liveReconnectTimer=null}
 if(chartSubscribedPool&&marketSocket&&marketSocket.readyState===WebSocket.OPEN){try{marketSocket.send('42["unsubscribe_ohlcv",'+JSON.stringify({pool:chartSubscribedPool})+']')}catch(_){}}
 chartSubscribedPool=null;chartSocket=null;liveCandles=[];
}
const chartView={candles:[],label:'',name:'',range:'',start:0,count:48,follow:true,mode:'mc',style:'candles',yPad:0.12,cross:null,key:''};
function axisText(n){n=Number(n);if(!Number.isFinite(n))return '';const a=Math.abs(n);if(a>=1e6)return (n/1e6).toFixed(2)+'m';if(a>=1000)return (n/1000).toFixed(2)+'k';if(a>=1)return n.toFixed(2);return fmt(n)}
function chartScale(){const price=Number(selected?.price),cap=usdCap(selected),last=chartView.candles[chartView.candles.length-1],close=Number(last?.close);if(chartView.mode!=='mc'||!(cap>0)||!(close>0))return 1;if(price>0&&close/price>0.25&&close/price<4)return cap/price;return cap/close}
function clampChartView(){const n=chartView.candles.length||1;chartView.count=Math.max(8,Math.min(n,chartView.count||48));chartView.start=Math.max(0,Math.min(chartView.start,Math.max(0,n-chartView.count)));if(chartView.start+chartView.count>=n-0.51)chartView.follow=true}
function setChartData(candles,meta){const next=meta.key!==chartView.key;chartView.candles=candles;chartView.label=meta.label;chartView.name=meta.name;chartView.range=meta.range;chartView.live=!!meta.live;if(next){chartView.key=meta.key;chartView.follow=true;chartView.count=Math.min(candles.length,candles.length>24?48:candles.length);chartView.start=Math.max(0,candles.length-chartView.count);chartView.cross=null;chartView.yPad=0.12}else if(chartView.follow){chartView.count=Math.min(chartView.count,candles.length);chartView.start=Math.max(0,candles.length-chartView.count)}clampChartView();drawChart();if(selected){paintTradeBot(selected);maybeWatchExit()}}
function zoomChart(factor,anchor){const n=chartView.candles.length;if(n<2)return;const prev=chartView.count,next=Math.max(8,Math.min(n,prev*factor));const point=chartView.start+prev*(anchor??1);chartView.count=next;chartView.start=point-next*(anchor??1);chartView.follow=false;clampChartView();drawChart()}
function drawChart(){const boxes=$$('.chart-placeholder'),all=chartView.candles;if(!boxes.length||!all.length)return false;clampChartView();const start=chartView.start,count=chartView.count,slice=all.slice(Math.floor(start),Math.floor(start)+Math.round(count));if(!slice.length)return false;const scale=chartScale(),unit=scale===1?'Price':(Number(selected?.marketCap)>0?'MC':'FDV'),v=n=>n*scale;const vals=slice.flatMap(x=>[v(x.low),v(x.high)]).filter(n=>n>0).sort((a,b)=>a-b),lo=vals[Math.floor(vals.length*0.02)]??vals[0]??0,hi=vals[Math.max(0,Math.ceil(vals.length*0.98)-1)]??1,pad=Math.max((hi-lo)*0.14,Math.abs(hi)*0.01,1e-9),top=hi+pad,bot=lo-pad,span=top-bot||1;const W=600,H=340,L=6,R=72,T=10,B=12,plotW=W-L-R,plotH=H-T-B,step=plotW/slice.length,cw=Math.max(1.4,Math.min(11,step*.62));const y=val=>T+(top-val)/span*plotH,maxVol=Math.max(1,...slice.map(x=>x.volume));const grid=[0,1,2,3].map(i=>{const gy=T+i*(plotH/3),val=top-(top-bot)*(i/3);return '<line x1="'+L+'" y1="'+gy.toFixed(1)+'" x2="'+(W-R)+'" y2="'+gy.toFixed(1)+'" stroke="#2a2a2e" stroke-dasharray="2 4"/><text x="'+(W-6)+'" y="'+(gy+4).toFixed(1)+'" fill="#8d8f96" font-size="11" text-anchor="end">'+esc(axisText(val))+'</text>'}).join('');let marks='';if(chartView.style==='line'){const pts=slice.map((x,i)=>(L+(i+.5)*step).toFixed(1)+','+y(v(x.close)).toFixed(1)).join(' ');marks='<polyline points="'+pts+'" fill="none" stroke="#8cf6a8" stroke-width="2"/>'}else{marks=slice.map((x,i)=>{const cx=L+(i+.5)*step,up=x.close>=x.open,color=up?'#79efa7':'#ff5266',o=y(v(x.open)),c=y(v(x.close)),topY=Math.min(o,c),body=Math.max(1.2,Math.abs(o-c));return '<line x1="'+cx.toFixed(1)+'" y1="'+y(v(x.high)).toFixed(1)+'" x2="'+cx.toFixed(1)+'" y2="'+y(v(x.low)).toFixed(1)+'" stroke="'+color+'"/><rect x="'+(cx-cw/2).toFixed(1)+'" y="'+topY.toFixed(1)+'" width="'+cw.toFixed(1)+'" height="'+body.toFixed(1)+'" fill="'+color+'"/>'}).join('')}const vols=slice.map((x,i)=>{const cx=L+(i+.5)*step,h=Math.max(1,(x.volume/maxVol)*18),up=x.close>=x.open;return '<rect x="'+(cx-cw/2).toFixed(1)+'" y="'+(H-B-h).toFixed(1)+'" width="'+cw.toFixed(1)+'" height="'+h.toFixed(1)+'" fill="'+(up?'#79efa7':'#ff5266')+'" opacity=".4"/>'}).join('');const last=slice[slice.length-1],lastY=y(v(last.close));const upLast=last.close>=(slice[0].open||last.open),tag=axisText(v(last.close)),tagColor=upLast?'#1f8a4c':'#c44755';const priceLine='<line x1="'+L+'" y1="'+lastY.toFixed(1)+'" x2="'+(W-R)+'" y2="'+lastY.toFixed(1)+'" stroke="'+tagColor+'" stroke-dasharray="2 3" opacity=".9"/><rect x="'+(W-R+2)+'" y="'+(lastY-9)+'" width="'+(R-6)+'" height="18" rx="4" fill="'+tagColor+'"/><text x="'+(W-8)+'" y="'+(lastY+4).toFixed(1)+'" fill="#fff" font-size="11" font-weight="700" text-anchor="end">'+esc(tag)+'</text>';let cross='';if(chartView.cross!=null){const i=Math.max(0,Math.min(slice.length-1,chartView.cross)),x=slice[i],cx=L+(i+.5)*step;cross='<line x1="'+cx.toFixed(1)+'" y1="'+T+'" x2="'+cx.toFixed(1)+'" y2="'+(T+plotH)+'" stroke="#d7d8dc" stroke-dasharray="2 2"/><text x="'+L+'" y="12" fill="#f4f5f5" font-size="11">O '+esc(fmt(v(x.open)))+' H '+esc(fmt(v(x.high)))+' L '+esc(fmt(v(x.low)))+' C '+esc(fmt(v(x.close)))+'</text>'}const tradeDots=(liveTrades||[]).slice(0,12).map(t=>{const ts=Math.floor(tradeTime(t)/1000);let idx=-1;for(let i=0;i<slice.length;i++){const next=slice[i+1];if(ts>=Number(slice[i].time)&&(!next||ts<Number(next.time))){idx=i;break}}if(idx<0||!Number.isFinite(Number(slice[idx].close)))return '';const px=L+idx*step+step/2,py=y(v(slice[idx].close));return '<circle cx="'+px.toFixed(1)+'" cy="'+py.toFixed(1)+'" r="3.4" fill="'+(t.is_buy?'#8cf6a8':'#ff5266')+'" stroke="#08090a" stroke-width="1"/>'}).join('');const svg='<svg viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none" role="img" aria-label="'+esc(chartView.name)+' '+esc(chartView.range)+' live candlestick chart">'+grid+vols+marks+priceLine+cross+tradeDots+'</svg>';const shown=slice[slice.length-1],change=slice[0].open?((shown.close-slice[0].open)/slice[0].open)*100:0;const readout='<div class="chart-readout"><b>'+fmt(v(shown.close),6)+'</b><span class="'+(change>=0?'positive':'negative')+'">'+pct(change)+'</span><small>'+esc(chartView.label)+' · '+all.length+' candles · '+esc(unit)+'</small></div>'+(chartView.live?'<div class="chart-live-state"><i></i> LIVE · 1S</div>':'');boxes.forEach(box=>{box.innerHTML=svg+readout});const latest=document.querySelector('[data-chart-latest]');if(latest)latest.hidden=chartView.follow;return true}
function renderLiveCandles(){const candles=liveCandles.map(x=>({time:Number(x[0]),open:Number(x[1]),high:Number(x[2]),low:Number(x[3]),close:Number(x[4]),volume:Number(x[5])||0})).filter(x=>[x.open,x.high,x.low,x.close].every(Number.isFinite));if(!candles.length)return;setChartData(candles,{key:'1s:'+(selected?.mint||''),label:'1s · live',name:selected?.name||'Token',range:'1s',live:true})}
function normalizeCandleRows(rows){
 if(!Array.isArray(rows))return [];
 const byTime=new Map();
 for(const raw of rows){
  const timeRaw=Number(raw?.time),time=timeRaw>1e11?Math.floor(timeRaw/1000):Math.floor(timeRaw);
  const open=Number(raw?.open),high=Number(raw?.high),low=Number(raw?.low),close=Number(raw?.close),volume=raw?.volume==null?0:Number(raw.volume);
  if(!Number.isSafeInteger(time)||time<=0||time>4102444800)continue;
  if(![open,high,low,close,volume].every(Number.isFinite)||open<=0||high<=0||low<=0||close<=0||volume<0)continue;
  if(high<low||open<low||open>high||close<low||close>high)continue;
  byTime.set(time,{time,open,high,low,close,volume});
 }
 return [...byTime.values()].sort((a,b)=>a.time-b.time);
}
function paintCandleChart(boxes,c,range,candles,resolutionLabel){if(!candles?.length)return false;setChartData(candles,{key:range+':'+(c?.mint||''),label:resolutionLabel,name:c?.name||'Token',range,live:false});return true}
function chartMarketCapUsd(c){const usd=Number(c?.marketCap);if(Number.isFinite(usd)&&usd>0)return usd;const sol=Number(c?.marketCapSol);return Number.isFinite(sol)&&sol>0&&Number(solUsd)>0?sol*Number(solUsd):0}
function connectShrineStream(pool){
 closeShrineStream();livePool=pool;
 if(!SHRINE_STREAM_PROXY){$$('.chart-placeholder').forEach(box=>box.innerHTML='<div class="muted" style="padding:18px">1-second stream needs the POKOBOT Cloudflare relay URL. Historical chart remains available on other timeframes.</div>');return}
 $$('.chart-placeholder').forEach(box=>box.innerHTML='<div class="muted" style="padding:18px">Using the shared market socket for one-second candles…</div>');
 if(marketSocketConnected)subscribeLiveChart();
 else if(!marketSocket)connectShrineMarketStream();
}
function mergeLiveCandle(row){
 if(!Array.isArray(row)||row.length<6)return;
 const normalized=normalizeCandleRows([{time:row[0],open:row[1],high:row[2],low:row[3],close:row[4],volume:row[5]}]);
 if(!normalized.length)return;
 const candle=normalized[0],last=liveCandles[liveCandles.length-1];
 if(last&&last[0]===candle.time)liveCandles[liveCandles.length-1]=[candle.time,candle.open,candle.high,candle.low,candle.close,candle.volume];
 else if(!last||candle.time>last[0])liveCandles.push([candle.time,candle.open,candle.high,candle.low,candle.close,candle.volume]);
 if(liveCandles.length>240)liveCandles=liveCandles.slice(-240);
}
async function drawPumpdataChart(c,range,request,boxes){
 const res=range==='1h'||range==='1d'?'1h':range==='5m'||range==='15m'||range==='30m'?'5m':'1m';
 try{
  const body=await get(INTEL_API_BASE+'/api/free/pumpdata/candles?mint='+encodeURIComponent(c.mint)+'&res='+res+'&limit=120',8000);
  if(request!==chartRequest)return false;
  const rows=Array.isArray(body?.data?.candles)?body.data.candles:[];
  const candles=normalizeCandleRows(rows.map(x=>({time:x[0],open:x[1],high:x[2],low:x[3],close:x[4],volume:x[6]??x[5]??0})));
  if(candles.length<1)return false;
  return paintCandleChart(boxes,c,range,candles,range+' · PumpData '+res);
 }catch{return false}
}
async function loadChart(c,range){
 const request=++chartRequest;
 if(range==='1s'){liveCandles=[];$$('.chart-placeholder').forEach(box=>box.innerHTML='<div class="muted" style="padding:18px">Connecting to one-second market stream…</div>');connectShrineStream(c?.pool);return}
 closeShrineStream();
 if(!c?.pool){const boxes=$('.chart-placeholder');const drawn=await drawPumpdataChart(c,range,request,boxes);if(request!==chartRequest)return;if(drawn)return;boxes.forEach(box=>box.innerHTML='<div class="muted" style="padding:18px">No historical candles are indexed for this token yet. Market-cap snapshots are not substituted for candle history.</div>');return}
 chartBusy=true;
 const boxes=$$('.chart-placeholder');
 boxes.forEach(box=>{if(!box.querySelector('svg'))box.innerHTML='<div class="muted" style="padding:18px">Loading '+esc(range)+' candles…</div>'});
 try{
  const config=range==='1d'?{tf:'day',agg:1}:range==='1h'?{tf:'hour',agg:1}:range==='30m'?{tf:'minute',agg:30}:range==='15m'?{tf:'minute',agg:15}:range==='5m'?{tf:'minute',agg:5}:{tf:'minute',agg:1};
  const url=GT+'/networks/solana/pools/'+encodeURIComponent(c.pool)+'/ohlcv/'+config.tf+'?aggregate='+config.agg+'&limit=100&currency=usd&token=base';
  const localUrl='/api/ohlcv?pool='+encodeURIComponent(c.pool)+'&timeframe='+config.tf+'&aggregate='+config.agg;
  const edgeUrl=INTEL_API_BASE+'/api/ohlcv?pool='+encodeURIComponent(c.pool)+'&timeframe='+config.tf+'&aggregate='+config.agg;
  let data,resolutionLabel=range;
  try{const local=await get(localUrl,8000);if(local?.data?.attributes?.ohlcv_list){data={data:local.data};if(local.resolutionLabel)resolutionLabel=local.resolutionLabel}else throw Error('Local chart unavailable')}
  catch(_){try{const edge=await get(edgeUrl,3500);if(edge?.data?.attributes?.ohlcv_list)data={data:edge.data};else throw Error('Edge chart unavailable')}
  catch(edgeError){if(/HTTP 429/.test(String(edgeError?.message||edgeError)))throw edgeError;try{data=await get(url,12000)}
  catch(error){
   // Freshly created pools may not have an hourly aggregate yet. Fall back
   // to real one-minute candles and label the lower resolution explicitly.
   if(range!=='1h'||!String(error?.message||error).includes('404'))throw error;
   const fallbackUrl=GT+'/networks/solana/pools/'+encodeURIComponent(c.pool)+'/ohlcv/minute?aggregate=1&limit=100&currency=usd&token=base';
   data=await get(fallbackUrl,12000);
   resolutionLabel='1h view · 1m fallback (hourly data not indexed yet)';
  }}}
  if(request!==chartRequest)return;
  const rows=data.data?.attributes?.ohlcv_list||[];
  const candles=normalizeCandleRows(rows.map(x=>({time:x[0],open:x[1],high:x[2],low:x[3],close:x[4],volume:x[5]??0})));
  // Preserve the user's selected timeframe. A newly created pool may have
  // only one genuine bucket; do not silently replace it with a different range.
  if(!paintCandleChart(boxes,c,range,candles,resolutionLabel))throw Error('No indexed candles');
 }catch(e){
  if(request!==chartRequest)return;
  const hasSvg=boxes.some(box=>box.querySelector('svg'));
  if(!hasSvg){
   const drawn=await drawPumpdataChart(c,range,request,boxes);
   if(request!==chartRequest||drawn)return;
  }
  console.warn('POKOBOT chart unavailable',e);
  boxes.forEach(box=>{if(!box.querySelector('svg'))box.innerHTML='<div class="muted" style="padding:18px">Chart data unavailable for this pool. Retry on the next refresh.</div>';else{const note=document.createElement('small');note.className='chart-stale';note.textContent='Refresh delayed · showing last successful chart';box.appendChild(note)}});
 }finally{if(request===chartRequest)chartBusy=false}
}

function deepFind(root,keys){const seen=new Set(),walk=o=>{if(!o||typeof o!=='object'||seen.has(o))return null;seen.add(o);for(const k of keys)if(o[k]!==undefined&&o[k]!==null)return o[k];for(const v of Object.values(o)){const found=walk(v);if(found!==null)return found}return null};return walk(root)}
function holderValue(obj,...keys){const v=deepFind(obj,keys);return v===null?null:Number(v)}
function pctLabel(v){return v===null||v===undefined||!Number.isFinite(Number(v))?'—':Number(v).toFixed(2)+'%'}
async function loadHolderAvatars(holders){
 const wallets=[...new Set((holders||[]).map(h=>String(h.owner||"")).filter(w=>/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(w)))].slice(0,50);
 const now=Date.now(),missing=wallets.filter(w=>!holderAvatarCache.has(w)||now-holderAvatarCache.get(w).at>600000);
 if(!missing.length)return;
 const key=missing.slice().sort().join(",");
 if(holderAvatarInflight.has(key))return holderAvatarInflight.get(key);
 const task=(async()=>{
  try{
   const response=await fetch(INTEL_API_BASE+"/api/pump-profiles",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({addresses:missing}),signal:AbortSignal.timeout(10000)});
   if(!response.ok)return;
   const result=await response.json();
   if(result?.ok!==true||!Array.isArray(result.profiles))return;
   const found=new Map(result.profiles.map(p=>[p.address,p]));
   for(const wallet of missing)holderAvatarCache.set(wallet,{at:Date.now(),profile:found.get(wallet)||null});
   const panel=$('[data-detail-panel="Holders"]');
   if(!panel||panel.hidden||!selected)return;
   for(const host of panel.querySelectorAll("[data-holder-avatar]")){
    const wallet=host.dataset.holderAvatar,profile=holderAvatarCache.get(wallet)?.profile;
    if(!profile||typeof profile.profile_image!=="string"||profile.profile_image.length>2048)continue;
    let imageUrl;try{imageUrl=new URL(profile.profile_image)}catch{continue}
    if(imageUrl.protocol!=="https:"||imageUrl.username||imageUrl.password)continue;
    const img=document.createElement("img");img.alt=profile.username?profile.username+" profile picture":"Pump.fun profile picture";img.loading="lazy";img.decoding="async";img.referrerPolicy="no-referrer";img.src=imageUrl.href;
    img.onerror=()=>{img.remove();host.textContent=wallet.slice(0,2).toUpperCase()};
    host.replaceChildren(img);host.title=profile.username||"Pump.fun profile";
   }
  }catch{}
 })().finally(()=>holderAvatarInflight.delete(key));
 holderAvatarInflight.set(key,task);return task;
}
function renderHolderRows(holders,kind){
 return holders.map((h,i)=>{
  const owner=String(h.owner||''),short=owner.length>14?owner.slice(0,6)+'…'+owner.slice(-6):owner;
  const amount=esc(h.amount??'—'),share=pctLabel(h.percent_of_supply);
  return '<li class="holder-row"><span class="holder-rank">#'+(i+1)+'</span><div class="holder-wallet"><span class="holder-avatar" data-holder-avatar="'+esc(owner)+'">'+esc(owner.slice(0,2).toUpperCase())+'</span><span class="holder-wallet-info"><a href="https://solscan.io/account/'+encodeURIComponent(owner)+'" target="_blank" rel="noopener noreferrer">'+esc(short)+'</a>'+holderMarks(owner)+'<small>'+amount+' tokens</small></span></div><b class="holder-share">'+share+'</b><button type="button" class="mini-btn" data-wallet-funding="'+esc(owner)+'">Wallet intel</button></li>';
 }).join('');
}
function renderHolderProfile(profile){
 const countValue=Number(profile.holder_count),top10=Number(profile.top10_percent),cards=$$('.audit-card');
 if(cards[1]?.querySelector('b'))cards[1].querySelector('b').textContent=count(countValue);
 if(cards[2]?.querySelector('b'))cards[2].querySelector('b').textContent=pctLabel(top10);
 const panel=$('[data-detail-panel="Holders"]'),holders=Array.isArray(profile.top_holders)?profile.top_holders:[];
 if(panel){
  panel.innerHTML='<div class="holder-list-head"><div><h3 class="audit-title">Top holders</h3><p class="muted">Ranked by aggregated wallet balance</p></div><span class="holder-source">ON-CHAIN</span></div><div class="holder-summary"><span>Unique holders <b>'+count(countValue)+'</b></span><span>Top 10 supply <b>'+pctLabel(top10)+'</b></span></div><p class="muted">Source: Solana public RPC · '+count(profile.scanned_accounts)+' token accounts scanned. Balances are aggregated by wallet.</p><ol class="holder-list">'+renderHolderRows(holders,'full')+'</ol>'+(holders.length?'':'<p class="muted">No non-zero public holder accounts were returned.</p>')+'<p class="muted">Developer, sniper and bundler labels require transaction-level evidence; they are not inferred from balances.</p>';
  loadHolderAvatars(holders);
 }
}
function renderQuickHolderProfile(profile){
 const panel=$('[data-detail-panel="Holders"]'),holders=Array.isArray(profile.sample_holders)?profile.sample_holders:[];
 if(!panel)return;
 panel.innerHTML='<div class="holder-list-head"><div><h3 class="audit-title">Top holder accounts</h3><p class="muted">Largest accounts in the free snapshot</p></div><span class="holder-source">SAMPLE</span></div><div class="holder-summary"><span>Wallets sampled <b>'+count(profile.sample_wallet_count)+'</b></span><span>Sample top 10 <b>'+pctLabel(profile.sample_top10_percent)+'</b></span></div><p class="muted">This is a sample of the largest accounts, not a complete holder count.</p><button type="button" class="scan-button" data-holder-scan="full">Run complete holder scan</button><ol class="holder-list">'+renderHolderRows(holders,'sample')+'</ol>'+(holders.length?'':'<p class="muted">No non-zero public holder accounts were returned.</p>')+'';
 loadHolderAvatars(holders);
}
function holderUiAmountClient(raw,decimals){
 const value=BigInt(raw||"0"),base=10n**BigInt(decimals),whole=value/base,fraction=(value%base).toString().padStart(decimals,"0").replace(/0+$/,"");
 return fraction?whole.toString()+"."+fraction:whole.toString();
}
function holderPercentClient(amount,supply){return supply>0n?Number(amount*100000n/supply)/1000:null}
async function loadCompleteHolderProfile(c,request,panel){
 const wallets=new Map(),seenCursors=new Set();let supplyRaw=null,decimals=null,scannedAccounts=0,pages=0,programIndex=0,cursor=null;
 do{
  if(pages>=100)throw Error("Complete holder scan exceeded the 1,000,000-account safety limit. No partial totals are shown.");
  if(cursor){if(seenCursors.has(cursor))throw Error("Holder pagination repeated a cursor. Scan stopped rather than double-counting wallets.");seenCursors.add(cursor)}
  const url=HOLDER_PROFILE_API+"?token_address="+encodeURIComponent(c.mint)+"&mode=page&program="+programIndex+(cursor?"&cursor="+encodeURIComponent(cursor):"");
  const page=await get(url,30000);
  if(request!==holderRequest||selected?.mint!==c.mint)return null;
  if(page?.success!==true)throw Error(page?.detail||page?.error||"Holder page unavailable");
  if(!Array.isArray(page.holders)||!Number.isSafeInteger(Number(page.account_count))||Number(page.account_count)<0)throw Error("Holder page was incomplete or malformed. No partial totals are shown.");
  if(Number.isInteger(page.program_index))programIndex=page.program_index;
  if(page.supply_amount!=null&&page.supply_amount!==""){
   if(!/^\d+$/.test(String(page.supply_amount))||!Number.isInteger(page.decimals)||page.decimals<0||page.decimals>18)throw Error("Token supply metadata was invalid. No holder percentages are shown.");
   if(supplyRaw!==null&&(String(supplyRaw)!==String(page.supply_amount)||decimals!==page.decimals))throw Error("Token supply changed during pagination. Restart the scan to avoid mixed-supply percentages.");
   supplyRaw=String(page.supply_amount);decimals=page.decimals;
  }
  scannedAccounts+=Number(page.account_count);pages++;
  for(const holder of page.holders){
   const owner=String(holder?.owner||"");
   if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(owner)||!/^\d+$/.test(String(holder?.amount??"")))throw Error("Holder page contained an invalid wallet or balance. No partial totals are shown.");
   const amount=BigInt(holder.amount);
   if(amount>0n)wallets.set(owner,(wallets.get(owner)||0n)+amount);
  }
  if(panel)panel.innerHTML='<div class="empty-note">Scanning complete on-chain holders… '+count(scannedAccounts)+' token accounts checked across '+pages+' pages. No partial totals are being presented.</div>';
  cursor=page.next_cursor||null;
 }while(cursor);
 if(supplyRaw===null||!Number.isInteger(decimals)||BigInt(supplyRaw)<=0n)throw Error("Token supply unavailable after holder pagination");
 const supply=BigInt(supplyRaw),ranked=[...wallets.entries()].sort((a,b)=>a[1]===b[1]?0:a[1]>b[1]?-1:1),top10=ranked.slice(0,10).reduce((sum,item)=>sum+item[1],0n);
 return {success:true,mode:"full",complete:true,source:"Solana public RPC · complete paginated on-chain scan",coverage:"complete-visible-token-accounts",holder_count:wallets.size,top10_percent:holderPercentClient(top10,supply),scanned_accounts:scannedAccounts,decimals,top_holders:ranked.slice(0,20).map(([owner,amount])=>({owner,amount:holderUiAmountClient(amount.toString(),decimals),percent_of_supply:holderPercentClient(amount,supply)})),fetched_at:new Date().toISOString()};
}
async function loadHolderProfile(c,mode='quick'){
 const request=++holderRequest;
 if(!c?.mint)return;
 const panel=$('[data-detail-panel="Holders"]');
 const base=HOLDER_PROFILE_API+'?token_address='+encodeURIComponent(c.mint);
 if(mode==='quick'){
  if(panel&&!renderKnownHolderFacts(c))panel.innerHTML='<div class="empty-note">Loading quick holder snapshot…</div>';
  try{
   const profile=await get(base+'&mode=quick',30000);
   if(request!==holderRequest||selected?.mint!==c.mint)return;
   if(profile?.success!==true||profile.complete!==false)throw Error(profile?.error||'Quick sample unavailable');
   renderQuickHolderProfile(profile);reportTab('Holders',true,'quick snapshot in');const sampleN=Number(profile.sample_wallet_count),known=Number(c.holders);if((sampleN>0&&sampleN<20)||(c.holdersComplete===true&&known>0&&known<300))loadHolderProfile(c,'full');
  }catch(error){
   if(request===holderRequest&&selected?.mint===c.mint&&panel)panel.innerHTML='<div class="empty-note">Quick holder sample unavailable. Open Holders to retry the on-chain scan.</div>';reportTab('Holders',false,'quick snapshot failed');
  }
  return;
 }
 try{
  const cached=JSON.parse(localStorage.getItem('pokobot.holders.full.v1:'+c.mint)||'null');
  if(cached?.complete===true&&Array.isArray(cached.top_holders)&&Number.isFinite(Number(cached.holder_count))&&cached.top10_percent!=null&&Number.isFinite(Number(cached.top10_percent))&&Number.isFinite(Number(cached.scanned_accounts))&&Date.now()-new Date(cached.fetched_at).getTime()<300000){
   if(request===holderRequest&&selected?.mint===c.mint){c.holders=cached.holder_count;c.top10Pct=Number.isFinite(Number(cached.top10_percent))&&cached.top10_percent!=null?Number(cached.top10_percent):null;c.holdersComplete=true;renderAll();maybeRefreshBrief();renderHolderProfile(cached)}
   return;
  }
 }catch{}
 if(panel)panel.innerHTML='<div class="empty-note">Starting complete on-chain holder scan…</div>';
 try{
  const profile=await loadCompleteHolderProfile(c,request,panel);
  if(!profile||request!==holderRequest||selected?.mint!==c.mint)return;
  c.holders=profile.holder_count;c.top10Pct=Number.isFinite(Number(profile.top10_percent))&&profile.top10_percent!=null?Number(profile.top10_percent):null;c.holdersComplete=profile.complete===true;renderAll();maybeRefreshBrief();
  try{localStorage.setItem('pokobot.holders.full.v1:'+c.mint,JSON.stringify(profile))}catch{}
  renderHolderProfile(profile);reportTab('Holders',true,(Number(profile?.holder_count)||Number(c.holders)||0)+' holders');
 }catch(error){
  if(request===holderRequest&&selected?.mint===c.mint&&panel)panel.innerHTML='<div class="empty-note">'+esc(error.message||'Complete holder scan unavailable')+'. No estimated or partial totals are shown.</div>';
 }
}
function setLocalSort(scope,mode){if(scope==='standings')standingsSort=mode;else discoverSort=mode;const nav=$('[data-sort-scope="'+scope+'"]');if(nav)nav.querySelectorAll('button[data-local-sort]').forEach(b=>b.classList.toggle('active',b.dataset.localSort===mode));if(scope==='standings')renderList($('#standingsRows'),standingsList(),mode);else renderList($('#trendingRows'),feedRows(mode),mode)}
function setFeed(tab){const mode=tab.dataset.feedTab;activeFeed=mode;$$('[data-feed-tab]').forEach(x=>x.classList.toggle('active',x===tab));const titles={New:'New pairs',Watch:'Saved',Migrated:'Migrated pairs','Recently launched':'Last 24 hours'};$('#feedTitle').textContent=titles[mode]||mode;renderFeed(mode)}
$('#coinRows').innerHTML='<div class="empty-note">Connecting to live Solana pools…</div>';$('#trendingRows').innerHTML='<div class="empty-note">Loading market activity…</div>';$('#standingsRows').innerHTML='<div class="empty-note">Loading movers…</div>';
const metaInflight=new Set();
function gatewayUrl(value){const raw=String(value||'').trim();if(!raw)return '';if(raw.startsWith('ipfs://'))return 'https://ipfs.filebase.io/ipfs/'+raw.slice(7);return raw.replace('https://ipfs.io/ipfs/','https://ipfs.filebase.io/ipfs/')}
function metaSocials(meta){const ext=meta?.extensions||{};return [['twitter',meta?.twitter||ext.twitter],['telegram',meta?.telegram||ext.telegram],['website',meta?.website||meta?.external_url||ext.website]].map(([type,url])=>{const href=safeExternalUrl(String(url||'').startsWith('http')?url:'');return href?{type,url:href}:null}).filter(Boolean)}
function paintDetailMeta(c){const el=$('#detailMeta');if(!el)return;const text=String(c?.description||'').replace(/\s+/g,' ').trim();el.hidden=!text;el.textContent=text}
function applyTokenMeta(mint,meta){if(!meta||typeof meta!=='object')return false;const image=gatewayUrl(meta.image||meta.image_uri||''),description=typeof meta.description==='string'?meta.description.replace(/\s+/g,' ').trim().slice(0,600):'',socials=metaSocials(meta);let changed=false;for(const list of [coins,newPoolCache,trendingPoolCache,poolCache]){const coin=list.find(c=>c.mint===mint);if(!coin)continue;if(image.startsWith('https://')&&image.length<500&&!coin.image){coin.image=image;changed=true}if(description&&!coin.description){coin.description=description;changed=true}if(socials.length&&!(coin.socials||[]).length){coin.socials=socials;changed=true}if(meta.name&&(!coin.name||coin.name==='Unknown token'||coin.name==='New token')){coin.name=String(meta.name).slice(0,40);changed=true}if(meta.symbol&&!coin.symbol){coin.symbol=String(meta.symbol).slice(0,12);changed=true}}if(selected?.mint===mint){const fresh=coins.find(c=>c.mint===mint);if(fresh)selected=fresh;paintDetailMeta(selected);lookTweet(selected);const about=$('[data-detail-panel="About"]');if(about&&!about.hidden)loadTokenAbout(selected);const avatar=$('#detailAvatar');if(avatar)avatar.innerHTML=tokenImageMarkup(selected,true)}return changed}
async function resolveLaunchImage(mint,uri){if(!mint||!uri||metaInflight.has(mint))return;metaInflight.add(mint);try{const target=gatewayUrl(uri);let meta=null;try{meta=await get(target,8000)}catch{}if(!meta?.image&&!meta?.description&&!ON_PAGES){try{meta=await get('/api/token-meta?uri='+encodeURIComponent(uri),8000)}catch{}}if(!meta?.image&&!meta?.description){try{meta=await get(INTEL_API_BASE+'/api/token-meta?uri='+encodeURIComponent(uri),6000)}catch{}}if(applyTokenMeta(mint,meta))renderAll()}catch{}finally{metaInflight.delete(mint)}}
let pumpSocket=null,pumpRetry=null;
function ingestPumpLaunch(raw){
 let msg;try{msg=JSON.parse(raw)}catch{return}
 if(msg?.txType!=='create'||typeof msg.mint!=='string'||!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(msg.mint))return;
 if(mayhemFlag(msg)){removeMayhemMint(msg.mint);return}
 const collections=[coins,newPoolCache,trendingPoolCache,poolCache];
 const existing=collections.flat().find(c=>c?.mint===msg.mint);
 if(existing){
  const uri=typeof msg.uri==='string'?msg.uri.slice(0,2048):'';
  const wallet=typeof msg.traderPublicKey==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(msg.traderPublicKey)?msg.traderPublicKey:'';
  const migrated=existing.migrated===true||existing.source==='Shrine live migration stream';
  const updated={...existing,uri:existing.uri||uri,deployer:existing.deployer||wallet,name:existing.name&&existing.name!=='Unknown token'?existing.name:String(msg.name||existing.name||'New token').slice(0,40),symbol:existing.symbol||String(msg.symbol||'').slice(0,12),created:existing.created||parseCreatedAt(msg.created_at??msg.createdAt??msg.timestamp??msg.time??null),firstSeenAt:existing.firstSeenAt||Date.now(),source:migrated?existing.source:'PumpPortal',dex:migrated?existing.dex:'pump',migrated};
  for(const collection of collections){const index=collection.findIndex(c=>c?.mint===msg.mint);if(index>=0)collection[index]={...collection[index],...updated,pool:collection[index].pool||updated.pool,price:Number(collection[index].price)>0?collection[index].price:updated.price,liquidity:Number(collection[index].liquidity)>0?collection[index].liquidity:updated.liquidity,volume:Number(collection[index].volume)>0?collection[index].volume:updated.volume};}
  if(!coins.some(c=>c?.mint===msg.mint))coins=[updated,...coins].slice(0,80);
  if(!migrated&&!newPoolCache.some(c=>c?.mint===msg.mint))newPoolCache=[updated,...newPoolCache].slice(0,80);
  writeCache();renderAll();if(uri)resolveLaunchImage(msg.mint,uri);return;
 }
 const sol=Number(msg.marketCapSol);
 const spent=Number(msg.solAmount);
 const coin={mint:msg.mint,name:String(msg.name||'New token').slice(0,40),symbol:String(msg.symbol||'').slice(0,12),marketCap:null,fdv:null,marketCapSol:Number.isFinite(sol)&&sol>0?sol:null,vSol:Number.isFinite(Number(msg.vSolInBondingCurve))?Number(msg.vSolInBondingCurve):null,price:0,volume:0,liquidity:0,change:null,created:parseCreatedAt(msg.created_at??msg.createdAt??msg.timestamp??msg.time??null),firstSeenAt:Date.now(),source:'PumpPortal',pool:'',dex:'pump',image:'',uri:typeof msg.uri==='string'?msg.uri.slice(0,2048):'',txns:{buys:0,sells:0},holdersComplete:false,deployer:typeof msg.traderPublicKey==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(msg.traderPublicKey)?msg.traderPublicKey:'',socials:[],devBuySol:Number.isFinite(spent)&&spent>0?spent:null};
 newPoolCache=[coin,...newPoolCache].slice(0,60);
 coins=[coin,...coins].slice(0,80);
 writeCache();renderAll();
 const launched=String(coin.symbol||'').trim().toLowerCase();
 if(launched.length>1){const prior=coins.find(x=>x.mint!==coin.mint&&String(x.symbol||'').trim().toLowerCase()===launched&&(watch.has(x.mint)||selected?.mint===x.mint));if(prior)pushAlert(prior,'Same ticker launched again')}
 if(coin.uri)resolveLaunchImage(coin.mint,coin.uri);
 const el=$('#marketStatus');
 if(el&&!String(el.textContent).includes('LIVE'))el.textContent='Solana · live launches';
}
function closePumpLaunches(){if(pumpRetry){clearTimeout(pumpRetry);pumpRetry=null}if(pumpSocket){const ws=pumpSocket;pumpSocket=null;try{ws.close(1000,'page inactive')}catch{}}}
function connectPumpLaunches(){
 if(document.visibilityState==='hidden')return;
 if(pumpSocket&&(pumpSocket.readyState===WebSocket.CONNECTING||pumpSocket.readyState===WebSocket.OPEN))return;
 try{pumpSocket=new WebSocket('wss://pumpportal.fun/api/data')}catch{return}
 pumpSocket.onopen=()=>{if(pumpRetry){clearTimeout(pumpRetry);pumpRetry=null}try{pumpSocket.send(JSON.stringify({method:'subscribeNewToken'}))}catch{}};
 pumpSocket.onmessage=e=>ingestPumpLaunch(e.data);
 pumpSocket.onclose=()=>{pumpSocket=null;if(document.visibilityState!=='hidden'&&!pumpRetry)pumpRetry=setTimeout(()=>{pumpRetry=null;connectPumpLaunches()},5000)};
}
const chartPointers=new Map();let chartPinch=0,chartPinchCount=0,chartPanX=0,chartPanStart=0,chartScaleDrag=false,chartTap=0;
document.addEventListener('pointerdown',event=>{const svg=event.target instanceof Element?event.target.closest('.chart-placeholder svg'):null;if(!svg||!chartView.candles.length)return;chartPointers.set(event.pointerId,{x:event.clientX,y:event.clientY});if(chartPointers.size===1){chartPanX=event.clientX;chartPanStart=chartView.start;const rect=svg.getBoundingClientRect();chartScaleDrag=(event.clientX-rect.left)/rect.width>0.86;const now=Date.now();if(now-chartTap<280){chartView.follow=true;chartView.yPad=0.12;chartView.count=Math.min(chartView.candles.length,48);chartView.start=Math.max(0,chartView.candles.length-chartView.count);drawChart()}chartTap=now}else if(chartPointers.size===2){const pts=[...chartPointers.values()];chartPinch=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y)||1;chartPinchCount=chartView.count}});
document.addEventListener('pointermove',event=>{if(!chartPointers.has(event.pointerId))return;const svg=document.querySelector('.chart-placeholder svg');if(!svg)return;event.preventDefault();const prev=chartPointers.get(event.pointerId);chartPointers.set(event.pointerId,{x:event.clientX,y:event.clientY});if(chartPointers.size>=2){const pts=[...chartPointers.values()],dist=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y)||1;chartView.count=chartPinchCount*(chartPinch/dist);chartView.follow=false}else if(chartScaleDrag){chartView.yPad=Math.max(0.02,Math.min(0.9,chartView.yPad+(event.clientY-prev.y)*0.003))}else{const rect=svg.getBoundingClientRect(),candlePx=Math.max(1,rect.width*.84/chartView.count);chartView.start=chartPanStart-(event.clientX-chartPanX)/candlePx;chartView.follow=false;chartView.cross=Math.round((((event.clientX-rect.left)/rect.width)*chartView.count)-.5)}clampChartView();drawChart()},{passive:false});
const endChartPointer=event=>{chartPointers.delete(event.pointerId);if(!chartPointers.size&&chartView.cross!=null){chartView.cross=null;drawChart()}};
document.addEventListener('pointerup',endChartPointer);document.addEventListener('pointercancel',endChartPointer);
document.addEventListener('wheel',event=>{const svg=event.target instanceof Element?event.target.closest('.chart-placeholder svg'):null;if(!svg)return;event.preventDefault();const rect=svg.getBoundingClientRect();zoomChart(event.deltaY>0?1.18:.84,Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width)))},{passive:false});
$$('[data-chart-zoom]').forEach(b=>b.addEventListener('click',()=>zoomChart(b.dataset.chartZoom==='in'?0.72:1.4,1)));
document.querySelector('[data-chart-latest]')?.addEventListener('click',()=>{chartView.follow=true;chartView.start=Math.max(0,chartView.candles.length-chartView.count);drawChart()});
document.querySelector('[data-chart-settings]')?.addEventListener('click',()=>{const panel=$('#chartSettings');if(panel)panel.hidden=!panel.hidden});
$$('[data-chart-mode]').forEach(b=>b.addEventListener('click',()=>{chartView.mode=b.dataset.chartMode;$$('[data-chart-mode]').forEach(x=>x.classList.toggle('active',x===b));drawChart()}));
$$('[data-chart-style]').forEach(b=>b.addEventListener('click',()=>{chartView.style=b.dataset.chartStyle;$$('[data-chart-style]').forEach(x=>x.classList.toggle('active',x===b));drawChart()}));
readCache();loadExitArm();connectShrineMarketStream();connectPumpLaunches();document.addEventListener('click',e=>{const target=e.target instanceof Element?e.target:e.target?.parentElement;if(!target)return;if(deskClick(e,target))return;const fundingBtn=target.closest('[data-wallet-funding]');if(fundingBtn){e.preventDefault();loadWalletFunding(fundingBtn.dataset.walletFunding,fundingBtn);return}const pairBtn=target.closest('[data-use-pair]');if(pairBtn&&selected){e.preventDefault();selected.pool=pairBtn.dataset.usePair||selected.pool;if(pairBtn.dataset.pairDex)selected.dex=pairBtn.dataset.pairDex;const liq=Number(pairBtn.dataset.pairLiq);if(liq>0)selected.liquidity=liq;showScreen('detail');loadChart(selected,chartRange);document.querySelector('.token-chart')?.scrollIntoView({block:'start'});return}const c=target.closest('[data-coin-mint]');if(c){e.preventDefault();const mint=c.dataset.coinMint;const byMint=coins.find(x=>String(x.mint)===String(mint));const index=Number(c.dataset.coinIndex);const coin=byMint||(Number.isInteger(index)?coins[index]:null);if(coin&&c.closest('#calloutCoinRows')){selected=coin;loadCallouts(coin);loadLinkedX(coin);document.querySelector('#calloutsRows')?.scrollIntoView({block:'start'});return}if(coin){try{showCoin(coin.mint)}catch(error){console.error('POKOBOT coin page failed to open',error);showScreen('detail');const title=$('#detailTitle');if(title)title.textContent=coin.name||coin.symbol||'Token';const symbol=$('#detailSymbol');if(symbol)symbol.textContent=(coin.symbol||'')+' · Solana';}}return}const s=target.closest('[data-screen]');if(s){e.preventDefault();showScreen(s.dataset.screen);return}const sort=target.closest('[data-local-sort]');if(sort){e.preventDefault();setLocalSort(sort.closest('[data-sort-scope]')?.dataset.sortScope,sort.dataset.localSort);return}const t=target.closest('[data-detail-tab]');if(t){e.preventDefault();$$('[data-detail-tab]').forEach(b=>b.classList.toggle('active',b===t));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!==t.dataset.detailTab);paintTabReport();const tab=t.dataset.detailTab;if(tab==='Holders'&&selected&&!tabFresh('Holders',45000))loadHolderProfile(selected,'quick');if(tab==='About'&&selected&&!tabFresh('About',300000))loadTokenAbout(selected);if(tab==='Intel'&&selected&&!tabFresh('Intel',180000))loadCoinBrief(selected);if(tab==='Pairs'&&selected&&!tabFresh('Pairs',120000))loadTokenPairs(selected);return}const scan=target.closest('[data-holder-scan]');if(scan&&selected){e.preventDefault();loadHolderProfile(selected,'full');return}const brief=target.closest('[data-ai-brief]');if(brief&&selected){e.preventDefault();const host=$('#coinBrief');if(host)host.hidden=false;loadCoinBrief(selected);return}} ,true);$$('[data-feed-tab]').forEach(b=>b.addEventListener('click',()=>setFeed(b)));$$('[data-range]').forEach(b=>b.addEventListener('click',()=>{$$('[data-range]').forEach(x=>x.classList.toggle('active',x===b));chartRange=b.dataset.range||b.textContent.trim().toLowerCase();if(selected)loadChart(selected,chartRange)}));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!=='Holders');
async function refreshSol(){if(document.visibilityState==='hidden')return;try{const d=await get(API+'/latest/dex/tokens/So11111111111111111111111111111111111111112',6000);const px=Number(d?.pairs?.[0]?.priceUsd);if(px>0&&px!==solUsd){solUsd=px;renderAll()}}catch{}}
const statAt=new Map();
function writeJupiterFacts(mint,row){if(!row)return;for(const list of [coins,newPoolCache,trendingPoolCache,poolCache]){const coin=list.find(x=>x.mint===mint);if(!coin)continue;const holders=Number(row.holderCount);if(holders>0){coin.holders=holders;coin.holdersComplete=false;coin.holdersSample=true;coin.holdersSource='Jupiter indexed asset metadata'}const dev=Number(row.audit?.devBalancePercentage);if(Number.isFinite(dev))coin.devPct=dev;const bund=Number(row.audit?.bundlerStats?.holdingPct);if(Number.isFinite(bund))coin.bundlerPct=bund;const bundWallets=row.audit?.bundlerStats?.wallets||row.audit?.bundlers;if(Array.isArray(bundWallets))coin.bundlerWallets=bundWallets.map(x=>typeof x==='string'?x:x?.address||x?.wallet).filter(Boolean);const devAddr=row.audit?.devAddress||row.audit?.devWallet||row.dev;if(typeof devAddr==='string'&&devAddr&&!coin.deployer)coin.deployer=devAddr;const top=Number(row.audit?.topHoldersPercentage);if(Number.isFinite(top))coin.top10Pct=top;const fees=Number(row.fees);if(fees>0)coin.fees=fees;if(row.twitter||row.website){const socials=[];if(row.twitter)socials.push({type:'twitter',url:row.twitter});if(row.website)socials.push({type:'website',url:row.website});coin.socials=socials}if(row.icon&&!coin.image)coin.image=row.icon;const s=row.stats1h||row.stats24h;if(s&&(Number(s.numBuys)||0)+(Number(s.numSells)||0)>0){coin.txns={buys:Number(s.numBuys)||0,sells:Number(s.numSells)||0};coin.txnsWindow=row.stats1h?'1h':'24h';coin.txnsSource='Jupiter indexed asset statistics'};if(Number(row.mcap)>0)coin.marketCap=Number(row.mcap)}if(selected?.mint===mint){const fresh=coins.find(x=>x.mint===mint);if(fresh)selected=fresh}}
function renderKnownHolderFacts(c){const panel=$('[data-detail-panel="Holders"]');if(!panel||!c)return false;const bits=[];if(Number(c.holders)>0)bits.push('<span>Holders <b>'+count(c.holders)+'</b></span>');if(Number.isFinite(Number(c.devPct)))bits.push('<span>Dev <b>'+pctLabel(c.devPct)+'</b></span>');if(Number.isFinite(Number(c.bundlerPct)))bits.push('<span>Bundlers <b>'+pctLabel(c.bundlerPct)+'</b></span>');if(Number.isFinite(Number(c.top10Pct)))bits.push('<span>Top 10 <b>'+pctLabel(c.top10Pct)+'</b></span>');if(!bits.length)return false;panel.innerHTML='<h3 class="audit-title">Indexed holder facts</h3><div class="holder-summary">'+bits.join('')+'</div><p class="muted">Jupiter datapi. The on-chain account list replaces this when the snapshot returns.</p>';return true}
async function fillCoinFacts(c){if(!c?.mint)return;if(Date.now()-(statAt.get(c.mint)||0)<15000&&Number(c.holders)>0)return;statAt.set(c.mint,Date.now());try{const rows=await get('https://datapi.jup.ag/v1/assets/search?query='+encodeURIComponent(c.mint),7000);const row=Array.isArray(rows)?rows.find(x=>x.id===c.mint):null;if(row)writeJupiterFacts(c.mint,row)}catch{}}
let coinFlow=0;
async function openCoinFlow(c){const token=++coinFlow,mint=c?.mint;if(!mint)return;const alive=()=>token===coinFlow&&selected?.mint===mint;loadTradeTape(c);const facts=fillCoinFacts(c);if(c.uri&&!c.description)resolveLaunchImage(mint,c.uri);if(c.pool)loadChart(c,chartRange);else $$('.chart-placeholder').forEach(box=>{box.innerHTML='<div class="muted" style="padding:18px">Matching this coin to a live pool…</div>'});await ensurePool(c);if(!alive())return;if(String(chartView.key||'').indexOf(mint)===-1)loadChart(c,chartRange);await facts;if(!alive())return;renderCoinStats(selected);paintDetailMeta(selected);const about=$('[data-detail-panel="About"]');if(about&&!about.hidden)loadTokenAbout(selected);const holders=$('[data-detail-panel="Holders"]');if(holders&&!holders.hidden)loadHolderProfile(selected,'quick');loadMintAuth(selected);lookTweet(selected);maybeRefreshBrief();renderAll()}
let rowStatsBusy=false;
async function loadRowStats(){if(rowStatsBusy||document.visibilityState==='hidden')return;const mints=[];youngBudget=2;const ranked=feedRows(activeFeed);for(const c of ranked){if(c?.mint&&!mints.includes(c.mint))mints.push(c.mint);if(mints.length>=8)break}if(!mints.length)return;rowStatsBusy=true;let changed=false;try{await Promise.all(mints.map(async mint=>{if(Date.now()-(statAt.get(mint)||0)<25000)return;statAt.set(mint,Date.now());try{const rows=await get('https://datapi.jup.ag/v1/assets/search?query='+encodeURIComponent(mint),7000);const row=Array.isArray(rows)?rows.find(x=>x.id===mint):null;if(!row){sampleYoungMint(mint);return}writeJupiterFacts(mint,row);changed=true;const held=coins.find(x=>x.mint===mint);if(held&&!(Number(held.holders)>0))sampleYoungMint(mint)}catch{}}))}finally{rowStatsBusy=false}if(changed)renderAll()}
loadPools(true).then(()=>loadMarket(true));setTimeout(archiveMarketBatch,12000);setInterval(archiveMarketBatch,300000);refreshSol();loadRowStats();setInterval(loadRowStats,20000);setInterval(refreshSol,120000);setInterval(()=>loadPools(),POLL_POOLS);setInterval(()=>loadMarket(),POLL_MARKET);let tapeAfter=0;async function pollPumpTape(){if(document.visibilityState==='hidden')return;try{const data=await get('/api/pump-tape?after='+tapeAfter,4000);if(!data?.ok||!Array.isArray(data.launches))return;for(const row of [...data.launches].reverse()){ingestPumpLaunch(JSON.stringify({txType:'create',mint:row.mint,name:row.name,symbol:row.symbol,marketCapSol:row.marketCapSol,vSolInBondingCurve:row.vSol,uri:row.uri,traderPublicKey:row.trader,is_mayhem_mode:row.is_mayhem_mode??row.isMayhemMode??row.mayhem}));if(Number(row.at)>tapeAfter)tapeAfter=Number(row.at)}}catch{}}if(!ON_PAGES){pollPumpTape();setInterval(pollPumpTape,1500)}chartTimer=setInterval(()=>{if(activeScreen==='detail'&&selected&&document.visibilityState==='visible'&&!chartBusy&&chartRange!=='1s')loadChart(selected,chartRange)},60000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){closePumpLaunches();closeShrineMarketStream();closeShrineStream();return}connectPumpLaunches();loadPools(true);loadMarket(true);refreshSol();loadRowStats();if(activeScreen==='standings')loadStandingsBoard();if(activeScreen==='detail'&&selected&&!chartBusy)loadChart(selected,chartRange)});
window.addEventListener('pagehide',()=>{closePumpLaunches();closeShrineMarketStream();closeShrineStream();if(cacheWriteTimer){clearTimeout(cacheWriteTimer);cacheWriteTimer=null;persistCache()}});

function loadWatch(){try{const v=JSON.parse(localStorage.getItem('pokobot.watch.v1')||'[]');return new Set(Array.isArray(v)?v.filter(x=>typeof x==='string'):[])}catch{return new Set()}}
function loadAlerts(){try{const v=JSON.parse(localStorage.getItem('pokobot.alerts.v1')||'[]');return Array.isArray(v)?v.filter(x=>x&&x.mint&&x.text):[]}catch{return []}}
function holderMarks(owner){if(!owner||!selected)return '';const marks=[];if(selected.deployer&&owner===selected.deployer)marks.push('dev');if(Array.isArray(selected.bundlerWallets)&&selected.bundlerWallets.includes(owner))marks.push('bundler');return marks.length?' <em class="mark">'+marks.join(' · ')+'</em>':''}
async function runJarvisDeepScan(c){
 if(!c?.mint)return;
 const text=$('#tradeBotText');
 if(text)text.textContent='Jarvis is refreshing market, chart, holder, authority, linked-post and evidence checks…';
 await Promise.allSettled([
  fillCoinFacts(c),
  ensurePool(c),
  loadChart(c,chartRange),
  loadHolderProfile(c,'quick'),
  loadMintAuth(c),
  lookTweet(c)
 ]);
 if(selected?.mint===c.mint){paintTradeBot(c);maybeRefreshBrief();renderCoinStats(c)}
 if(text)text.textContent='Jarvis deep scan complete. Verified evidence is shown in the Intel and Holders tabs.';
}
function deskClick(e,target){if(target.closest('[data-bot-scan]')){e.preventDefault();runJarvisDeepScan(selected);return true}if(target.closest('[data-bot-arm]')){e.preventDefault();toggleExitArm();return true}if(target.closest('[data-bot-explain]')){e.preventDefault();$$('[data-detail-tab]').forEach(b=>b.classList.toggle('active',b.dataset.detailTab==='Intel'));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!=='Intel');if(selected)loadCoinBrief(selected);document.querySelector('[data-detail-panel="Intel"]')?.scrollIntoView({block:'nearest'});return true}const watchBtn=target.closest('[data-watch]');if(watchBtn){e.preventDefault();e.stopPropagation();toggleWatch(watchBtn.dataset.watch);return true}const copyBtn=target.closest('[data-copy-mint]');if(copyBtn){e.preventDefault();copyMint();return true}if(target.closest('.deposit-button')){e.preventDefault();connectWallet();return true}if(target.closest('.notification-button')){e.preventDefault();toggleAlerts();return true}if(target.closest('[data-close-alerts]')){e.preventDefault();toggleAlerts(false);return true}if(target.closest('[data-feed-settings]')){e.preventDefault();const sheet=$('#feedSettings');if(sheet)sheet.hidden=!sheet.hidden;return true}if(target.closest('[data-sol-filter]')){e.preventDefault();solOnly=!solOnly;document.querySelector('[data-sol-filter]')?.classList.toggle('active',solOnly);renderAll();return true}const amt=target.closest('[data-buy-sol]');if(amt){e.preventDefault();setBuyAmount(Number(amt.dataset.buySol));return true}if(target.closest('#buyConfirm')){e.preventDefault();confirmBuy();return true}const jump=target.closest('[data-alert-mint]');if(jump){e.preventDefault();toggleAlerts(false);showCoin(jump.dataset.alertMint);return true}return false}
function toggleWatch(mint){if(!mint)return;if(watch.has(mint))watch.delete(mint);else watch.add(mint);try{localStorage.setItem('pokobot.watch.v1',JSON.stringify([...watch]))}catch{}renderAll()}
function copyMint(){const mint=selected?.mint;if(!mint)return;const done=()=>{const btn=document.querySelector('[data-copy-mint]');if(!btn)return;btn.textContent='Copied';setTimeout(()=>{btn.textContent='Copy mint'},900)};const fallback=()=>{const ta=document.createElement('textarea');ta.value=mint;document.body.appendChild(ta);ta.select();try{document.execCommand('copy');done()}catch{}ta.remove()};if(navigator.clipboard?.writeText)navigator.clipboard.writeText(mint).then(done).catch(fallback);else fallback()}
function paintAlerts(){const sheet=$('#alertSheet');const btn=document.querySelector('.notification-button');if(btn){btn.classList.toggle('has-alerts',alerts.length>0);btn.setAttribute('data-count',String(alerts.length))}if(!sheet||sheet.hidden)return;sheet.innerHTML='<div class="desk-sheet-head"><b>Alerts</b><button type="button" data-close-alerts>Close</button></div>'+(alerts.length?alerts.map(a=>'<button type="button" class="alert-row" data-alert-mint="'+esc(a.mint)+'"><b>'+esc(a.name||'Coin')+'</b><span>'+esc(a.text)+'</span><small>'+esc(ago(a.at))+'</small></button>').join(''):'<p class="muted">No alerts yet. Saved coins and the open coin are watched for a skip verdict, the curve crossing 80%, a graduation, a dev sell, the same ticker launching again, a dev balance jump of 5 points, or liquidity falling by 40%.</p>')}
function toggleAlerts(force){const sheet=$('#alertSheet');if(!sheet)return;sheet.hidden=force===false?true:force===true?false:!sheet.hidden;paintAlerts()}
function scanAlerts(){if(document.visibilityState==='hidden')return;const care=new Set(watch);if(selected?.mint)care.add(selected.mint);for(const mint of care){const c=coins.find(x=>x.mint===mint);if(!c)continue;const prev=alertSeen.get(mint);const cur={curve:curvePct(c),dev:Number(c.devPct),liq:Number(c.liquidity),level:tradeVerdict(c).level};alertSeen.set(mint,cur);if(!prev)continue;if(prev.level!=='skip'&&cur.level==='skip')pushAlert(c,'Trade bot says skip');if(prev.curve!=null&&cur.curve!=null&&prev.curve<80&&cur.curve>=80)pushAlert(c,'Bonding curve crossed 80%');if(Number.isFinite(prev.dev)&&Number.isFinite(cur.dev)&&cur.dev-prev.dev>=5)pushAlert(c,'Dev balance jumped '+(cur.dev-prev.dev).toFixed(0)+' pts');if(prev.liq>1000&&cur.liq>0&&cur.liq<=prev.liq*0.6)pushAlert(c,'Liquidity dropped to '+fmt(cur.liq))}}
function pushAlert(c,text){const id=c.mint+'|'+text;if(alerts.some(a=>a.id===id&&Date.now()-Number(a.at)<6*3600000))return;alerts.unshift({id,mint:c.mint,name:c.symbol||c.name,text,at:Date.now()});if(alerts.length>20)alerts.length=20;try{localStorage.setItem('pokobot.alerts.v1',JSON.stringify(alerts))}catch{}paintAlerts()}
async function sampleYoungMint(mint){const coin=coins.find(x=>x.mint===mint);if(!coin||coin.holdersSampled||youngBudget<=0)return;if(Number(coin.holders)>0&&coin.holdersComplete)return;coin.holdersSampled=true;youngBudget--;try{const profile=await get(HOLDER_PROFILE_API+'?token_address='+encodeURIComponent(mint)+'&mode=quick',20000);if(profile?.success!==true)return;const n=Number(profile.sample_wallet_count);if(n>0&&!(Number(coin.holders)>0&&coin.holdersComplete)){coin.holders=n;coin.holdersComplete=false;coin.holdersSample=true}const top=Number(profile.sample_top10_percent);if(Number.isFinite(top)&&!Number.isFinite(Number(coin.top10Pct)))coin.top10Pct=top;renderAll()}catch{}}
async function loadMintAuth(c){if(!c?.mint||c.mintAuthKnown||c.mintAuthPending)return;c.mintAuthPending=true;const payload=JSON.stringify({jsonrpc:'2.0',id:1,method:'getAccountInfo',params:[c.mint,{encoding:'jsonParsed'}]});for(const rpc of ['https://solana-rpc.publicnode.com','https://api.mainnet-beta.solana.com']){try{const r=await fetch(rpc,{method:'POST',headers:{'content-type':'application/json'},body:payload,signal:AbortSignal.timeout(8000)});const body=await r.json();const program=body?.result?.value?.data?.program;const info=body?.result?.value?.data?.parsed?.info;if(!info||(program!=='spl-token'&&program!=='spl-token-2022'))continue;c.mintAuthority=info.mintAuthority||null;c.freezeAuthority=info.freezeAuthority||null;const fee=(info.extensions||[]).find(x=>x.extension==='transferFeeConfig');const bps=Number(fee?.state?.newerTransferFee?.transferFeeBasisPoints);c.transferFeeBps=Number.isFinite(bps)?bps:0;c.mintAuthKnown=true;c.mintAuthError=false;if(selected?.mint===c.mint){renderCoinStats(selected);maybeRefreshBrief();const about=$('[data-detail-panel="About"]');if(about&&!about.hidden)loadTokenAbout(selected)}return}catch{}}c.mintAuthPending=false;c.mintAuthError=true;if(selected?.mint===c.mint){const about=$('[data-detail-panel="About"]');if(about&&!about.hidden)loadTokenAbout(selected)}}
async function loadStandingsBoard(){if(document.visibilityState==='hidden'||standingsBusy)return;standingsBusy=true;try{const pages=await Promise.all([1,2,3].map(page=>get(GT+'/networks/solana/trending_pools?page='+page+'&include=base_token',12000).catch(()=>null)));const rows=[];for(const page of pages){if(!Array.isArray(page?.data))continue;const tokenMap=Object.fromEntries((page.included||[]).map(x=>[x.id,x]));for(const pool of page.data){const coin=normalizePool(pool,tokenMap);if(coin?.mint&&coin.pool)rows.push(coin)}}const uniq=rows.filter((x,i,a)=>a.findIndex(y=>y.mint===x.mint)===i);if(uniq.length){standingsBoard=uniq.slice(0,90);if(activeScreen==='standings')renderAll()}}finally{standingsBusy=false}}
const SOL_MINT='So11111111111111111111111111111111111111112';
function walletProvider(){return window.phantom?.solana||window.solana||window.solflare||window.backpack?.solana||null}
function paintWallet(){const btn=document.querySelector('.deposit-button');if(btn){btn.disabled=false;btn.removeAttribute('aria-disabled');btn.textContent=walletKey?walletKey.slice(0,4)+'…'+walletKey.slice(-4):'Wallet'}const avatar=document.querySelector('.avatar');if(avatar&&walletKey)avatar.textContent=walletKey.slice(0,1).toUpperCase()}
async function connectWallet(){const provider=walletProvider();const note=$('#buyQuote');if(!provider?.connect){if(note)note.textContent='No wallet is available in this browser. Open POKOBOT inside Phantom or Solflare to sign. Nothing is sent until you approve it there.';return}try{const res=await provider.connect();walletKey=String(res?.publicKey||provider.publicKey||'');paintWallet();if(note)note.textContent='Wallet connected. Get a quote, then confirm. The wallet still has to approve the transaction.'}catch{if(note)note.textContent='Wallet connection was cancelled. Nothing was sent.'}}
function setBuyAmount(v){buySol=Number(v)||0.1;buyQuote=null;$$('[data-buy-sol]').forEach(b=>b.classList.toggle('active',Number(b.dataset.buySol)===buySol));const confirm=$('#buyConfirm');if(confirm)confirm.textContent='Get quote';const note=$('#buyQuote');if(note)note.textContent=buySol+' SOL selected. Get a quote, then confirm in the wallet. Nothing is sent until you approve it.'}
async function jupOrder(inputMint,outputMint,amount,taker){
 const params=new URLSearchParams({inputMint,outputMint,amount:String(amount),taker,slippageBps:'100'});
 const targets=[...(ON_PAGES?[INTEL_API_BASE+'/api/swap/order?'+params.toString()]:['/api/swap/order?'+params.toString()]),'https://lite-api.jup.ag/swap/v1/quote?'+params.toString()];
 let last='Quote unavailable';
 for(const url of targets){try{const r=await fetch(url,{method:'GET',headers:{accept:'application/json'}});const data=await r.json().catch(()=>null);if(r.ok&&data)return data;last=data?.error||data?.message||('HTTP '+r.status)}catch(error){last=error?.message||'fetch failed'}}
 throw Error(String(last).slice(0,180));
}
async function jupExecute(signedTransaction,requestId,lastValidBlockHeight){
 const payload={signedTransaction,requestId,lastValidBlockHeight};
 const targets=[...(ON_PAGES?[INTEL_API_BASE+'/api/swap/execute']:['/api/swap/execute'])];
 let last='Transaction execution unavailable';
 for(const url of targets){try{const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify(payload)});const data=await r.json().catch(()=>null);if(r.ok&&data)return data;last=data?.error||data?.message||('HTTP '+r.status)}catch(error){last=error?.message||'fetch failed'}}
 throw Error(String(last).slice(0,180));
}
async function confirmBuy(){if(buyBusy)return;const note=$('#buyQuote'),btn=$('#buyConfirm');if(!selected?.mint){if(note)note.textContent='Open a coin first.';return}if(!walletKey){await connectWallet();if(!walletKey)return}if(!buyQuote){buyBusy=true;if(btn)btn.textContent='Quoting…';try{const amount=Math.round(buySol*1e9);const order=await jupOrder(SOL_MINT,selected.mint,amount,walletKey);const transaction=order?.transaction||order?.swapTransaction;if(!transaction||!order?.requestId)throw Error(order?.error||'No executable route was returned');buyQuote=order;if(note)note.textContent='Quote ready: '+buySol+' SOL. '+(order?.priceImpactPct!=null?'Impact '+order.priceImpactPct+'%. ':'')+'Tap confirm to open your wallet.';if(btn)btn.textContent='Confirm in wallet'}catch(error){buyQuote=null;if(note)note.textContent='Quote failed. '+String(error.message||error).slice(0,160);if(btn)btn.textContent='Get quote'}finally{buyBusy=false}return}buyBusy=true;if(btn)btn.textContent='Waiting for wallet…';try{const provider=walletProvider();if(!provider?.signTransaction&&!provider?.signAndSendTransaction)throw Error('This wallet cannot sign transactions from the page');const mod=await import('https://esm.sh/@solana/web3.js@1.98.0');const transaction=buyQuote.transaction||buyQuote.swapTransaction;if(!transaction)throw Error('Jupiter returned no transaction');const raw=Uint8Array.from(atob(transaction),ch=>ch.charCodeAt(0));const tx=mod.VersionedTransaction.deserialize(raw);let sig='';if(provider.signTransaction){const signed=await provider.signTransaction(tx);const bytes=signed?.serialize? signed.serialize():Uint8Array.from(atob(typeof signed==='string'?signed:''),ch=>ch.charCodeAt(0));const signedTransaction=bytes instanceof Uint8Array?bytes:tx.serialize();const encoded=btoa(String.fromCharCode(...signedTransaction));const result=await jupExecute(encoded,buyQuote.requestId,buyQuote.lastValidBlockHeight);sig=String(result?.signature||result?.txid||result?.transactionSignature||'')}else{const sent=await provider.signAndSendTransaction(tx);sig=typeof sent==='string'?sent:String(sent?.signature||'')}if(note)note.innerHTML=sig?'Submitted. <a href="https://solscan.io/tx/'+encodeURIComponent(sig)+'" target="_blank" rel="noopener noreferrer">View transaction</a>':'Submitted to the wallet.';buyQuote=null;if(btn)btn.textContent='Get quote'}catch(error){const msg=String(error?.message||error);if(note)note.textContent=(/reject|cancel|denied|closed/i.test(msg)?'Wallet closed the request. Nothing was sent.':'Buy was not submitted. ')+msg.slice(0,160);if(btn)btn.textContent='Confirm in wallet'}finally{buyBusy=false}}
function bootDesk(){paintWallet();paintAlerts();const search=$('#coinSearch');if(search)search.addEventListener('input',()=>{searchQuery=search.value.trim().slice(0,48);renderAll()});const liq=$('#minLiq'),capIn=$('#minCap');const apply=()=>{minLiq=Math.max(0,Number(liq?.value)||0);minCap=Math.max(0,Number(capIn?.value)||0);renderAll()};liq?.addEventListener('change',apply);capIn?.addEventListener('change',apply);loadStandingsBoard();setInterval(()=>loadStandingsBoard(),60000);setInterval(()=>scanAlerts(),5000)}
bootDesk();

})();
