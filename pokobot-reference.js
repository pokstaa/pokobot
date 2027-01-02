(()=>{'use strict';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];

const CACHE_KEY='pokobot.livefeed.v2',MAYHEM_KEY='pokobot.mayhem.mints.v1',POLL_MARKET=120000,POLL_POOLS=30000;
const excludedMayhemMints=loadMayhemMints();
const renderedSignatures=new WeakMap();
let cacheWriteTimer=null;
let coins=[],activeFeed='New',discoverSort='Trending',standingsSort='Movers',activeScreen='coins',selected=null,lastMarketAt=0,lastPoolsAt=0,marketBusy=false,poolsBusy=false,chartBusy=false,chartRequest=0,chartRange='1h',chartTimer=null,poolCache=[],newPoolCache=[],trendingPoolCache=[],migratedPoolCache=[],holderRequest=0,coinBriefRequest=0,coinFlow=0,liveTrades=[];
let solOnly=false,minLiq=0,minCap=0,searchQuery='',standingsBoard=[],standingsBusy=false,youngBudget=0,buySol=0.1,buyQuote=null,buyQuotedAt=0,buyBusy=false,walletKey='',exitArm=null,exitBusy=false,exitHoldUntil=0,tradeSide='buy',sellPct=1,caseMint='';
const watch=loadWatch(),alerts=loadAlerts(),alertSeen=new Map();
const holderFullInflight=new Set();

const INTEL_API_BASE=(window.POKOBOT_API_BASE||(location.hostname.endsWith('github.io')?'https://pokobot-intel.calebpoko12.workers.dev':'')).replace(/\/$/,'');
const AUDIT_CHECK_REFRESH_VERSION=5;
const ON_PAGES=location.hostname.endsWith('github.io');
const HOLDER_PROFILE_API=INTEL_API_BASE+'/api/holder-profile';
const holderAvatarCache=new Map();
const holderAvatarInflight=new Map();
let calloutRequest=0;const calloutCache=new Map(),coinBriefCache=new Map();let xIntelTimer=null,perpsRequest=0,perpsTimer=null,perpsCache=null;

const fmt=(n,d=2)=>{n=Number(n);if(!Number.isFinite(n))return '—';if(n>=1e9)return '$'+(n/1e9).toFixed(2)+'B';if(n>=1e6)return '$'+(n/1e6).toFixed(2)+'M';if(n>=1e3)return '$'+(n/1e3).toFixed(1)+'K';if(n>=1)return '$'+n.toFixed(d);if(n>0)return '$'+n.toPrecision(3);return '—'};
const pct=n=>n===null||n===undefined||n===''||!Number.isFinite(Number(n))?'—':(Number(n)>=0?'+':'')+Number(n).toFixed(1)+'%';
const count=n=>{n=Number(n);if(!Number.isFinite(n))return '—';if(n>=1e6)return (n/1e6).toFixed(1)+'M';if(n>=1e3)return (n/1e3).toFixed(1)+'K';return String(Math.round(n))};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ago=t=>{const n=Date.now()-new Date(t||0).getTime();if(!Number.isFinite(n)||n<0)return '—';if(n<60000)return Math.max(1,Math.floor(n/1000))+'s';if(n<3600000)return Math.floor(n/60000)+'m';if(n<86400000)return Math.floor(n/3600000)+'h';return Math.floor(n/86400000)+'d'};
async function get(url,timeout=9000){const c=new AbortController(),timer=setTimeout(()=>c.abort(),timeout);try{const r=await fetch(url,{signal:c.signal,cache:'default'});if(!r.ok)throw Error('HTTP '+r.status);return await r.json()}finally{clearTimeout(timer)}}
async function getFresh(url,timeout=9000){const c=new AbortController(),timer=setTimeout(()=>c.abort(),timeout);try{const r=await fetch(url,{signal:c.signal,cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);return await r.json()}finally{clearTimeout(timer)}}
async function postHolderPage(mint,program,cursor,timeout=30000){const c=new AbortController(),timer=setTimeout(()=>c.abort(),timeout);try{const r=await fetch(INTEL_API_BASE+'/api/holder-profile/page?program='+encodeURIComponent(String(program)),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({token_address:mint,cursor:cursor||null}),signal:c.signal,cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);return await r.json()}finally{clearTimeout(timer)}}
function mayhemFlag(record){if(!record||typeof record!=='object')return false;for(const [key,value] of Object.entries(record))if(/mayhem/i.test(key)&&(value===true||value===1||value==='true'||value==='1'))return true;return ['pool','platform','launchpad','mode','type'].some(key=>typeof record[key]==='string'&&/mayhem/i.test(record[key]))}
function isMayhemMode(coin){return coin?.isMayhemMode===true||mayhemFlag(coin)||mayhemFlag(coin?.raw)}
function loadMayhemMints(){try{const rows=JSON.parse(localStorage.getItem(MAYHEM_KEY)||'[]');return new Set(Array.isArray(rows)?rows.filter(mint=>typeof mint==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)):[])}catch{return new Set()}}
function saveMayhemMints(){try{localStorage.setItem(MAYHEM_KEY,JSON.stringify([...excludedMayhemMints]))}catch{}}
function withoutMayhem(rows){let changed=false;const visible=(Array.isArray(rows)?rows:[]).filter(coin=>{if(!coin?.mint)return false;const mint=String(coin.mint);if(isMayhemMode(coin)){if(!excludedMayhemMints.has(mint)){excludedMayhemMints.add(mint);changed=true}return false}return !excludedMayhemMints.has(mint)});if(changed)saveMayhemMints();return visible}
function purgeMayhemTokens(){const wasSelected=selected&&isMayhemMode(selected);coins=withoutMayhem(coins);newPoolCache=withoutMayhem(newPoolCache);trendingPoolCache=withoutMayhem(trendingPoolCache);migratedPoolCache=withoutMayhem(migratedPoolCache);poolCache=withoutMayhem(poolCache);standingsBoard=withoutMayhem(standingsBoard);if(wasSelected){selected=null;if(activeScreen==='detail')showScreen('coins')}}
function removeMayhemMint(mint){excludedMayhemMints.add(String(mint));saveMayhemMints();const keep=rows=>rows.filter(coin=>coin?.mint!==mint);coins=keep(coins);newPoolCache=keep(newPoolCache);trendingPoolCache=keep(trendingPoolCache);migratedPoolCache=keep(migratedPoolCache);poolCache=keep(poolCache);standingsBoard=keep(standingsBoard);if(selected?.mint===mint){selected=null;if(activeScreen==='detail')showScreen('coins')}writeCache();renderAll()}
function readCache(){try{const c=JSON.parse(localStorage.getItem(CACHE_KEY)||'null');if(c?.coins?.length){const age=Date.now()-Number(c.at||0);coins=withoutMayhem(c.coins).slice(0,80);newPoolCache=withoutMayhem(c.newPools).slice(0,80);trendingPoolCache=withoutMayhem(c.trendingPools).slice(0,80);migratedPoolCache=withoutMayhem(c.migratedPools).slice(0,80);poolCache=[...newPoolCache,...trendingPoolCache,...migratedPoolCache].filter((x,i,a)=>a.findIndex(y=>y.mint===x.mint)===i);renderAll();status(age>300000?'Old cached market data · refreshing live':'Cached market data · refreshing live');}}catch{}}
function persistCache(){try{purgeMayhemTokens();localStorage.setItem(CACHE_KEY,JSON.stringify({at:Date.now(),coins:withoutMayhem(coins).slice(0,60),newPools:withoutMayhem(newPoolCache).slice(0,60),trendingPools:withoutMayhem(trendingPoolCache).slice(0,60),migratedPools:withoutMayhem(migratedPoolCache).slice(0,60)}))}catch{}}
function writeCache(){if(cacheWriteTimer)return;cacheWriteTimer=setTimeout(()=>{cacheWriteTimer=null;persistCache()},350)}
function status(s){const el=$('.feed-tools span');if(el)el.textContent='Solana · '+s;const market=$('#marketStatus');if(market)market.textContent=s}
function merge(list){const map=new Map();for(const c of [...withoutMayhem(list),...withoutMayhem(coins)]){if(!c?.mint)continue;const old=map.get(c.mint);if(!old){map.set(c.mint,{...c});continue}const merged={...old,...c,isMayhemMode:isMayhemMode(old)||isMayhemMode(c)};merged.marketUpdatedAt=Math.max(Number(old.marketUpdatedAt)||0,Number(c.marketUpdatedAt)||0)||null;for(const key of ['price','liquidity','volume','marketCap','marketCapSol','fdv','priceNative','vSol','devBuySol'])if(!(Number(c[key])>0)&&Number(old[key])>0)merged[key]=old[key];for(const key of ['change','change1h'])if(!Number.isFinite(Number(c[key])))merged[key]=old[key];for(const key of ['image','uri','deployer','pool','migrationPool','oldPool','url','quoteSymbol','dex','name','symbol','created','socials','txns','holders','holdersComplete','firstSeenAt'])if((c[key]==null||c[key]===''||(Array.isArray(c[key])&&!c[key].length))&&old[key]!=null)merged[key]=old[key];if(isMintFallbackName(c.name)&&old.name&&!isMintFallbackName(old.name))merged.name=old.name;for(const key of ['feesSol','feesUsd','feesReported','holdersReported','top10Pct','snipersPct','devPct','bundlerPct'])if((c[key]==null||c[key]==='')&&old[key]!=null)merged[key]=old[key];for(const key of ['deployerLaunchesBefore','deployerGraduationsBefore','deployerGapSeconds','deployerLaunchesLastDay','buyersFirst10s','bundleSupplyShare','netSol','netSol1h','buySol','sellSol','tradesInWindow','largestBuySol','earlyConcentrationShare','dustShare','curveProgress'])if((c[key]==null||c[key]==='')&&old[key]!=null)merged[key]=old[key];if(old.migrated||c.migrated){merged.migrated=true;merged.migrationPool=c.migrationPool||old.migrationPool||c.pool||old.pool||'';merged.pool=merged.migrationPool||merged.pool}const launchSources=['PumpData'];if(launchSources.includes(old.source)&&!launchSources.includes(c.source))merged.source=old.source;map.set(c.mint,merged)}coins=[...map.values()].map(c=>{if(!c.raw)return c;const {raw,...rest}=c;return rest}).sort(newestFirst).slice(0,60);purgeMayhemTokens();writeCache();renderAll()}

function pumpDataRows(payload){if(Array.isArray(payload))return payload;if(Array.isArray(payload?.launches)){const columns=Array.isArray(payload.columns)?payload.columns:[],prices=Array.isArray(payload.prices)?payload.prices:[];return payload.launches.map((record,index)=>{const row=Array.isArray(record)&&columns.length?Object.fromEntries(columns.map((column,i)=>[column,record[i]])):record;if(!row||typeof row!=='object'||Array.isArray(row))return null;const price=prices[index];return Array.isArray(price)?{...row,market_cap_sol_now:price[0]??row.market_cap_sol_now,market_cap_usd_now:price[1]??row.market_cap_usd_now,price_sol:price[2]??row.price_sol,venue_now:price[3]??row.venue_now,curve_progress:price[4]??row.curve_progress}:row}).filter(Boolean)}if(Array.isArray(payload?.new)||Array.isArray(payload?.hot))return [...(payload.new||[]),...(payload.hot||[])];for(const key of ['events','coins','tokens','data','results','items'])if(Array.isArray(payload?.[key]))return payload[key];return []}
function parseCreatedAt(value){if(value==null||value==='')return null;const numeric=typeof value==='number'||(/^\d{9,13}$/.test(String(value).trim()))?Number(value):NaN;const date=Number.isFinite(numeric)?new Date(numeric<1e12?numeric*1000:numeric):new Date(value);return Number.isNaN(date.getTime())?null:date.toISOString()}
function newestFirst(a,b){const at=Date.parse(a?.created||'');const bt=Date.parse(b?.created||'');const av=Number.isFinite(at)?at:(Number(a?.firstSeenAt)||-Infinity),bv=Number.isFinite(bt)?bt:(Number(b?.firstSeenAt)||-Infinity);return bv-av}
function isMintFallbackName(value){return typeof value==='string'&&/^Mint [1-9A-HJ-NP-Za-km-z]{4}…[1-9A-HJ-NP-Za-km-z]{4}$/.test(value)}

function readBorshString(data,offset){if(offset+4>data.length)return null;const len=data[offset]|(data[offset+1]<<8)|(data[offset+2]<<16)|(data[offset+3]<<24);const start=offset+4;if(len<0||len>512||start+len>data.length)return null;const text=new TextDecoder().decode(data.subarray(start,start+len)).replace(/\0/g,'').trim();return {text,next:start+len}}
function parseToken2022Identity(bytes){if(!bytes||bytes.length<170||bytes[165]!==1)return null;let offset=166;while(offset+4<=bytes.length){const type=bytes[offset]|(bytes[offset+1]<<8),len=bytes[offset+2]|(bytes[offset+3]<<8),start=offset+4;if(len<0||start+len>bytes.length)return null;if(type===19){const name=readBorshString(bytes,start+64);if(!name?.text)return null;const symbol=readBorshString(bytes,name.next);if(!symbol)return null;const uri=readBorshString(bytes,symbol.next);return {name:name.text.slice(0,64),symbol:symbol.text.slice(0,16),uri:uri?.text||''}}offset=start+len}return null}
const identityCache=new Map();let identityBusy=false;
function needsOnchainIdentity(c){return !!(c?.mint&&!identityCache.has(c.mint)&&(isMintFallbackName(c.name)||!c.symbol||!c.uri))}
function applyOnchainIdentity(mint,id){if(!id)return false;let changed=false;const lists=[coins,newPoolCache,trendingPoolCache,migratedPoolCache,poolCache];for(const list of lists){const coin=list.find(c=>c?.mint===mint);if(!coin)continue;if(id.name&&isMintFallbackName(coin.name)){coin.name=id.name;changed=true}if(id.symbol&&!coin.symbol){coin.symbol=id.symbol;changed=true}if(id.uri&&!coin.uri){coin.uri=id.uri;changed=true}coin.identitySource='Token-2022 metadata on the mint account'}if(selected?.mint===mint){if(id.name&&isMintFallbackName(selected.name))selected.name=id.name;if(id.symbol&&!selected.symbol)selected.symbol=id.symbol;if(id.uri&&!selected.uri){selected.uri=id.uri;changed=true}selected.identitySource='Token-2022 metadata on the mint account';const title=$('#detailTitle');if(title)title.textContent=selected.name||selected.symbol||'Token';const sym=$('#detailSymbol');if(sym)sym.textContent=selected.symbol||'Solana'}return changed}
async function enrichVisibleIdentities(extra){if(identityBusy)return;const rows=[];const push=c=>{if(needsOnchainIdentity(c)&&!rows.some(x=>x.mint===c.mint))rows.push(c)};push(extra);push(selected);for(const c of feedRows().slice(0,16))push(c);const batch=rows.slice(0,8);if(!batch.length)return;identityBusy=true;try{const result=await solRpc('getMultipleAccounts',[batch.map(c=>c.mint),{encoding:'base64'}]);const values=result?.value;if(!Array.isArray(values))return;let changed=false;for(let i=0;i<batch.length;i++){const coin=batch[i],data=values[i]?.data,b64=Array.isArray(data)?data[0]:'';let bytes=null;try{bytes=b64?Uint8Array.from(atob(b64),ch=>ch.charCodeAt(0)):null}catch{bytes=null}const id=bytes?parseToken2022Identity(bytes):null;identityCache.set(coin.mint,id||{empty:true});if(applyOnchainIdentity(coin.mint,id)){changed=true;if(id?.uri)resolveLaunchImage(coin.mint,id.uri)}}if(changed){renderAll();if(selected)renderCoinStats(selected)}}finally{identityBusy=false}}
function preferredImageSource(c){const direct=typeof c?.image==='string'&&c.image.startsWith('https://')&&c.image.length<500?c.image:'';let host='';try{host=new URL(direct).hostname.toLowerCase()}catch{}const ok=/(^|\.)((images\.pump\.fun)|(ipfs\.io)|(cf-ipfs\.com)|(gateway\.pinata\.cloud)|(pump\.mypinata\.cloud)|(arweave\.net)|(metadata\.pumployer\.fun))$/.test(host);if(ok)return direct;return c?.mint?'https://images.pump.fun/coin-image/'+encodeURIComponent(c.mint):''}
function normalizePumpData(row){
 const mint=row?.mint||row?.token_mint||row?.address||row?.ca;
 if(!mint||!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(String(mint)))return null;
 const n=(...values)=>{for(const value of values){const x=Number(value);if(value!=null&&value!==''&&Number.isFinite(x))return x}return 0};
 const optional=(...values)=>{for(const value of values){if(value==null||value==='')continue;const x=Number(value);if(Number.isFinite(x))return x}return null};
 const created=parseCreatedAt(row.created_at||row.created||row.timestamp||row.block_time||row.launch_time||row.at||row.ts||null);
 const seenRaw=Number(row.first_seen_at||row.firstSeenAt),firstSeenAt=Number.isFinite(seenRaw)&&seenRaw>0?(seenRaw<1e12?seenRaw*1000:seenRaw):(Date.parse(created)||Date.now());
 const buyersInWindow=Array.isArray(row.buyers_in_window)?row.buyers_in_window.length:optional(row.buyers_in_window);
 return {
  mint:String(mint),pool:row.pool||row.pool_address||row.pair_address||row.pair?.address||'',
  firstSeenAt,
  name:row.name||row.token_name||row.symbol||('Mint '+String(mint).slice(0,4)+'…'+String(mint).slice(-4)),symbol:row.symbol||row.ticker||'',
  price:n(row.price_usd,row.price),priceNative:n(row.price_sol,row.price_native),quoteSymbol:row.price_sol!=null?'SOL':'',
  liquidity:n(row.liquidity_usd,row.liquidity),volume:n(row.volume_24h_usd,row.volume_24h,row.volume_usd),
  change:n(row.change_24h_pct,row.price_change_24h,row.change_24h)||null,created,source:'PumpData',
  image:row.image_url||row.image||row.icon||null,uri:row.uri||row.metadata_uri||row.metadataUri||null,
  marketCap:n(row.market_cap_usd_now,row.market_cap_usd,row.market_cap,row.mcap_usd),
  marketCapSol:n(row.market_cap_sol_now,row.market_cap_sol),curveProgress:optional(row.curve_progress),
  migrated:!!row.migrated_at||row.migrated===true,
  netSol:optional(row.net_sol),netSol1h:optional(row.net_sol_1h),buySol:optional(row.buy_sol),sellSol:optional(row.sell_sol),
  buyersInWindow,tradesInWindow:n(row.trades),largestBuySol:optional(row.largest_buy_sol),
  feesSol:optional(row.fees_sol,row.total_fees_sol,row.fee_sol),feesUsd:optional(row.total_fees_usd,row.fees_usd),feesReported:optional(row.fees),
  holdersReported:optional(row.holder_count,row.holders_count,row.holders),
  top10Pct:optional(row.top10_holders_pct,row.top_10_holders_pct,row.top10_pct,row.top10_holders_percent),
  snipersPct:optional(row.snipers_holdings_pct,row.snipers_pct,row.sniper_pct,row.sniper_holdings_pct),
  devPct:optional(row.dev_holdings_pct,row.developer_holdings_pct,row.dev_pct),
  bundlerPct:optional(row.bundlers_holdings_pct,row.bundlers_pct,row.bundler_pct,row.bundle_supply_pct),
  earlyConcentrationShare:optional(row.early_concentration_share),dustShare:optional(row.dust_share),
  graduated:row.graduated===true,fdv:n(row.fdv_usd,row.fdv),
  txns:{buys:n(row.buys_24h,row.buys),sells:n(row.sells_24h,row.sells)},
  deployer:row.deployer?.address||row.deployer||row.creator||row.payer||null,
  buyersFirst10s:optional(row.buyers_first_10s,row.buyers_10s),bundleSupplyShare:optional(row.bundle_supply_share,row.bundle),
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
 return {...base,pool:migrationPool,migrationPool,oldPool:String(row?.old_pool||row?.pump_pool||''),migrated:true,source:'PumpData migration',dex:'PumpSwap',firstSeenAt:Date.parse(parseCreatedAt(row?.at||row?.timestamp||null)||'')||Date.now(),created:parseCreatedAt(row?.created_at||row?.created||row?.timestamp||null)||base.created};
}
let pumpDataBusy=null,lastPumpDataAt=0,lastPumpLaunchAt=0,lastPumpTrendAt=0;
const PUMPDATA_LAUNCH_CURSOR_KEY='pokobot.pumpdata.launch.cursor.v1',PUMPDATA_EVENT_CURSOR_KEY='pokobot.pumpdata.event.cursor.v1';
function readPumpCursor(key,lookbackSeconds){const now=Math.floor(Date.now()/1000),maxAge=key===PUMPDATA_EVENT_CURSOR_KEY?3000:23*3600;try{const value=Number(localStorage.getItem(key));return Number.isFinite(value)&&value>0&&value<=now&&now-value<maxAge?Math.floor(value):now-lookbackSeconds}
catch{return now-lookbackSeconds}}
function savePumpCursor(key,value){const n=Number(value);if(Number.isFinite(n)&&n>0){try{localStorage.setItem(key,String(Math.floor(n)))}catch{}}}
async function loadPumpData(){
 if(pumpDataBusy)return pumpDataBusy;
 if(Date.now()-lastPumpDataAt<30000)return {launches:0,trending:0,migrated:0,cached:true};
 lastPumpDataAt=Date.now();
 pumpDataBusy=(async()=>{
  const launchCursor=readPumpCursor(PUMPDATA_LAUNCH_CURSOR_KEY,23*3600);
  const eventCursor=readPumpCursor(PUMPDATA_EVENT_CURSOR_KEY,50*60);
  const fetchLaunches=Date.now()-lastPumpLaunchAt>=120000;
  if(fetchLaunches)lastPumpLaunchAt=Date.now();
  const fetchTrending=Date.now()-lastPumpTrendAt>=120000;
  if(fetchTrending)lastPumpTrendAt=Date.now();
  const [launchResult,trendResult,eventResult]=await Promise.allSettled([
   fetchLaunches?get(INTEL_API_BASE+'/api/free/pumpdata/launches?t='+launchCursor,10000):Promise.resolve(null),
   fetchTrending?get(INTEL_API_BASE+'/api/free/pumpdata/trending?window=6h',10000):Promise.resolve(null),
   get(INTEL_API_BASE+'/api/free/pumpdata/events?since='+eventCursor+'&kinds=create,graduation,migration,dev_sell',10000)
  ]);
  const launchPayload=launchResult.status==='fulfilled'&&launchResult.value?.ok?launchResult.value.data:null;
  const trendPayload=trendResult.status==='fulfilled'&&trendResult.value?.ok?trendResult.value.data:null;if(Number(trendPayload?.sol_usd)>0)solUsd=Number(trendPayload.sol_usd);
  const eventPayload=eventResult.status==='fulfilled'&&eventResult.value?.ok?eventResult.value.data:null;
  if(launchPayload?.next_since)savePumpCursor(PUMPDATA_LAUNCH_CURSOR_KEY,launchPayload.next_since);
  if(eventPayload?.next_since)savePumpCursor(PUMPDATA_EVENT_CURSOR_KEY,eventPayload.next_since);
  const launches=pumpDataRows(launchPayload),trends=pumpDataRows(trendPayload),eventRows=pumpDataRows(eventPayload);
  const launchRecords=withoutMayhem(launches.map(normalizePumpData));
  const createEvents=withoutMayhem(eventRows.filter(row=>String(row.kind||row.type||row.event||'').toLowerCase()==='create').map(normalizePumpData));
  const freshLaunchRecords=[...launchRecords,...createEvents].filter(Boolean);
  const freshTrends=withoutMayhem(trends.map(normalizePumpData));
  const freshMigrations=withoutMayhem(eventRows.filter(row=>/migration|migrate/i.test(String(row.kind||row.type||row.event||''))).map(row=>normalizePumpDataMigration({...row,migrated:true})));
  const mergeByMint=(existing,incoming)=>{const byMint=new Map(withoutMayhem(existing).map(c=>[c.mint,c]));for(const c of withoutMayhem(incoming)){const old=byMint.get(c.mint);byMint.set(c.mint,old?{...old,...c,isMayhemMode:isMayhemMode(old)||isMayhemMode(c),pool:old.migrated?(old.migrationPool||old.pool||c.pool):(c.pool||old.pool),migrationPool:old.migrated?(old.migrationPool||old.pool||c.pool):old.migrationPool,oldPool:old.oldPool||c.oldPool,migrated:!!(old.migrated||c.migrated),source:c.migrated?'PumpData migration':'PumpData',price:c.price||old.price,liquidity:c.liquidity||old.liquidity,image:c.image||old.image,uri:c.uri||old.uri,name:isMintFallbackName(c.name)&&old.name&&!isMintFallbackName(old.name)?old.name:c.name,symbol:c.symbol||old.symbol,deployer:c.deployer||old.deployer,marketCap:c.marketCap||old.marketCap,marketCapSol:c.marketCapSol||old.marketCapSol,volume:c.volume||old.volume,created:c.created||old.created,firstSeenAt:old.firstSeenAt||c.firstSeenAt,deployerLaunchesBefore:c.deployerLaunchesBefore||old.deployerLaunchesBefore,deployerGraduationsBefore:c.deployerGraduationsBefore||old.deployerGraduationsBefore,deployerGapSeconds:c.deployerGapSeconds||old.deployerGapSeconds,deployerLaunchesLastDay:c.deployerLaunchesLastDay||old.deployerLaunchesLastDay,buyersFirst10s:c.buyersFirst10s||old.buyersFirst10s,bundleSupplyShare:c.bundleSupplyShare||old.bundleSupplyShare,netSol:c.netSol||old.netSol,netSol1h:c.netSol1h||old.netSol1h,buySol:c.buySol||old.buySol,sellSol:c.sellSol||old.sellSol,tradesInWindow:c.tradesInWindow||old.tradesInWindow,largestBuySol:c.largestBuySol||old.largestBuySol,curveProgress:c.curveProgress??old.curveProgress}:c)}return [...byMint.values()].sort((a,b)=>new Date(b.created||0)-new Date(a.created||0)).slice(0,100)};
  const freshLaunches=mergeByMint([],freshLaunchRecords);
  if(freshLaunches.length)newPoolCache=mergeByMint(newPoolCache,freshLaunches);
  if(freshTrends.length)trendingPoolCache=mergeByMint(trendingPoolCache,freshTrends);
  if(freshMigrations.length){
   const byMint=new Map(migratedPoolCache.map(c=>[c.mint,c]));
   for(const c of freshMigrations){const old=byMint.get(c.mint);byMint.set(c.mint,old?{...old,...c,pool:c.migrationPool||c.pool,migrationPool:c.migrationPool||old.migrationPool,migrated:true}:c)}
   migratedPoolCache=[...byMint.values()].sort(newestFirst).slice(0,100);
  }
  purgeMayhemTokens();
  const combined=[...freshLaunches,...freshTrends,...freshMigrations];
  if(combined.length){poolCache=[...newPoolCache,...trendingPoolCache,...migratedPoolCache].filter((x,i,a)=>a.findIndex(y=>y.mint===x.mint)===i);merge(combined);renderAll()}
  return {launches:freshLaunches.length,trending:freshTrends.length,migrated:freshMigrations.length};
 })();
 try{return await pumpDataBusy}finally{pumpDataBusy=null}
}
async function loadPools(force=false){
 if(document.visibilityState==='hidden'||poolsBusy||(!force&&Date.now()-lastPoolsAt<POLL_POOLS))return;
 poolsBusy=true;
 try{
  const pump=await loadPumpData();
  poolCache=[...newPoolCache,...trendingPoolCache,...migratedPoolCache].filter((x,i,a)=>a.findIndex(y=>y.mint===x.mint)===i);
  enrichMissingTokenNames(poolCache);
  if(poolCache.length)merge(poolCache);
  enrichVisibleIdentities();
  if(!newPoolCache.length&&!pump.launches)status('Pump.fun launch feed unavailable · retrying');
  else status('Pump.fun launches · '+newPoolCache.length+' tokens · '+new Date().toLocaleTimeString());
  renderAll();
 }catch(error){console.warn('POKOBOT PumpData discovery unavailable',error);status('Pump.fun feed delayed · cached data shown');renderAll()}
 finally{lastPoolsAt=Date.now();poolsBusy=false}
}
async function loadMarket(force=false){
 if(document.visibilityState==='hidden'||marketBusy||(!force&&Date.now()-lastMarketAt<POLL_MARKET))return;
 const addresses=[...new Set([...coins,...poolCache].map(c=>c.mint).filter(Boolean))].slice(0,50);
 if(!addresses.length){await loadPools(true);return}
 marketBusy=true;
 try{
  for(let i=0;i<addresses.length;i+=50){
   const mints=addresses.slice(i,i+50);
   const body=await get(INTEL_API_BASE+'/api/free/pumpdata/price?mints='+encodeURIComponent(mints.join(',')),8000);
   const payload=body?.data||{};if(Number(payload.sol_usd)>0)solUsd=Number(payload.sol_usd);
   const sourceRows=payload.prices??payload.rows??payload.tokens??payload.data??payload;const rows=Array.isArray(sourceRows)?sourceRows:Object.entries(sourceRows||{}).filter(([k,v])=>/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(k)&&v&&typeof v==='object').map(([mint,v])=>({...v,mint}));
   const fresh=[];
   for(let j=0;j<rows.length;j++){
    const row=rows[j]||{},mint=String(row.mint||row.token_mint||row.address||mints[j]||'');
    if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint))continue;
    const old=coins.find(c=>c.mint===mint)||poolCache.find(c=>c.mint===mint)||{};
    const mcUsd=Number(row.market_cap_usd??row.mcap_usd??row.marketCapUsd),mcSol=Number(row.market_cap_sol??row.mcap_sol??row.marketCapSol);
    const priceSol=Number(row.price_sol??row.priceSol),priceUsd=Number(row.price_usd??row.priceUsd??row.usd_price);
    fresh.push({...old,mint,price:Number.isFinite(priceUsd)&&priceUsd>0?priceUsd:(Number(old.price)>0?Number(old.price):0),priceNative:Number.isFinite(priceSol)&&priceSol>0?priceSol:Number(old.priceNative)||0,marketCap:Number.isFinite(mcUsd)&&mcUsd>0?mcUsd:Number(old.marketCap)||0,marketCapSol:Number.isFinite(mcSol)&&mcSol>0?mcSol:Number(old.marketCapSol)||0,curveProgress:row.curve_progress??old.curveProgress,venue:row.venue??old.venue,marketUpdatedAt:Date.now(),source:'PumpData'});
   }
   if(fresh.length)merge(fresh);
  }
  lastMarketAt=Date.now();status('Pump.fun market refresh · '+new Date().toLocaleTimeString());
 }catch(e){status('Pump.fun price refresh delayed · cached values shown')}
 finally{marketBusy=false}
}
function tokenImageMarkup(c,detail=false){const fallback=esc((c.symbol||c.name||'?').slice(0,2).toUpperCase()),direct=preferredImageSource(c),params=new URLSearchParams({mint:c.mint||'',symbol:(c.symbol||c.name||'?').slice(0,12)});if(direct)params.set('source',direct);const proxy=INTEL_API_BASE+'/api/token-image?'+params.toString();const src=proxy;return '<span class="ph">'+fallback+'</span><img data-token-image="1" data-mint="'+esc(c.mint||'')+'" data-fallback-text="'+fallback+'" data-proxy-src="'+esc(proxy)+'" data-image-status="proxied" src="'+esc(src)+'" alt="" decoding="async" referrerpolicy="no-referrer"'+(detail?' style="width:100%;height:100%;object-fit:cover;border-radius:10px"':'')+'>'}
document.addEventListener('error',function(e){const img=e.target;if(!(img instanceof HTMLImageElement)||!img.hasAttribute('data-token-image'))return;if(!img.dataset.fallback){const mint=img.dataset.mint||'';img.dataset.fallback='1';img.src=img.dataset.proxySrc||'/api/token-image?mint='+encodeURIComponent(img.dataset.mint)+'&symbol='+encodeURIComponent(img.dataset.fallbackText||'?');return}if(img.dataset.fallback==='1'){img.dataset.fallback='2';const label=(img.dataset.fallbackText||'?').replace(/[^A-Z0-9]/gi,'').slice(0,3)||'?';const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="24" fill="#171717"/><text x="64" y="75" text-anchor="middle" font-family="Arial,sans-serif" font-size="42" font-weight="700" fill="#b7b7b7">'+label+'</text></svg>';img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);return}const holder=img.parentElement;if(holder){holder.textContent=img.dataset.fallbackText||'?';holder.setAttribute('aria-label','Token image unavailable')}} ,true);
let solUsd=0;
function usdCap(c){const mc=Number(c?.marketCap);if(mc>0)return mc;const px=Number(c?.price);if(px>0&&(c?.source==='PumpData'||String(c?.mint||'').endsWith('pump')))return px*1e9;const sol=Number(c?.marketCapSol);if(sol>0&&solUsd>0)return sol*solUsd;const fdv=Number(c?.fdv);if(!(fdv>0))return 0;const age=Date.now()-new Date(c?.created||0).getTime();if(age>=0&&age<6*3600000&&fdv>2e6)return 0;return fdv}
function capText(c){const usd=usdCap(c);if(usd>0)return fmt(usd);return '—'}
function capMarkup(c){const age=Date.now()-new Date(c?.created||0).getTime(),move=Number.isFinite(Number(c?.change))?Number(c.change):Number(c?.change1h),show=Number.isFinite(move)&&Math.abs(move)>=0.05&&Math.abs(move)<120&&!(age>=0&&age<45*60*1000),pill=show?'<span class="pump-chg '+(move>=0?'up':'down')+'">'+(move>=0?'↑ ':'↓ ')+Math.abs(move).toFixed(1)+'%</span>':'';return '<b class="pump-mc">'+capText(c)+'</b>'+pill}
function riskNote(c){const liq=Number(c?.liquidity),cap=usdCap(c),buys=Number(c?.txns?.buys)||0,sells=Number(c?.txns?.sells)||0,total=buys+sells,parts=[];if(liq>0&&cap>0&&liq/cap<0.05)parts.push('Thin liquidity');if(total>=8){const share=Math.round(buys/total*100);if(share>=80||share<=25)parts.push(share+'% buys')}if(c?.mintAuthKnown&&c.mintAuthority)parts.push('Mint authority on');if(c?.mintAuthKnown&&c.freezeAuthority)parts.push('Freeze on');if(Number(c?.transferFeeBps)>0)parts.push('Transfer fee '+Number(c.transferFeeBps)+' bps');if(Number(c?.top10Pct)>=25)parts.push('Top 10 '+Math.round(Number(c.top10Pct))+'%');if(Number(c?.devPct)>=5)parts.push('Dev holds '+Math.round(Number(c.devPct))+'%');if(Number(c?.bundlerPct)>=10)parts.push('Bundlers '+Math.round(Number(c.bundlerPct))+'%');if(Number(c?.devBuySol)>=2)parts.push('Dev bought '+Number(c.devBuySol).toFixed(1)+' SOL at launch');const sym=String(c?.symbol||'').trim().toLowerCase();if(sym.length>1){const n=coins.filter(x=>x.mint!==c.mint&&String(x.symbol||'').trim().toLowerCase()===sym).length;if(n)parts.push('Same ticker ×'+(n+1))}return parts.join(' · ')}

function auditMetric(label,value,source=''){
 const known=value!==null&&value!==undefined&&value!=='';
 return '<div class="audit-metric'+(known?'':' audit-missing')+'"><span>'+esc(label)+'</span><b>'+esc(known?String(value):'Not available')+'</b>'+(source?'<small>'+esc(source)+'</small>':'')+'</div>';
}
function coinAuditCardsMarkup(c){
 const fees=c.feesSol!=null?Number(c.feesSol).toFixed(3)+' SOL':(c.feesUsd!=null?Number(c.feesUsd).toFixed(2)+' USD':(c.feesReported!=null?String(c.feesReported)+' · source reported':null));
 const holders=c.holdersComplete===true?count(c.holders):(c.holdersReported!=null?count(c.holdersReported):(c.holdersSampled!=null?count(c.holdersSampled)+' sampled':null));
 const holderSource=c.holdersComplete===true?'RPC-derived unique owners · full visible-account scan':(c.holdersReported!=null?'PumpData reported':(c.holdersSampled!=null?'Solana RPC · largest-account sample, not total holders':'Requires holder count data'));
 const top10=c.top10Pct!=null&&Number.isFinite(Number(c.top10Pct))?(c.top10Source==='sample'?'~':'')+Number(c.top10Pct).toFixed(1)+'%':null;
 const topSource=c.holdersComplete===true?'RPC-derived · full visible-account scan':(c.top10Source==='sample'?'Largest-account sample':'PumpData / on-chain data');
 const snipers=c.snipersPct!=null&&Number.isFinite(Number(c.snipersPct))?Number(c.snipersPct).toFixed(1)+'%':(c.buyersFirst10s!=null&&Number.isFinite(Number(c.buyersFirst10s))?count(c.buyersFirst10s)+' wallets':null);
 const dev=c.devPct!=null&&Number.isFinite(Number(c.devPct))?Number(c.devPct).toFixed(1)+'%':null;
 const bundleValue=c.bundlerPct!=null?Number(c.bundlerPct):(c.bundleSupplyShare!=null?Number(c.bundleSupplyShare)*100:null),bundlers=bundleValue!=null&&Number.isFinite(bundleValue)?bundleValue.toFixed(1)+'%':null;
 return '<div class="audit-metrics-grid">'+auditMetric('Fees',fees,fees?'PumpData':'Not supplied by current market response')+auditMetric('Holders',holders,holderSource)+auditMetric('Top 10 holders',top10,topSource)+auditMetric('Snipers',snipers,snipers?(c.snipersPct!=null?'PumpData reported sniper holdings':'PumpData first-10-second buyer count; not a wallet-classification result'):'Requires early-wallet transaction evidence')+auditMetric('Dev holdings',dev,dev?(c.devPctSource||'Creator wallet token share'):'Creator holdings not verified')+auditMetric('Bundlers',bundlers,bundlers?(c.bundlerPct!=null?'PumpData reported bundler share':'PumpData · first-10-second buyers supply share'):'Bundle supply share not supplied')+'</div>';
}
function coinAuditMarkup(c){
 const state=c.mintAuthKnown===true?'ON-CHAIN CHECKED':(c.mintAuthError?'RPC UNAVAILABLE':'MINT CHECK PENDING');
 return '<section class="coin-audit"><button type="button" class="coin-audit-toggle" data-audit-toggle="'+esc(c.mint)+'"><span><b>Token audit</b><small>'+state+' · Pump.fun audit fields</small></span><span>＋</span></button><div class="coin-audit-panel" data-audit-panel="'+esc(c.mint)+'" hidden>'+coinAuditCardsMarkup(c)+'<p class="audit-source">Fees and launch metrics: PumpData when supplied. Holder concentration: on-chain holder scan. Mint configuration: Solana public RPC. Missing figures are not treated as zero or as a pass.</p><a href="https://solscan.io/token/'+encodeURIComponent(c.mint)+'" target="_blank" rel="noopener noreferrer">Inspect token on Solscan ↗</a></div></section>';
}


function applyPumpCheckFields(c,check){if(!c||!check||typeof check!=='object')return;const launch=check.launch&&typeof check.launch==='object'?check.launch:{};const bundle=launch.bundle_at_creation||{};const copies=launch.copies||{};if(copies.name&&isMintFallbackName(c.name))c.name=String(copies.name).slice(0,64);if(copies.symbol&&!c.symbol)c.symbol=String(copies.symbol).slice(0,16);if(launch.deployer?.address&&!c.deployer)c.deployer=launch.deployer.address;const asPct=v=>{const n=Number(v);return Number.isFinite(n)?(n>=0&&n<=1?n*100:n):null};const insider=asPct(launch.insider_supply_share);if(insider!=null){c.insiderPct=insider;c.insiderSource='PumpData · deployer and first buyers still holding'}const reserve=Number(launch.sol_reserve_now);if(Number.isFinite(reserve)&&reserve>=0){c.poolReserveSol=reserve;if(!(Number(c.liquidity)>0)&&solUsd>0&&reserve>0){c.liquidity=reserve*solUsd;c.liquiditySource='PumpData SOL reserve × live SOL price'}}const topBuyer=asPct(bundle.top_buyer_share);if(topBuyer!=null)c.topBuyerPct=topBuyer;if(Array.isArray(bundle.wallets))c.bundlerWallets=bundle.wallets.map(w=>w&&w.address).filter(a=>typeof a==='string');const early=launch.early_buyers_hold||check.early_buyers_hold;const earlyShare=asPct(early&&early.share_at_graduation);if(earlyShare!=null)c.earlyGradShare=earlyShare;if(Array.isArray(check.answer))c.pumpAnswers=check.answer.map(x=>String(x)).filter(Boolean).slice(0,8);if(Array.isArray(check.flags))c.pumpFlags=check.flags;if(check.rules_say)c.rulesSay=String(check.rules_say);c.pumpCheckedAt=Date.now()}
function refreshCoinAudit(c){
 const current=document.querySelector('[data-audit-panel="'+CSS.escape(c.mint)+'"]');
 if(current){const wasOpen=!current.hidden,wrap=document.createElement('div');wrap.innerHTML=coinAuditMarkup(c);const next=wrap.querySelector('.coin-audit'),old=current.closest('.coin-audit');if(old&&next){old.replaceWith(next);const panel=next.querySelector('.coin-audit-panel');if(panel)panel.hidden=!wasOpen}}
 if(selected?.mint===c.mint){const about=$('[data-detail-panel="About"]');if(about&&!about.hidden)loadTokenAbout(c)}
}

async function loadCoinAuditEvidence(c){
 if(!c?.mint||c.auditHolderPending)return;
 const needProfile=!c.auditHolderLoaded,needCheck=c.auditPumpDataCheckVersion!==AUDIT_CHECK_REFRESH_VERSION||!(Number(c.auditPumpDataCheckedAt)>0&&Date.now()-Number(c.auditPumpDataCheckedAt)<60000);
 if(!needProfile&&!needCheck)return;
 loadMintAuth(c);
 c.auditHolderPending=true;
 const pct=value=>{const n=Number(value);return Number.isFinite(n)?(n>=0&&n<=1?n*100:n):null};
 const pick=(...values)=>{for(const value of values){if(value==null||value==='')continue;const n=Number(value);if(Number.isFinite(n))return n}return null};
 try{
  const tasks=[];
  if(needProfile)tasks.push(get(HOLDER_PROFILE_API+'?token_address='+encodeURIComponent(c.mint)+'&mode=quick',20000));
  if(needCheck)tasks.push(get(INTEL_API_BASE+'/api/free/pumpdata/check?mint='+encodeURIComponent(c.mint),12000));
  const results=await Promise.allSettled(tasks);
  let index=0;
  if(needProfile){
   const result=results[index++];
   if(result.status==='fulfilled'){
    c.auditHolderLoaded=true;
    const profile=result.value;
    if(profile?.success===true&&profile.complete===false){
     if(Number.isFinite(Number(profile.sample_wallet_count)))c.holdersSampled=Number(profile.sample_wallet_count);
     const top=profile.sample_top10_percent;
     if(top!==null&&top!==undefined&&Number.isFinite(Number(top))){c.top10Pct=Number(top);c.top10Source='sample'}
    }
   }
  }
  if(needCheck){
   const result=results[index++];
   if(result.status==='fulfilled'&&result.value?.ok===true){
    const check=result.value.data||{},now=check.now||check.current||check.market||{},launch=check.launch||check,bundle=check.bundle_at_creation||check.bundle||launch.bundle_at_creation||{},deployer=check.deployer||launch.deployer||{};
    const holders=pick(now.holders,now.holder_count,check.holders,check.holder_count);
    if(holders!=null)c.holdersReported=holders;
    const top10=pct(pick(now.top10_pct,now.top10_share,now.top10_holders_pct,now.top_10_holders_pct,check.top10_pct,check.top10_share,check.top10_holders_pct));
    if(top10!=null){c.top10Pct=top10;c.top10Source='PumpData live check'}
    const snipers=pct(pick(now.snipers_holdings_pct,now.snipers_pct,now.sniper_pct,check.snipers_holdings_pct,check.snipers_pct));
    if(snipers!=null)c.snipersPct=snipers;
    const dev=pct(pick(now.dev_holdings_pct,now.developer_holdings_pct,now.deployer_holdings_pct,check.dev_holdings_pct,check.developer_holdings_pct,check.deployer_holdings_pct));
    if(dev!=null)c.devPct=dev;
    const feesSol=pick(now.fees_sol,now.fees_paid_sol,now.fees_12h_sol,check.fees_sol,check.fees_paid_sol);
    const feesUsd=pick(now.fees_usd,now.fees_paid_usd,now.fees_12h_usd,check.fees_usd,check.fees_paid_usd);
    if(feesSol!=null)c.feesSol=feesSol;else if(feesUsd!=null)c.feesUsd=feesUsd;
    const early=pick(bundle.buyers_first_10s,check.buyers_first_10s);
    if(early!=null)c.buyersFirst10s=early;
    const share=pick(bundle.supply_share,bundle.bundle_supply_share,check.bundle_supply_share);
    if(share!=null)c.bundleSupplyShare=share;
    const launches=pick(deployer.launches,check.deployer_launches_before),grads=pick(deployer.graduations,check.deployer_graduations_before);
    if(launches!=null)c.deployerLaunchesBefore=launches;
    if(grads!=null)c.deployerGraduationsBefore=grads;
    c.auditPumpDataCheckVersion=AUDIT_CHECK_REFRESH_VERSION;c.auditPumpDataCheckedAt=Date.now();
    applyPumpCheckFields(c,check);renderCoinStats(c);
   }
  }
 }catch{}
 c.auditHolderPending=false;
 refreshCoinAudit(c);
 if(document.querySelector('#coinRows [data-coin-mint="'+CSS.escape(c.mint)+'"]'))renderFeed(activeFeed);
}
function curvePct(c){const vSol=Number(c?.vSol);if(Number.isFinite(vSol)&&vSol>=29)return Math.max(0,Math.min(100,(vSol-30)/85.005*100));const mc=Number(c?.marketCapSol);if(!(Number.isFinite(mc)&&mc>=27&&mc<450))return null;return Math.max(0,Math.min(100,(Math.sqrt(mc*32.19)-30)/85.005*100))}
function coinHtml(c,i,mode){
 const age=ago(c.created),image=tokenImageMarkup(c),tx=c.txns||{},buys=Number(tx.buys)||0,sells=Number(tx.sells)||0,total=buys+sells,vol=Number(c.volume),mc=capText(c),move=mode==='Movers'&&Number.isFinite(Number(c.change1h))?Number(c.change1h):null;
 const pctN=n=>!Number.isFinite(Number(n))?'':(Math.abs(Number(n))<0.5?'0':String(Math.round(Number(n))))+'%';
 const socials=(c.socials||[]).slice(0,2).map(s=>{const url=safeExternalUrl(s.url||s.href||s.link);return url?'<a class="coin-social" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" aria-label="'+(s.type==='twitter'?'X':'Website')+'">'+(s.type==='twitter'?'𝕏':'◎')+'</a>':'<span class="coin-social">'+(s.type==='twitter'?'𝕏':'◎')+'</span>'}).join('');
 const signals=[];
 const holderCount=Number(c.holders)>0?c.holders:c.holdersReported;
 if(Number(holderCount)>0)signals.push('<span class="signal-holder" title="'+(c.holdersComplete===true?'Verified holder scan':c.holdersReported!=null?'PumpData reported holder count':'Estimated holder count')+'"><i>♟</i>'+(c.holdersComplete===true||c.holdersReported!=null?'':'~')+count(holderCount)+'</span>');
 if(Number.isFinite(c.snipersPct))signals.push('<span class="signal-green signal-sniper" title="Sniper holdings"><i>⌖</i>'+pctN(c.snipersPct)+'</span>');
 if(Number.isFinite(c.top10Pct))signals.push('<span class="signal-green signal-top10" title="Top ten holder share"><i>♛</i>'+pctN(c.top10Pct)+'</span>');
 if(Number.isFinite(c.devPct))signals.push('<span class="signal-green signal-dev" title="Developer share"><i>♟</i>'+pctN(c.devPct)+'</span>');
 const bundleInline=c.bundlerPct!=null?Number(c.bundlerPct):(c.bundleSupplyShare!=null?Number(c.bundleSupplyShare)*100:null);
 if(bundleInline!=null&&Number.isFinite(bundleInline))signals.push('<span class="signal-green signal-bundle" title="PumpData first-10-second supply share"><i>♣</i>'+pctN(bundleInline)+'</span>');
 if(Number(c.buyersFirst10s)>0)signals.push('<span class="signal-green signal-early" title="Wallets buying in the first 10 seconds"><i>⌖</i>'+count(c.buyersFirst10s)+'</span>');
 
 const star='<span class="star'+(watch.has(c.mint)?' on':'')+'" data-watch="'+esc(c.mint)+'" role="button" aria-label="Save coin">'+(watch.has(c.mint)?'★':'☆')+'</span>';
 const value=(label,val)=>'<span class="coin-value"><i>'+label+'</i><b>'+val+'</b></span>';
 const top=(vol>0?value('V',fmt(vol)):'')+(mc!=='—'?value('MC',mc):'');
 const feeValue=c.feesSol??c.feesUsd??c.feesReported??c.fees,fee=Number(feeValue)>0?value('F',c.feesSol!=null?Number(c.feesSol).toFixed(3):c.feesUsd!=null?Number(c.feesUsd).toFixed(2):Number(feeValue)>=1000?fmt(feeValue):Number(feeValue).toFixed(Number(feeValue)>=100?0:3)):'';
 const bar=total>0?'<span class="coin-flow" title="'+count(buys)+' buys / '+count(sells)+' sells"><i style="width:'+(buys/total*100).toFixed(1)+'%"></i><i style="width:'+(sells/total*100).toFixed(1)+'%"></i></span>':'';
 const txLine=total>0?value('TX',count(total)):'';
 const moveHtml=move!=null?'<span class="coin-move '+(move>=0?'positive':'negative')+'">'+pct(move)+'</span>':'';
 const curve=curvePct(c),curveHtml=curve==null?'':'<span class="row-curve" title="Bonding curve"><i style="width:'+curve.toFixed(1)+'%"></i></span>';
 return '<button type="button" class="coin-row" data-coin-mint="'+esc(c.mint)+'" data-coin-index="'+i+'"><span class="coin-main"><span class="coin-image">'+image+'</span><span class="coin-meta"><b class="coin-name">'+esc(c.name)+'</b><span class="coin-sub">'+(c.symbol?esc(c.symbol):'')+(age&&age!=='—'?' <em>'+esc(age)+'</em>':'')+socials+'</span>'+(signals.length?'<span class="coin-extra">'+signals.join('')+'</span>':'')+(function(){const why=scannerFlags(c);return why.length?'<span class="scan-why">'+esc(why[0].why)+'</span>':''})()+curveHtml+'</span></span><span class="coin-side">'+star+'<span class="coin-side-top">'+top+'</span><span class="coin-side-bottom">'+fee+bar+txLine+moveHtml+'</span></span></button>';
}
function renderList(el,arr,mode){
 if(!el)return;
 const signature=JSON.stringify([mode,solOnly,minLiq,minCap,searchQuery,arr.map(c=>[c.mint,c.name,c.symbol,c.price,c.liquidity,c.migrated,c.marketCap,c.marketCapSol,c.vSol,c.image,c.created,c.change,c.change1h,c.netSol,c.buyersInWindow,c.tradesInWindow,c.holders,c.holdersSample,c.devPct,c.bundlerPct,c.top10Pct,c.snipersPct,c.feesSol,c.feesUsd,c.feesReported,c.holdersReported,c.bundleSupplyShare,c.top10Source,c.txns&&c.txns.buys,c.socials&&c.socials.length,watch.has(c.mint),c.mintAuthority,c.freezeAuthority,c.transferFeeBps])]);
 if(renderedSignatures.get(el)===signature)return;
 const empty={Watch:'No saved coins yet. Tap the star on a row.','Recently launched':'Nothing launched in the last day is in this feed yet.',Migrated:'No verified migrations are available in the current provider window.'}[mode]||'Waiting for verified Solana pools…';
 el.innerHTML=arr.length?arr.map((c,i)=>coinHtml(c,coins.indexOf(c),mode)).join(''):'<div class="empty-note">'+empty+'</div>';
 renderedSignatures.set(el,signature);
 if(el.id==='coinRows')reportTab('Coins',arr.length>0,arr.length?arr.length+' coins on this list':'the coin list is empty');
 else if(el.id==='trendingRows')reportTab('Discover',arr.length>0,arr.length?arr.length+' trending':'discover list is empty');
 else if(el.id==='standingsRows')reportTab('Standings',arr.length>0,arr.length?arr.length+' ranked':'rankings are empty');
}
function coinAge(c){const n=Date.now()-new Date(c?.created||0).getTime();return Number.isFinite(n)&&n>=0?n:Infinity}
function passesDesk(c){if(!c?.mint)return false;if(solOnly){const q=String(c.quoteSymbol||'').toUpperCase();const pump=c.source==='PumpData'||String(c.mint).endsWith('pump');if(q&&q!=='SOL'&&q!=='WSOL'&&!pump)return false}if(minLiq>0&&Number(c.liquidity)>0&&Number(c.liquidity)<minLiq)return false;if(minCap>0&&usdCap(c)>0&&usdCap(c)<minCap)return false;if(searchQuery){const q=searchQuery.toLowerCase();if(!((c.name||'')+' '+(c.symbol||'')+' '+(c.mint||'')).toLowerCase().includes(q))return false}return true}
function sortByMode(rows,mode){if(mode==='Trending')rows.sort((a,b)=>{const rank=c=>c.netSol!=null&&Number.isFinite(Number(c.netSol))?Number(c.netSol):Number(c.volume)||0;return rank(b)-rank(a)});else if(mode==='Standings')rows.sort((a,b)=>(b.volume||0)-(a.volume||0));else if(mode==='Movers')rows.sort((a,b)=>{const move=c=>Number.isFinite(c.change1h)?c.change1h:(c.change??-Infinity);return move(b)-move(a)});else if(mode==='Most holders')rows.sort((a,b)=>{const rank=c=>c.holdersComplete===true&&Number.isFinite(Number(c.holders))?Number(c.holders):-1;const av=rank(a),bv=rank(b);if(av<0&&bv<0)return newestFirst(a,b);return bv-av});else if(mode==='Recently launched')rows.sort(newestFirst);else rows.sort(newestFirst);return rows}
function preferCoin(cacheRow){const live=cacheRow?.mint?coins.find(c=>c.mint===cacheRow.mint):null;if(!live)return cacheRow;if(!cacheRow)return live;const name=!isMintFallbackName(live.name)?live.name:(cacheRow.name&&!isMintFallbackName(cacheRow.name)?cacheRow.name:(live.name||cacheRow.name));const symbol=live.symbol||cacheRow.symbol||'';if(name===live.name&&symbol===(live.symbol||''))return live;return {...live,name,symbol}}
function feedRows(mode=activeFeed){let rows;if(mode==='Watch')rows=withoutMayhem(coins).filter(c=>watch.has(c.mint));else if(mode==='New')rows=withoutMayhem(newPoolCache).map(preferCoin);else if(mode==='Trending')rows=withoutMayhem(trendingPoolCache).map(preferCoin);else if(mode==='Migrated')rows=withoutMayhem(migratedPoolCache).map(preferCoin);else rows=withoutMayhem(coins);rows=rows.filter(passesDesk);if(mode==='New'){const fresh=rows.filter(c=>{const age=coinAge(c),launch=c.source==='PumpData',observed=Number(c.firstSeenAt),observedAge=Number.isFinite(observed)?Date.now()-observed:Infinity;return !c.migrated&&c.source!=='PumpData migration'&&(age<45*60*1000||(launch&&Number.isFinite(observedAge)&&observedAge>=0&&observedAge<45*60*1000))});return fresh.sort(newestFirst)}if(mode==='Recently launched'){const day=rows.filter(c=>coinAge(c)<24*3600000);return sortByMode((day.length?day:rows).slice(),'Recently launched')}return sortByMode(rows.slice(),mode)}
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
function scannerFlags(c){const flags=[];if(!c?.mint)return flags;const buys=Number(c.txns?.buys)||0,sells=Number(c.txns?.sells)||0,net=Number(c.netSol);if(Number.isFinite(net)&&net>=3)flags.push({why:'Net '+net.toFixed(2)+' SOL bought in the PumpData window'});if(buys>=6&&buys>sells*2)flags.push({why:buys+' buys against '+sells+' sells'});const curve=curvePct(c);if(curve!=null&&curve>=75&&curve<100)flags.push({why:'Bonding curve '+curve.toFixed(0)+'% and not migrated yet'});if(c.migrated===true)flags.push({why:'PumpData recorded a PumpSwap migration'});const top=Number(c.top10Pct);if(Number.isFinite(top)&&top>=45)flags.push({why:'Top 10 wallets hold '+top.toFixed(0)+'%'});const dev=Number(c.devPct);if(Number.isFinite(dev)&&dev>=8)flags.push({why:'Dev balance is '+dev.toFixed(0)+'%'});const liq=Number(c.liquidity),cap=usdCap(c);if(liq>0&&cap>0&&liq/cap<0.05)flags.push({why:'Liquidity is under 5% of market cap'});return flags}
function paintScanner(){const host=$('#scannerBoard'),strip=$('#scannerStrip');const seen=new Set(),rows=[];for(const c of withoutMayhem([...trendingPoolCache,...newPoolCache,...coins])){if(!c?.mint||seen.has(c.mint))continue;seen.add(c.mint);const flags=scannerFlags(c);if(flags.length)rows.push({c,flags})}rows.sort((a,b)=>b.flags.length-a.flags.length);const top=rows.slice(0,5);const cards=top.map(({c,flags})=>'<button type="button" class="scan-card" data-coin-mint="'+esc(c.mint)+'"><b>'+esc(c.symbol||c.name||'Token')+'</b><span>'+esc(flags[0].why)+'</span>'+(flags[1]?'<small>'+esc(flags[1].why)+'</small>':'')+'</button>').join('');if(host)host.innerHTML=cards||'<p class="muted">No unusual PumpData signals in this window. Saved coins are still watched.</p>';if(strip){strip.hidden=!cards;strip.innerHTML=cards}}
let hashOpened=false;function pinCoin(mint){if(!mint)return;const next='#c='+mint;if(location.hash!==next)history.replaceState(null,'',location.pathname+location.search+next);paintWalletOpen()}function openHashedCoin(){if(hashOpened)return;const match=/^#c=([1-9A-HJ-NP-Za-km-z]{32,44})$/.exec(location.hash||'');if(!match)return;const mint=match[1],coin=coins.find(x=>x.mint===mint)||[...newPoolCache,...trendingPoolCache,...migratedPoolCache].find(x=>x&&x.mint===mint);if(!coin)return;hashOpened=true;showCoin(mint)}function paintWalletOpen(){const box=$('#walletOpen');if(!box)return;const inside=!!walletProvider();box.hidden=inside;if(inside)return;const here=location.href,origin=location.origin;const phantom=$('#openPhantom'),sol=$('#openSolflare');if(phantom)phantom.href='https://phantom.com/ul/browse/'+encodeURIComponent(here)+'?ref='+encodeURIComponent(origin);if(sol)sol.href='https://solflare.com/ul/v1/browse/'+encodeURIComponent(here)+'?ref='+encodeURIComponent(origin)}function renderAll(){openHashedCoin();if(activeScreen==='coins'||activeScreen==='detail')renderFeed();if(activeScreen==='trending')renderList($('#trendingRows'),feedRows(discoverSort),discoverSort);if(activeScreen==='standings')renderList($('#standingsRows'),standingsList(),standingsSort);if(activeScreen==='callouts')renderList($('#calloutCoinRows'),feedRows('New').slice(0,12),'New');if(activeScreen==='coins'||activeScreen==='detail')renderPairTape();if(selected&&activeScreen==='detail'){const fresh=coins.find(c=>c.mint===selected.mint);if(fresh){selected=fresh;renderCoinStats(fresh);const cap=document.querySelector('.detail-cap');if(cap)cap.innerHTML=capMarkup(fresh)}}paintScanner()}
function renderPairTape(){const host=$('#pairTape');if(!host)return;const rows=coins.filter(c=>c&&c.mint).slice(0,14);host.innerHTML=rows.length?rows.map(c=>'<button type="button" class="pair-tick" data-coin-mint="'+esc(c.mint)+'"><b>'+esc(c.symbol||c.name||'NEW')+'</b><span>'+capText(c)+'</span></button>').join(''):''}
function showScreen(id){activeScreen=id;if(id!=='detail'&&/^#c=/.test(location.hash)){hashOpened=false;history.replaceState(null,'',location.pathname+location.search)}document.body.classList.toggle('token-open',id==='detail');$$('.screen').forEach(s=>s.classList.toggle('active',s.id===id+'Screen'));$$('.bottom-nav button').forEach(b=>b.classList.toggle('active',b.dataset.screen===id));$$('.launch-rail [data-screen]').forEach(b=>b.classList.toggle('active',b.dataset.screen===id));$$('.market-switch button').forEach(b=>b.classList.toggle('active',id==='perps'?b.dataset.screen==='perps':b.dataset.screen==='coins'));if(id==='callouts')loadCallouts(selected);if(id==='standings')loadStandingsBoard();if(id==='perps'){loadPerps();if(!perpsTimer)perpsTimer=setInterval(()=>loadPerps(true),60000)}else if(perpsTimer){clearInterval(perpsTimer);perpsTimer=null}if(id==='coins')renderFeed();else if(id==='trending')renderList($('#trendingRows'),feedRows(discoverSort),discoverSort);else if(id==='standings')renderList($('#standingsRows'),standingsList(),standingsSort);else if(id==='callouts')renderList($('#calloutCoinRows'),feedRows('New').slice(0,12),'New');paintTabReport()}

function paintChartFacts(c){const el=$('#chartFacts');if(!el)return;if(!c){el.textContent='';return}const bits=[];if(Number(c.price)>0)bits.push('Price '+fmt(c.price));if(usdCap(c)>0)bits.push('MC '+capText(c));const onChart=chartView.candles.length&&String(chartView.key||'').includes(c.mint);const candleVol=onChart?Number(chartView.candles[chartView.candles.length-1].volume):0;if(candleVol>0)bits.push('Vol '+candleVol.toFixed(2)+' SOL');else if(Number(c.volume)>0)bits.push('Volume '+fmt(c.volume));if(Number(c.liquidity)>0)bits.push('Liq '+fmt(c.liquidity));el.textContent=bits.join(' · ')}
function paintResearch(c){const host=$('#coinResearch');if(host)host.innerHTML=c?.mint?renderResearchCard(c):''}
function researchAttention(c){const momentum=String(c?.xIntel?.ai?.momentum||'');if(/increas/i.test(momentum))return 'Growing. '+momentum;if(/mixed/i.test(momentum))return 'Mixed. '+momentum;if(/low|declin|cold/i.test(momentum))return 'Quiet or fading. '+momentum;return 'Not measured. No timed post history was retrieved, so this is not a claim that attention is growing or fading.'}
function renderResearchCard(c){if(!c?.mint)return '';const claims=String(c.description||'').trim();const about=claims?('The token metadata claims: '+claims):( !isMintFallbackName(c.name)&&c.name?(c.name+(c.symbol?' ($'+c.symbol+')':'')+' is a Pump.fun coin. No project description was found in its metadata.'):'The coin name is not in the market feed or on-chain metadata yet. Nothing is invented to fill that gap.');const answers=(c.pumpAnswers||[]).slice(0,2).join(' ');const aboutText=about+(answers?' Chain record: '+answers:'');const x=c.xIntel,posts=Array.isArray(x?.posts)?x.posts:[],ai=x?.ai||{},announced=posts.find(p=>p.id&&p.id===ai.announcementPostId)||(Array.isArray(x?.projectPosts)?x.projectPosts[0]:null);const read=c.tweetRead&&c.tweetRead.ok?c.tweetRead:null;const tweetText=announced?(String(announced.text||'The linked account posted, but the text was empty.')):(read?read.summary:(c.tweetPending?'Looking up the linked post.':'No original project post was retrieved.'));const tweetUrl=safeExternalUrl(announced?.url||read?.url||'');const people=posts.length?posts.slice(0,3).map(p=>'@'+(p.author?.username||'unknown')+': '+String(p.text||'').replace(/\s+/g,' ').trim()).join(' | '):'No independent posts were retrieved. X search runs for the open coin only when the worker has an X key. Absence here is not proof that nobody is discussing the coin.';const risks=[];if(c.rulesSay)risks.push('PumpData rule result: '+c.rulesSay+'.');(c.pumpFlags||[]).slice(0,2).forEach(f=>{if(f?.says)risks.push(String(f.says))});if(c.insiderPct!=null)risks.push('Insiders still holding '+Number(c.insiderPct).toFixed(1)+'% of supply. That figure is the deployer plus first buyers, not a separate developer wallet.');if(c.topBuyerPct!=null)risks.push('The largest buyer in the first 10 seconds took '+Number(c.topBuyerPct).toFixed(1)+'% of supply.');if(c.earlyGradShare!=null)risks.push('Early buyers still held '+Number(c.earlyGradShare).toFixed(1)+'% when the coin graduated.');if(c.bundleSupplyShare!=null)risks.push('Wallets in the first 10 seconds bought '+(Number(c.bundleSupplyShare)*100).toFixed(1)+'% of supply.');if(c.mintAuthKnown&&c.mintAuthority)risks.push('Mint authority is still on.');if(c.poolReserveSol!=null&&Number(c.poolReserveSol)<5)risks.push('PumpData shows only '+Number(c.poolReserveSol).toFixed(2)+' SOL in the pool.');if(!risks.length)risks.push('No risk figure was returned yet. Missing evidence is not a pass.');const bits=[];bits.push(c.pumpAnswers?.length?'PumpData check supplied '+c.pumpAnswers.length+' statements.':'PumpData check has not returned.');bits.push(c.identitySource||'On-chain name has not been read yet.');bits.push(posts.length?posts.length+' posts came back from the configured X search.':'Configured X search did not return posts.');bits.push(read?'The linked post was read from its public page.':'No linked post was read.');const strength=(c.pumpAnswers?.length&&(posts.length||claims))?'Moderate. There is a chain record and some project text.':(c.pumpAnswers?.length?'Limited. The chain record is present and the social record is not.':'Weak. The main sources for this coin have not returned yet.');return '<section class="coin-research" data-research="'+esc(c.mint)+'"><h3 class="audit-title">Coin research</h3><ol class="research-list"><li><b>What this coin is about.</b> '+esc(aboutText)+'</li><li><b>What the latest important tweet says.</b> '+esc(tweetText)+(tweetUrl?' <a href="'+esc(tweetUrl)+'" target="_blank" rel="noopener noreferrer">Open post</a>':'')+'</li><li><b>What people are saying.</b> '+esc(people)+'</li><li><b>Is attention growing?</b> '+esc(researchAttention(c))+'</li><li><b>What are the risks?</b> '+esc(risks.join(' '))+'</li><li><b>How strong is the evidence?</b> '+esc(strength+' '+bits.join(' '))+'</li></ol></section>'}
function renderCoinStats(c){
 const host=$('#detailStatsData');if(!host||!c)return;
 const tx=c.txns||{},buys=Number(tx.buys)||0,sells=Number(tx.sells)||0,total=buys+sells,change=Number(c.change);
 const cell=(k,v,cls)=>'<div><span>'+k+'</span><b'+(cls?' class="'+cls+'"':'')+'>'+v+'</b></div>';
 const cells=[];
 if(Number(c.price)>0)cells.push(cell('Price',fmt(c.price)));
 if(Number.isFinite(Number(c.change1h)))cells.push(cell('1h',pct(Number(c.change1h)),Number(c.change1h)>=0?'positive':'negative'));
 if(Number.isFinite(change)&&!(change===0&&!Number(c.volume)))cells.push(cell('24h',pct(change),change>=0?'positive':'negative'));
 if(Number(c.volume)>0)cells.push(cell('Volume',fmt(c.volume)));if(Number.isFinite(Number(c.netSol)))cells.push(cell('Net SOL',Number(c.netSol).toFixed(2)+' SOL',Number(c.netSol)>=0?'positive':'negative'));
 if(Number(c.liquidity)>0)cells.push(cell('Liquidity',fmt(c.liquidity)));
 if(total)cells.push(cell('Txns',count(total)));
 if(Number(c.holders)>0)cells.push(cell('Holders',count(c.holders)));
 if(Number.isFinite(Number(c.top10Pct)))cells.push(cell('Top 10',pctLabel(c.top10Pct)));
 const curve=curvePct(c);
 host.innerHTML=(cells.length?'<div class="tape">'+cells.join('')+'</div>':'')+(curve==null?'':'<p class="curve-note"><span class="coin-curve"><i style="width:'+curve.toFixed(1)+'%"></i></span><b>Curve '+curve.toFixed(0)+'%</b></p>')+(total?'<div class="buy-sell"><div class="bar"><i style="width:'+(buys/total*100).toFixed(1)+'%"></i><i style="width:'+(sells/total*100).toFixed(1)+'%"></i></div></div>':'');paintChartFacts(c);paintResearch(c);paintTradeRisk(c);paintCase(c);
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
function marketStory(c){const name=!isMintFallbackName(c?.name)&&c?.name?c.name:(c?.symbol||'This coin');const claims=String(c?.description||'').replace(/\s+/g,' ').trim();const line=claims?name+' — '+claims.slice(0,320):(name+(c?.symbol?' ($'+c.symbol+')':'')+' is on the Pump.fun tape. No project description was in the token record.');const buys=Number(c?.txns?.buys)||0,sells=Number(c?.txns?.sells)||0,net=Number(c?.netSol),bits=[];if(Number.isFinite(net))bits.push('Net '+net.toFixed(2)+' SOL in the PumpData window');if(buys||sells)bits.push(buys+' buys / '+sells+' sells');const curve=curvePct(c);if(curve!=null)bits.push('curve '+curve.toFixed(0)+'%');if(c?.migrated)bits.push('migrated to PumpSwap');const attention=Number.isFinite(Number(c?.change))?'Recorded change '+Number(c.change).toFixed(1)+'%.':(Number.isFinite(net)&&net>0?'Tape flow is positive. That is market activity, not a social trend.':'No price-change figure was supplied, so attention is not scored.');return line+' '+(bits.length?bits.join(' · ')+'. ':'')+attention}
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
 if(!xConfigured)xHtml='<div class="callout-ai"><b>What this coin is about</b><p>'+esc(marketStory(c))+'</p><p class="muted">No X API key is configured on the worker, so this coin was not searched. No posts are invented. A linked X URL on the token record is still read separately.</p><div data-linked-x></div></div>';
 else if(!x?.ok)xHtml='<div class="integration-state"><b>X search unavailable</b><p>'+esc(x?.error||'The X provider did not return verified posts.')+'</p></div>';
 else{
  const posts=Array.isArray(x.posts)?x.posts:[],projectPosts=Array.isArray(x.projectPosts)?x.projectPosts:[],ai=x.ai||{};c.xIntel=x;if(ai.available){c.tweetPending=false;c.tweetRead={ok:true,heat:ai.grade||'UNRATED',summary:ai.idea||ai.summary||'Posts were found, but no clear project explanation was supported.',why:(x.count||0)+' relevant posts in the last 7 days · '+(x.independentCount||0)+' independent posts',note:ai.gradeReason||'Based on the selected coin’s public posts.'};paintTweet(c)}
  const aiHtml=ai.available?'<div class="callout-ai"><b>What this coin is about</b><p>'+esc(ai.idea||'The posts do not clearly explain what the project is building or claiming.')+'</p><p>'+esc(ai.summary||'')+'</p><small>'+esc(ai.grade||'UNRATED')+' attention · '+esc(ai.momentum||'Momentum unclear')+' · '+esc(ai.riskLevel||'UNKNOWN')+' risk</small>'+(ai.announcementReason?'<p class="muted">Original post: '+esc(ai.announcementReason)+'</p>':'')+'</div>':'<p class="muted">Posts are shown as evidence. A plain-English narrative needs the Workers AI service to be available.</p>';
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
function loadPumpChat(c){
 chatMint=c?.mint||null;chatRows=[];renderPumpChat();
 const host=$('#pumpChat');
 if(host)host.innerHTML='<div class="empty-note">Live chat is disabled in this HTTP-only build. Pump.fun coin discovery and market data are retrieved through PumpData.</div>';
}
async function loadLinkedX(c){const hosts=$$('[data-linked-x]');if(!hosts.length||!c)return;hosts.forEach(host=>{host.innerHTML='<div class="callout-section-head"><b>X mentions</b></div><p class="muted">Checking the linked X post…</p>'});const urls=[];for(const item of c.socials||[])if(item?.url)urls.push(item.url);if(c.url)urls.push(c.url);let target=urls.map(xTarget).find(Boolean)||null;/* Social links are taken only from the PumpData token record; no market indexer lookup. */if(chatMint&&c.mint!==selected?.mint)return;if(!target){hosts.forEach(host=>{host.innerHTML='<div class="callout-section-head"><b>X mentions</b></div><p class="muted">This token has no linked X account in the market record.</p>'});return}try{const path=target.status?target.handle+'/status/'+target.status:target.handle;const body=await get('https://api.fxtwitter.com/'+encodeURIComponent(target.handle)+(target.status?'/status/'+target.status:''),8000);if(selected?.mint!==c.mint)return;const tweet=body?.tweet,user=body?.user;if(tweet?.text){const author=tweet.author||{},url=safeExternalUrl(tweet.url)||'https://x.com/'+target.handle+'/status/'+target.status;hosts.forEach(host=>{host.innerHTML='<div class="callout-section-head"><b>X mentions</b><strong>1</strong></div><article class="callout-post"><div class="callout-post-head"><b>@'+esc(author.screen_name||target.handle)+'</b><span>'+esc(tweet.created_at?new Date(tweet.created_timestamp||tweet.created_at).toLocaleString():'')+'</span></div><p>'+esc(tweet.text)+'</p><small>'+count(tweet.likes||0)+' likes · '+count(tweet.retweets||0)+' reposts · '+count(tweet.replies||0)+' replies</small><a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">View on X</a></article>'});return}if(user?.screen_name){const avatar=/^https:\/\/pbs\.twimg\.com\/profile_images\//.test(String(user.avatar_url||''))?'<img class="x-avatar" alt="" src="'+esc(user.avatar_url)+'" referrerpolicy="no-referrer">':'';hosts.forEach(host=>{host.innerHTML='<div class="callout-section-head"><b>Linked X account</b></div><article class="callout-post x-card">'+avatar+'<div class="callout-post-head"><b>@'+esc(user.screen_name)+'</b><span>'+count(user.followers||0)+' followers</span></div><p>'+esc(user.raw_description||user.description||'No public bio returned.')+'</p><small>Public profile only. Keyword search is unavailable, so other posts were not searched or invented.</small><a href="'+esc(safeExternalUrl(user.url)||'https://x.com/'+user.screen_name)+'" target="_blank" rel="noopener noreferrer">View on X</a></article>'});return}}catch{}if(selected?.mint!==c.mint)return;hosts.forEach(host=>{host.innerHTML='<div class="callout-section-head"><b>X mentions</b></div><p class="muted">The linked X account did not return a public post.</p><a href="https://x.com/'+encodeURIComponent(target.handle)+'" target="_blank" rel="noopener noreferrer">Open @'+esc(target.handle)+'</a>'})}
function trackSelectedX(c){if(xIntelTimer){clearInterval(xIntelTimer);xIntelTimer=null}if(!c?.mint)return;const mint=c.mint;void loadCallouts(c);xIntelTimer=setInterval(()=>{if(activeScreen==='detail'&&document.visibilityState==='visible'&&selected?.mint===mint)void loadCallouts(selected)},120000)}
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
 if(cached&&Date.now()-cached.at<45000){if(cached.x?.ok)c.xIntel=cached.x;if(cached.pumpRecord?.ok)applyPumpCheckFields(c,cached.pumpRecord.data||{});const html=renderCalloutMarkup(c,cached.health,cached.pump,cached.x,cached.pumpRecord);hosts.forEach(host=>{if(host)host.innerHTML=html});if(selected?.mint===c.mint){renderCoinStats(c);void loadLinkedX(c);}return}
 hosts.forEach(host=>{if(host)host.innerHTML='<div class="empty-note">Checking configured callout sources for '+esc(c.name||c.symbol||'this token')+'…</div>'});
 try{
  const health=await get(INTEL_API_BASE+'/health',10000);
  const linked=(c.socials||[]).map(item=>xTarget(item?.url||item?.href||'')).find(Boolean);const ownTarget=xTarget(c.url||'');const target=linked||ownTarget;const params=new URLSearchParams({mint:c.mint,name:c.name||'',symbol:c.symbol||'',handle:target?.handle||''});
  const [pump,x,pumpRecord]=await Promise.all([
   health.pumpCalloutsConfigured?get(INTEL_API_BASE+'/api/pump-callouts?mint='+encodeURIComponent(c.mint),30000).catch(error=>({ok:false,error:error.message})):Promise.resolve(null),
   health.xConfigured?get(INTEL_API_BASE+'/api/x-intel?'+params.toString(),30000).catch(error=>({ok:false,error:error.message})):Promise.resolve(null),
   get(INTEL_API_BASE+'/api/free/pumpdata/check?mint='+encodeURIComponent(c.mint),12000).catch(error=>({ok:false,error:error.message}))
  ]);
  if(request!==calloutRequest||selected?.mint!==c.mint)return;
  calloutCache.set(cacheKey,{at:Date.now(),health,pump,x,pumpRecord});if(x?.ok)c.xIntel=x;if(pumpRecord?.ok)applyPumpCheckFields(c,pumpRecord.data||{});
  const html=renderCalloutMarkup(c,health,pump,x,pumpRecord);hosts.forEach(host=>{if(host)host.innerHTML=html});if(selected?.mint===c.mint){renderCoinStats(c);void loadLinkedX(c);}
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
async function takeMeOut(reason){if(exitBusy||!selected?.mint||!exitArm||exitArm.mint!==selected.mint)return;const mint=selected.mint,text=$('#tradeBotText');exitBusy=true;exitHoldUntil=Date.now()+20000;try{if(!walletKey)await connectWallet();if(!walletKey)throw Error('Open this page in a supported wallet and connect it first');const raw=await tokenRawBalance(walletKey,mint);if(raw<=0n){if(text)text.textContent='Exit is armed, but this wallet holds none of this coin.';return}if(text)text.textContent='Jarvis is preparing an exit: '+reason+'. Approve the sell in your wallet.';const order=await jupOrder(mint,SOL_MINT,raw.toString(),walletKey);const transaction=order?.transaction||order?.swapTransaction;if(!transaction)throw Error(order?.error||'No executable sell route');const provider=walletProvider();if(!provider?.signTransaction&&!provider?.signAndSendTransaction)throw Error('This wallet cannot sign from the page');const mod=await import('https://esm.sh/@solana/web3.js@1.98.0');const tx=mod.VersionedTransaction.deserialize(Uint8Array.from(atob(transaction),c=>c.charCodeAt(0)));let sig='';if(provider.signTransaction){const signed=await provider.signTransaction(tx);const bytes=signed?.serialize?signed.serialize():tx.serialize();sig=await broadcastSigned(bytes,order.requestId,order.lastValidBlockHeight)}else{const sent=await provider.signAndSendTransaction(tx);sig=typeof sent==='string'?sent:String(sent?.signature||'')}exitArm=null;saveExitArm();if(text)text.innerHTML=sig?'Sell submitted. <a href="https://solscan.io/tx/'+encodeURIComponent(sig)+'" target="_blank" rel="noopener noreferrer">View transaction</a>':'Sell submitted to the wallet.';paintTradeBot(selected)}catch(error){const msg=String(error?.message||error);if(text)text.textContent=(/reject|cancel|denied|closed/i.test(msg)?'Wallet closed the sell. Exit stays armed.':msg.slice(0,180));exitHoldUntil=Date.now()+45000}finally{exitBusy=false}}
function maybeWatchExit(){if(!exitArm||!selected||exitArm.mint!==selected.mint||exitBusy||Date.now()<exitHoldUntil)return;const v=tradeVerdict(selected),w=chartWatch();let reason='';if(v.level==='skip')reason='a hard risk appeared';else if(w?.last&&exitArm.entry>0&&w.last<=exitArm.entry*0.88)reason='price is down '+Math.round((1-w.last/exitArm.entry)*100)+'% from where you armed it';else if(exitArm.liq>1000&&Number(selected.liquidity)>0&&Number(selected.liquidity)<=exitArm.liq*0.6)reason='liquidity dropped';if(reason)takeMeOut(reason)}
function chartRead(c){if(!c?.mint||String(chartView.key||'').indexOf(c.mint)===-1||chartView.candles.length<3)return null;const rows=chartView.candles.slice(-24);const first=Number(rows[0].open||rows[0].close),last=Number(rows[rows.length-1].close);const highs=rows.map(x=>Number(x.high)).filter(x=>x>0);if(!(first>0)||!(last>0)||!highs.length)return null;const high=Math.max(...highs),change=(last-first)/first*100,offHigh=(last-high)/high*100;let read='mixed over the visible candles';if(change>=25&&offHigh<-15)read='rose then gave back part of the move';else if(change>=20)read='rising over the visible candles';else if(change<=-20)read='falling over the visible candles';else if(offHigh<=-30)read='well off the visible high';else if(Math.abs(change)<8)read='flat over the visible candles';return {range:chartView.range||'',candles:rows.length,changePct:Math.round(change),offHighPct:Math.round(offHigh),read}}
function briefEvidence(c){const n=v=>v==null||v===''||!Number.isFinite(Number(v))?null:Number(v);const fdv=n(c.fdv),marketCap=n(c.marketCap),liq=n(c.liquidity),cap=fdv||marketCap,tx=c.txns||{};const flags=riskNote(c).split(' · ').filter(Boolean);if(liq>0&&cap>0)flags.push('Liquidity is '+Math.round(liq/cap*100)+'% of '+(fdv?'FDV':'market cap'));return {mint:c.mint,name:c.name||'',symbol:c.symbol||'',description:c.description||c.raw?.description||'',launchpad:c.source||'Unknown source',narrative:'UNCLASSIFIED',narrativeEvidence:'No independently verified narrative evidence supplied by the current market record.',market:{price:n(c.price),fdv,marketCap,liquidity:liq,volume1h:null,volume24:n(c.volume),priceChange1h:n(c.change1h),buys1h:null,sells1h:null,supply:null},holders:{count:n(c.holders),top10Pct:n(c.top10Pct),devPct:n(c.devPct),bundlerPct:n(c.bundlerPct),complete:c.holdersComplete===true},authorities:{known:c.mintAuthKnown===true,mintOn:!!c.mintAuthority,freezeOn:!!c.freezeAuthority,transferFeeBps:c.mintAuthKnown?n(c.transferFeeBps):null},flow:{buys:n(tx.buys),sells:n(tx.sells),window:c.txnsWindow||'provider-reported window unknown',source:c.txnsSource||'market-row provider; not transaction-level wallet attribution'},chart:chartRead(c),riskFlags:flags.slice(0,10),dataSources:[c.source||'Live market feed','On-page holder and mint checks']}}
function briefStamp(c){const e=briefEvidence(c);return [e.market.price,e.market.fdv,e.market.marketCap,e.market.liquidity,e.market.volume24,e.market.priceChange1h,c.marketUpdatedAt,e.holders.top10Pct,e.holders.devPct,e.holders.bundlerPct,e.holders.count,e.holders.complete,e.authorities.known,e.authorities.mintOn,e.authorities.freezeOn,e.authorities.transferFeeBps,e.flow.buys,e.flow.sells,e.flow.window,e.chart&&e.chart.read,e.riskFlags.join('|')].join('~')}
function paintTweet(c){const el=$('#tradeBotTweet');if(!el)return;const read=c?.tweetRead;if(!read){el.textContent=c?.tweetPending?'Reading the linked post…':'';return}if(read.empty){el.textContent=read.summary||'No post linked.';return}el.textContent=(read.heat||'Post')+' · '+read.summary+' '+read.why+'. '+read.note;if(selected?.mint===c?.mint)paintResearch(c)}
function maybeRefreshBrief(){const panel=$('[data-detail-panel="Intel"]');if(panel&&!panel.hidden&&selected)loadCoinBrief(selected)}
function localCoinBrief(c){const v=tradeVerdict(c),flags=riskNote(c).split(' · ').filter(Boolean),level=v.level==='skip'?'HIGH':v.level==='caution'?'MEDIUM':v.level==='clear'?'LOW':'UNKNOWN';return {ok:true,model:'evidence on this coin',ai:{summary:v.text+' This uses the figures already on the coin.',marketRead:flags.length?flags.join('. ')+'.':'No extra risk note was measured.',historicalComparison:'No archive comparison was added.',strengths:[],risks:flags.slice(0,4),missing:[],nextChecks:['Check holders and the chart before you size.'],confidence:'LOW',riskLevel:level}}}
async function readPublicTweet(handle,status){const path=status?encodeURIComponent(handle)+'/status/'+encodeURIComponent(status):encodeURIComponent(handle);const body=await get('https://api.fxtwitter.com/'+path,8000);const tweet=body?.tweet||null,user=tweet?.author||body?.user||null;if(body?.code!==200||!user)throw Error('unread');const followers=Number(user.followers)||0,joined=Date.parse(user.joined||''),ageDays=Number.isFinite(joined)?(Date.now()-joined)/86400000:null,likes=Number(tweet?.likes)||0,reposts=Number(tweet?.retweets)||0,replies=Number(tweet?.replies)||0,buzz=likes+reposts+replies;let heat='Quiet';if(ageDays!=null&&ageDays<14)heat='New account';else if(buzz>=500||(followers>=5000&&likes>=80))heat='Hot';else if(buzz>=40)heat='Warm';const since=ageDays==null?'age unknown':ageDays<365?Math.max(1,Math.round(ageDays))+'d old':Math.round(ageDays/365)+'y old';const text=String(tweet?.text||user.description||'').replace(/\s+/g,' ').trim();return {ok:true,heat,summary:text?text.slice(0,180)+(text.length>180?'…':''):'The post has no text.',why:since+' · '+followers.toLocaleString('en-US')+' followers'+(tweet?' · '+likes.toLocaleString('en-US')+' likes':''),note:'Public counts only. Not a credibility score.',url:typeof tweet?.url==='string'?tweet.url:''}}
async function lookTweet(c){if(!c?.mint)return;const urls=[];for(const item of c.socials||[])if(item?.url)urls.push(item.url);if(c.url)urls.push(c.url);let target=urls.map(xTarget).find(Boolean)||null;/* Do not query third-party market indexers for social metadata. */if(selected?.mint!==c.mint)return;const key=target?target.handle+'/'+(target.status||''):'none';if(c.tweetKey===key&&c.tweetRead){paintTweet(c);return}c.tweetKey=key;if(!target){c.tweetRead={empty:true,summary:'No tweet is linked on this coin.'};paintTweet(c);return}c.tweetPending=true;c.tweetRead=null;paintTweet(c);let data=null;try{data=await readPublicTweet(target.handle,target.status)}catch{}if(!data){try{const q='handle='+encodeURIComponent(target.handle)+(target.status?'&status='+encodeURIComponent(target.status):'');data=await get(INTEL_API_BASE+'/api/x-look?'+q,8000)}catch{}}if(selected?.mint!==c.mint)return;c.tweetPending=false;if(c.xIntel?.ai?.available){paintTweet(c);return}c.tweetRead=data&&data.ok?{...data,url:data.url||(target.status?'https://x.com/'+target.handle+'/status/'+target.status:'https://x.com/'+target.handle),handle:target.handle}:{empty:true,summary:'Could not read that post.'};paintTweet(c)}
async function loadResearchCohort(c){
 const host=$('#coinBrief');if(!host||!c?.mint)return;
 const age=c.created?Math.max(0,(Date.now()-Date.parse(c.created))/1000):null,liq=Number(c.liquidity)||0,fdv=Number(c.fdv)||Number(c.marketCap)||0;
 const params=new URLSearchParams({mint:c.mint,narrative:'UNCLASSIFIED',liquidity:String(liq),fdv:String(fdv),age:age==null?'':String(age)});
 const pending='<section class="research-cohort"><div class="research-cohort-head"><b>Research cohort</b><span>HISTORICAL</span></div><p class="muted">Checking imported historical snapshots…</p></section>';
 const prior=host.querySelector('.research-cohort');if(prior)prior.outerHTML=pending;else host.insertAdjacentHTML('beforeend',pending);
 try{
  const data=await get(INTEL_API_BASE+'/api/history/compare?'+params.toString(),12000);if(selected?.mint!==c.mint)return;
  const cohort=data?.researchCohort||{},n=Number(cohort.matchedSamples)||0,insufficient=cohort.status==='INSUFFICIENT_CURRENT_METRICS',status=n>=30?'MATCHED COHORT':n?'SMALL COHORT':insufficient?'NEEDS MORE LIVE METRICS':'NO MATCHING SAMPLES',pct=cohort.shareReached2x==null?'Not available':(Number(cohort.shareReached2x)*100).toFixed(1)+'%',median=cohort.medianMaxReturn24h==null?'Not available':Number(cohort.medianMaxReturn24h).toFixed(2)+'×',sample=Number(cohort.outcomeSampleSize)||0;
  const note=n?'Matched '+n+' unique historical snapshots. '+sample+' have 24h outcome labels.':insufficient?'The historical archive is imported, but this token is missing live liquidity, market-cap/FDV or launch-age data. No comparison is calculated until those inputs are available.':'No comparable historical snapshots matched this token’s current profile. No sample figures are fabricated.';
  const section='<section class="research-cohort"><div class="research-cohort-head"><b>Research cohort</b><span>'+esc(status)+'</span></div><div class="research-cohort-stats"><div><small>Matched samples</small><b>'+count(n)+'</b></div><div><small>Reached 2× in 24h</small><b>'+esc(pct)+'</b></div><div><small>Median 24h peak</small><b>'+esc(median)+'</b></div></div><p class="muted">'+esc(note)+'</p><small class="research-cohort-source">Source: '+esc(cohort.dataset||'Research archive')+' · 10–30 Jun 2026 · MIT · survivorship bias applies.</small></section>';
  const current=host.querySelector('.research-cohort');if(current)current.outerHTML=section;else host.insertAdjacentHTML('beforeend',section);
 }catch(error){if(selected?.mint!==c.mint)return;const current=host.querySelector('.research-cohort');if(current)current.innerHTML='<div class="research-cohort-head"><b>Research cohort</b><span>UNAVAILABLE</span></div><p class="muted">Historical archive unavailable: '+esc(String(error?.message||error).slice(0,130))+'</p>'}
}
async function loadCoinBrief(c){
 const host=$('#coinBrief');if(!host||!c?.mint)return;
 const stamp=briefStamp(c),cached=coinBriefCache.get(c.mint);
 if(cached&&cached.stamp===stamp&&Date.now()-cached.at<180000){renderCoinBrief(cached.data);loadResearchCohort(c);return}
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
 loadResearchCohort(c);
}
function loadTokenAbout(c){
 const panel=$('[data-detail-panel="About"]');if(!panel||!c)return;
 loadCoinAuditEvidence(c);
 const links=(c.socials||[]).map(item=>({label:item.type||item.platform||'Website',url:safeExternalUrl(item.url)})).filter(x=>x.url);
 const mintUrl='https://solscan.io/token/'+encodeURIComponent(c.mint);
 const created=c.created?new Date(c.created):null;
 const createdLabel=created&&!Number.isNaN(created.getTime())?created.toLocaleString():'Not supplied by market source';
 const rows=[['Token name',c.name||'Not supplied'],['Ticker',c.symbol||'Not supplied'],['Network','Solana'],['Mint address',c.mint],['First pool',c.pool||'Not supplied'],['Market data source',c.source||'Not supplied'],['First seen',createdLabel],['DEX',c.dex||'Not supplied'],['Creator',c.deployer||'Not verified']];if(c.mintAuthKnown)rows.push(['Mint authority',c.mintAuthority?'On · '+c.mintAuthority:'Revoked'],['Freeze authority',c.freezeAuthority?'On · '+c.freezeAuthority:'Off'],['Transfer fee',Number(c.transferFeeBps)>0?Number(c.transferFeeBps)+' bps':'None on the mint']);else if(c.mintAuthError)rows.push(['Mint authority','Check unavailable']);if(c.insiderPct!=null&&Number.isFinite(Number(c.insiderPct)))rows.push(['Insiders still holding',Number(c.insiderPct).toFixed(1)+'% · deployer plus first buyers']);if(c.topBuyerPct!=null&&Number.isFinite(Number(c.topBuyerPct)))rows.push(['Largest first buyer',Number(c.topBuyerPct).toFixed(1)+'% of supply']);if(c.earlyGradShare!=null&&Number.isFinite(Number(c.earlyGradShare)))rows.push(['Early buyers at graduation',Number(c.earlyGradShare).toFixed(1)+'% still held']);if(c.poolReserveSol!=null&&Number.isFinite(Number(c.poolReserveSol)))rows.push(['Pool reserve',Number(c.poolReserveSol).toFixed(2)+' SOL']);
 const blurb=c.description?'<p class="token-description">'+esc(c.description)+'</p>':'';
 panel.innerHTML='<h3 class="audit-title">Audit</h3>'+coinAuditCardsMarkup(c)+'<button type="button" class="about-bubblemap-jump" data-about-holders>◉ View holders bubblemap <span>↗</span></button>'+blurb+'<h3 class="audit-title">Token information</h3><div class="about-grid">'+rows.map(([label,value])=>'<div class="about-row"><span>'+esc(label)+'</span><b>'+esc(String(value))+'</b></div>').join('')+'</div><div class="about-actions"><a href="'+mintUrl+'" target="_blank" rel="noopener noreferrer">View mint on Solscan ↗</a></div><h3 class="audit-title">Project links</h3>'+(links.length?'<div class="about-links">'+links.map(x=>'<a href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">'+esc(x.label)+' ↗</a>').join('')+'</div>':'<p class="muted">No project website or social links were supplied by the market metadata source. No links have been inferred.</p>')+'<p class="muted">Metadata is source-provided and may be incomplete. A missing field is not treated as a negative safety finding.</p>';
 reportTab('About',true,'name, mint and links are on screen');
}
async function loadTokenPairs(c){
 const panel=$('[data-detail-panel="Pairs"]');if(!panel||!c?.mint)return;
 const pool=c.migrationPool||c.pool||'';
 if(!pool){panel.innerHTML='<div class="empty-note">PumpData has not supplied a migrated pool address for this coin. No third-party pair indexer is queried.</div>';reportTab('Pairs',false,'PumpData pool address unavailable');return}
 panel.innerHTML='<h3 class="audit-title">Pump.fun market record</h3><p class="muted">Source: PumpData · no external DEX pair indexer.</p><div class="pair-list"><div class="pair-card"><div class="pair-card-head"><b>Recorded pool</b><span>'+esc(c.venue||'Pump.fun / PumpSwap')+'</span></div><div class="pair-metrics"><span>Price <b>'+fmt(Number(c.price)||0,8)+'</b></span><span>Market cap <b>'+capText(c)+'</b></span><span>Liquidity <b>'+fmt(Number(c.liquidity)||0)+'</b></span></div><div class="pair-card-foot"><code>'+esc(pool.slice(0,8)+'…'+pool.slice(-6))+'</code><span>PumpData record</span></div></div></div>';
 reportTab('Pairs',true,'PumpData market record');
}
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
function tradeTime(t){if(typeof t?.timestamp==='number')return t.timestamp<1e12?t.timestamp*1000:t.timestamp;const n=Date.parse(t?.timestamp||'');return Number.isNaN(n)?0:n}
function loadTradeTape(c){
 const host=$('#tradeTape');
 if(host)host.innerHTML='<div class="empty-note">Individual trade tape is not available from PumpData HTTP history. Launches, market prices and OHLCV remain PumpData-only.</div>';
}
function rememberCoin(c){if(!c?.mint)return;let rows=[];try{rows=JSON.parse(localStorage.getItem('pokobot.recent.v1')||'[]')}catch{}if(!Array.isArray(rows))rows=[];rows=[{mint:String(c.mint),symbol:String(c.symbol||c.name||'Coin').slice(0,18)},...rows.filter(x=>x&&x.mint!==c.mint)].slice(0,8);try{localStorage.setItem('pokobot.recent.v1',JSON.stringify(rows))}catch{}paintRecent()}function paintRecent(){const host=$('#recentCoins');if(!host)return;let rows=[];try{rows=JSON.parse(localStorage.getItem('pokobot.recent.v1')||'[]')}catch{}rows=(Array.isArray(rows)?rows:[]).filter(x=>x&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(String(x.mint)));host.hidden=!rows.length;host.innerHTML=rows.map(x=>'<button type="button" class="recent-chip" data-coin-mint="'+esc(x.mint)+'">'+esc(x.symbol||'Coin')+'</button>').join('')}function paintCoinLinks(c){const pump=$('#pumpLink'),scan=$('#solscanLink');if(pump)pump.href=c?.mint?'https://pump.fun/coin/'+encodeURIComponent(c.mint):'https://pump.fun';if(scan)scan.href=c?.mint?'https://solscan.io/token/'+encodeURIComponent(c.mint):'https://solscan.io'}function showCoin(mint){const c=coins.find(x=>x.mint===mint)||[...newPoolCache,...trendingPoolCache,...migratedPoolCache].find(x=>String(x?.mint)===String(mint));if(!c)return;selected=c;rememberCoin(c);paintCoinLinks(c);pinCoin(c.mint);void paintHoldings();renderCoinStats(c);paintDetailMeta(c);const briefHost=$('#coinBrief');if(briefHost)briefHost.innerHTML='<div class="empty-note">Open Intel for the evidence brief.</div>';$('#detailAvatar').innerHTML=tokenImageMarkup(c,true);$('#detailTitle').textContent=c.name;const addr=String(c.mint||''),short=addr.length>10?addr.slice(0,4)+'…'+addr.slice(-4):addr;$('#detailSymbol').textContent=[c.symbol,ago(c.created),short].filter(x=>x&&x!=='—').join(' · ');$('.detail-cap').innerHTML=capMarkup(c);$$('[data-detail-tab]').forEach(b=>b.classList.toggle('active',b.dataset.detailTab==='Holders'));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!=='Holders');showScreen('detail');if(c.uri&&!c.description)resolveLaunchImage(c.mint,c.uri);const born=Date.now()-new Date(c.created||0).getTime();if(born>=0&&born<3*3600000&&chartRange!=='1s'&&chartRange!=='1m'&&chartRange!=='5m'){chartRange='1m';$$('[data-range]').forEach(b=>b.classList.toggle('active',b.dataset.range==='1m'))}loadPumpChat(c);loadLinkedX(c);void openCoinFlow(c)}
const chartView={candles:[],label:'',name:'',range:'',start:0,count:48,follow:true,mode:'mc',style:'candles',yPad:0.12,cross:null,key:''};
function axisText(n){n=Number(n);if(!Number.isFinite(n))return '';const a=Math.abs(n);if(a>=1e6)return (n/1e6).toFixed(2)+'m';if(a>=1000)return (n/1000).toFixed(2)+'k';if(a>=1)return n.toFixed(2);return fmt(n)}
function chartScale(){const price=Number(selected?.price),cap=usdCap(selected),last=chartView.candles[chartView.candles.length-1],close=Number(last?.close);if(chartView.mode!=='mc'||!(cap>0)||!(close>0))return 1;if(price>0&&close/price>0.25&&close/price<4)return cap/price;return cap/close}
function clampChartView(){const n=chartView.candles.length||1;chartView.count=Math.max(8,Math.min(n,chartView.count||48));chartView.start=Math.max(0,Math.min(chartView.start,Math.max(0,n-chartView.count)));if(chartView.start+chartView.count>=n-0.51)chartView.follow=true}
function setChartData(candles,meta){const next=meta.key!==chartView.key;chartView.candles=candles;chartView.label=meta.label;chartView.name=meta.name;chartView.range=meta.range;chartView.live=!!meta.live;if(next){chartView.key=meta.key;chartView.follow=true;chartView.count=Math.min(candles.length,candles.length>24?48:candles.length);chartView.start=Math.max(0,candles.length-chartView.count);chartView.cross=null;chartView.yPad=0.12}else if(chartView.follow){chartView.count=Math.min(chartView.count,candles.length);chartView.start=Math.max(0,candles.length-chartView.count)}clampChartView();drawChart();if(selected){paintTradeBot(selected);maybeWatchExit()}}
function zoomChart(factor,anchor){const n=chartView.candles.length;if(n<2)return;const prev=chartView.count,next=Math.max(8,Math.min(n,prev*factor));const point=chartView.start+prev*(anchor??1);chartView.count=next;chartView.start=point-next*(anchor??1);chartView.follow=false;clampChartView();drawChart()}
function drawChart(){const boxes=$$('.chart-placeholder'),all=chartView.candles;if(!boxes.length||!all.length)return false;clampChartView();const start=chartView.start,count=chartView.count,slice=all.slice(Math.floor(start),Math.floor(start)+Math.round(count));if(!slice.length)return false;const scale=chartScale(),unit=scale===1?'Price':(Number(selected?.marketCap)>0?'MC':'FDV'),v=n=>n*scale;const vals=slice.flatMap(x=>[v(x.low),v(x.high)]).filter(n=>n>0).sort((a,b)=>a-b),lo=vals[Math.floor(vals.length*0.02)]??vals[0]??0,hi=vals[Math.max(0,Math.ceil(vals.length*0.98)-1)]??1,pad=Math.max((hi-lo)*0.14,Math.abs(hi)*0.01,1e-9),top=hi+pad,bot=lo-pad,span=top-bot||1;const W=600,H=340,L=6,R=72,T=10,B=12,plotW=W-L-R,plotH=H-T-B,step=plotW/slice.length,cw=Math.max(1,step*.98);const y=val=>T+(top-val)/span*plotH,maxVol=Math.max(1,...slice.map(x=>x.volume));const grid=[0,1,2,3].map(i=>{const gy=T+i*(plotH/3),val=top-(top-bot)*(i/3);return '<line x1="'+L+'" y1="'+gy.toFixed(1)+'" x2="'+(W-R)+'" y2="'+gy.toFixed(1)+'" stroke="#2a2a2e" stroke-dasharray="2 4"/><text x="'+(W-6)+'" y="'+(gy+4).toFixed(1)+'" fill="#8d8f96" font-size="11" text-anchor="end">'+esc(axisText(val))+'</text>'}).join('');let marks='';if(chartView.style==='line'){const pts=slice.map((x,i)=>(L+(i+.5)*step).toFixed(1)+','+y(v(x.close)).toFixed(1)).join(' ');marks='<polyline points="'+pts+'" fill="none" stroke="#8cf6a8" stroke-width="2"/>'}else{marks=slice.map((x,i)=>{const cx=L+(i+.5)*step,up=x.close>=x.open,color=up?'#79efa7':'#ff5266',o=y(v(x.open)),c=y(v(x.close)),topY=Math.min(o,c),body=Math.max(1.2,Math.abs(o-c));return '<line x1="'+cx.toFixed(1)+'" y1="'+y(v(x.high)).toFixed(1)+'" x2="'+cx.toFixed(1)+'" y2="'+y(v(x.low)).toFixed(1)+'" stroke="'+color+'"/><rect x="'+(cx-cw/2).toFixed(1)+'" y="'+topY.toFixed(1)+'" width="'+cw.toFixed(1)+'" height="'+body.toFixed(1)+'" fill="'+color+'"/>'}).join('')}const vols=slice.map((x,i)=>{const cx=L+(i+.5)*step,h=Math.max(1,(x.volume/maxVol)*18),up=x.close>=x.open;return '<rect x="'+(cx-cw/2).toFixed(1)+'" y="'+(H-B-h).toFixed(1)+'" width="'+cw.toFixed(1)+'" height="'+h.toFixed(1)+'" fill="'+(up?'#79efa7':'#ff5266')+'" opacity=".4"/>'}).join('');const last=slice[slice.length-1],lastY=y(v(last.close));const upLast=last.close>=(slice[0].open||last.open),tag=axisText(v(last.close)),tagColor=upLast?'#1f8a4c':'#c44755';const priceLine='<line x1="'+L+'" y1="'+lastY.toFixed(1)+'" x2="'+(W-R)+'" y2="'+lastY.toFixed(1)+'" stroke="'+tagColor+'" stroke-dasharray="2 3" opacity=".9"/><rect x="'+(W-R+2)+'" y="'+(lastY-9)+'" width="'+(R-6)+'" height="18" rx="4" fill="'+tagColor+'"/><text x="'+(W-8)+'" y="'+(lastY+4).toFixed(1)+'" fill="#fff" font-size="11" font-weight="700" text-anchor="end">'+esc(tag)+'</text>';let cross='';if(chartView.cross!=null){const i=Math.max(0,Math.min(slice.length-1,chartView.cross)),x=slice[i],cx=L+(i+.5)*step;cross='<line x1="'+cx.toFixed(1)+'" y1="'+T+'" x2="'+cx.toFixed(1)+'" y2="'+(T+plotH)+'" stroke="#d7d8dc" stroke-dasharray="2 2"/><text x="'+L+'" y="12" fill="#f4f5f5" font-size="11">O '+esc(fmt(v(x.open)))+' H '+esc(fmt(v(x.high)))+' L '+esc(fmt(v(x.low)))+' C '+esc(fmt(v(x.close)))+'</text>'}const tradeDots=(liveTrades||[]).slice(0,12).map(t=>{const ts=Math.floor(tradeTime(t)/1000);let idx=-1;for(let i=0;i<slice.length;i++){const next=slice[i+1];if(ts>=Number(slice[i].time)&&(!next||ts<Number(next.time))){idx=i;break}}if(idx<0||!Number.isFinite(Number(slice[idx].close)))return '';const px=L+idx*step+step/2,py=y(v(slice[idx].close));return '<circle cx="'+px.toFixed(1)+'" cy="'+py.toFixed(1)+'" r="3.4" fill="'+(t.is_buy?'#8cf6a8':'#ff5266')+'" stroke="#08090a" stroke-width="1"/>'}).join('');const svg='<svg viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none" role="img" aria-label="'+esc(chartView.name)+' '+esc(chartView.range)+' live candlestick chart">'+grid+vols+marks+priceLine+cross+tradeDots+'</svg>';const shown=slice[slice.length-1],change=slice[0].open?((shown.close-slice[0].open)/slice[0].open)*100:0;const readout='<div class="chart-readout"><b>'+fmt(v(shown.close),6)+'</b><span class="'+(change>=0?'positive':'negative')+'">'+pct(change)+'</span><small>'+esc(chartView.label)+' · '+all.length+' candles · '+esc(unit)+(Number(shown.volume)>0?' · '+Number(shown.volume).toFixed(2)+' SOL vol':'')+'</small></div>'+(chartView.live?'<div class="chart-live-state"><i></i> LIVE · 1S</div>':'');boxes.forEach(box=>{box.innerHTML=svg+readout});const latest=document.querySelector('[data-chart-latest]');if(latest)latest.hidden=chartView.follow;paintChartFacts(selected);return true}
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
function aggregatePumpCandles(candles,seconds){
 const buckets=new Map();
 for(const candle of candles){
  const time=Math.floor(candle.time/seconds)*seconds,old=buckets.get(time);
  if(!old)buckets.set(time,{time,open:candle.open,high:candle.high,low:candle.low,close:candle.close,volume:candle.volume});
  else{old.high=Math.max(old.high,candle.high);old.low=Math.min(old.low,candle.low);old.close=candle.close;old.volume+=candle.volume}
 }
 return [...buckets.values()].sort((a,b)=>a.time-b.time);
}
function paintCandleChart(boxes,c,range,candles,resolutionLabel){if(!candles?.length)return false;setChartData(candles,{key:range+':'+(c?.mint||''),label:resolutionLabel,name:c?.name||'Token',range,live:false});return true}
function chartMarketCapUsd(c){const usd=Number(c?.marketCap);if(Number.isFinite(usd)&&usd>0)return usd;const sol=Number(c?.marketCapSol);return Number.isFinite(sol)&&sol>0&&Number(solUsd)>0?sol*Number(solUsd):0}

async function loadChart(c,range){
 const request=++chartRequest,boxes=$$('.chart-placeholder');

 if(!c?.mint){boxes.forEach(box=>box.innerHTML='<div class="muted" style="padding:18px">Select a Pump.fun token to load its chart.</div>');return}
 const sourceRange=range==='15m'||range==='30m'?'1m':range==='1d'?'1h':range;
 const aggregateSeconds=range==='15m'?900:range==='30m'?1800:range==='1d'?86400:0;
 if(!['1s','1m','5m','1h'].includes(sourceRange)){boxes.forEach(box=>box.innerHTML='<div class="muted" style="padding:18px">This timeframe is not available from PumpData.</div>');return}
 chartBusy=true;
 boxes.forEach(box=>{if(!box.querySelector('svg'))box.innerHTML='<div class="muted" style="padding:18px">Loading PumpData '+esc(range)+' candles…</div>'});
 try{
  const plan=[{res:sourceRange,agg:aggregateSeconds,shown:range}];
  for(const res of ['1s','1m','5m','1h'])if(res!==sourceRange)plan.push({res,agg:0,shown:res});
  let painted=false,lastError=null;
  for(const step of plan){
   if(request!==chartRequest)return;
   if(!['1s','1m','5m','1h'].includes(step.res))continue;
   const body=await get(INTEL_API_BASE+'/api/free/pumpdata/candles?mint='+encodeURIComponent(c.mint)+'&res='+step.res+'&limit=500',20000);
   if(request!==chartRequest)return;
   const rows=Array.isArray(body?.data?.candles)?body.data.candles:[];
   let candles=normalizeCandleRows(rows.map(x=>({time:x[0],open:x[1],high:x[2],low:x[3],close:x[4],volume:x[5]??0})));
   if(step.agg)candles=aggregatePumpCandles(candles,step.agg);
   if(!candles.length){lastError=Error('PumpData returned no valid candles');continue}
   const label=(step.agg?range+' · aggregated from PumpData '+step.res:step.shown+' · PumpData')+(step.res===sourceRange?'':' · '+range+' was not indexed');
   if(!paintCandleChart(boxes,c,range,candles,label)){lastError=Error('No valid PumpData candles');continue}
   painted=true;break;
  }
  if(!painted)throw lastError||Error('PumpData returned no valid candles');
 }catch(error){
  if(request!==chartRequest)return;
  console.warn('POKOBOT PumpData chart unavailable',error);
  boxes.forEach(box=>{if(!box.querySelector('svg'))box.innerHTML='<div class="muted" style="padding:18px">PumpData has no indexed '+esc(range)+' candles for this coin yet. No other provider or fabricated candles are used.</div>'});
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
    if(imageUrl.protocol!=="https:"||imageUrl.username||imageUrl.password||!metadataHostAllowed(imageUrl.href))continue;
    const img=document.createElement("img");img.alt=profile.username?profile.username+" profile picture":"Pump.fun profile picture";img.loading="lazy";img.decoding="async";img.referrerPolicy="no-referrer";img.src=imageUrl.href;
    img.onerror=()=>{img.remove();host.textContent=wallet.slice(0,2).toUpperCase()};
    host.replaceChildren(img);host.title=profile.username||"Pump.fun profile";
   }
  }catch{}
 })().finally(()=>holderAvatarInflight.delete(key));
 holderAvatarInflight.set(key,task);return task;
}

const walletNoteCache=new Map();
function paintWalletNote(owner,text){const btn=document.querySelector('[data-wallet-funding="'+CSS.escape(owner)+'"]');const info=btn?.closest('.holder-row')?.querySelector('.holder-wallet-info');if(!info||info.querySelector('.holder-note'))return;const note=document.createElement('small');note.className='holder-note';note.textContent=text;info.appendChild(note)}
async function loadTopWalletNotes(holders){const mint=selected?.mint;if(!mint)return;const owners=(holders||[]).map(h=>String(h.owner||'')).filter(owner=>owner&&owner!==selected?.pool&&owner!==selected?.migrationPool).slice(0,3);for(const owner of owners){const hit=walletNoteCache.get(owner);if(hit&&Date.now()-hit.at<600000){paintWalletNote(owner,hit.text);continue}try{const body=await get(INTEL_API_BASE+'/api/free/pumpdata/wallet?address='+encodeURIComponent(owner),12000);if(selected?.mint!==mint)return;const w=body?.data?.wallet;if(!w||typeof w!=='object')continue;const hold=Number(w.recent?.median_hold_s);const pace=!Number.isFinite(hold)?'hold time not supplied':hold>=3600?'longer holds on record ('+Math.round(hold/3600)+'h median)':hold<180?'short-term on record ('+Math.round(hold)+'s median)':'mixed hold times on record ('+Math.round(hold)+'s median)';const snipes=Number(w.recent?.snipe_share);const text=(w.class?String(w.class)+' · ':'')+pace+(Number.isFinite(snipes)&&snipes>0?' · '+Math.round(snipes*100)+'% of its own trades were snipes':'')+'. PumpData record across coins, not how long this wallet has held this token.';walletNoteCache.set(owner,{at:Date.now(),text});paintWalletNote(owner,text)}catch{}}}
function renderHolderBubbles(holders){
 const rows=(holders||[]).filter(h=>Number(h.percent_of_supply)>0).slice(0,12);
 if(!rows.length)return '<section class="holder-bubblemap"><b>Holder map</b><p class="muted">No verified holder percentages are available for a proportional map.</p></section>';
 const max=Math.max(...rows.map(h=>Number(h.percent_of_supply)||0),1);
 return '<section class="holder-bubblemap"><div class="holder-bubblemap-head"><b>Holder bubblemap</b><small>Bubble size follows visible supply share</small></div><div class="holder-bubbles">'+rows.map((h,i)=>{const pct=Number(h.percent_of_supply)||0,size=Math.round(42+Math.sqrt(pct/max)*50),owner=String(h.owner||'');return '<a class="holder-bubble" style="width:'+size+'px;height:'+size+'px" href="https://solscan.io/account/'+encodeURIComponent(owner)+'" target="_blank" rel="noopener noreferrer" title="'+esc(owner)+' · '+pctLabel(pct)+'"><b>#'+(i+1)+'</b><span>'+pctLabel(pct)+'</span></a>'}).join('')+'</div><p class="muted">Visible top-account distribution only; this is not an ownership-cluster map.</p></section>';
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
  panel.innerHTML='<div class="holder-list-head"><div><h3 class="audit-title">Top holders</h3><p class="muted">Ranked by aggregated wallet balance</p></div><span class="holder-source">ON-CHAIN</span></div><div class="holder-summary"><span>Unique holders <b>'+count(countValue)+'</b></span><span>Top 10 supply <b>'+pctLabel(top10)+'</b></span></div><p class="muted">Source: Solana public RPC · '+count(profile.scanned_accounts)+' token accounts scanned. Balances are aggregated by wallet. Pool, dev and first-10-second labels are shown only when that address is known.</p><ol class="holder-list">'+renderHolderBubbles(holders)+renderHolderRows(holders,'full')+'</ol>'+(holders.length?'':'<p class="muted">No non-zero public holder accounts were returned.</p>');
  loadHolderAvatars(holders);loadTopWalletNotes(holders);
 }
}
function renderQuickHolderProfile(profile){
 const panel=$('[data-detail-panel="Holders"]'),holders=Array.isArray(profile.sample_holders)?profile.sample_holders:[];
 if(!panel)return;
 panel.innerHTML='<div class="holder-list-head"><div><h3 class="audit-title">Top holder accounts</h3><p class="muted">Largest accounts in the free snapshot</p></div><span class="holder-source">SAMPLE</span></div><div class="holder-summary"><span>Wallets sampled <b>'+count(profile.sample_wallet_count)+'</b></span><span>Sample top 10 <b>'+pctLabel(profile.sample_top10_percent)+'</b></span></div><p class="muted">This is a sample of the largest accounts, not a complete holder count.</p><button type="button" class="scan-button" data-holder-scan="full">Run complete holder scan</button><ol class="holder-list">'+renderHolderBubbles(holders)+renderHolderRows(holders,'sample')+'</ol>'+(holders.length?'':'<p class="muted">No non-zero public holder accounts were returned.</p>')+'';
 loadHolderAvatars(holders);loadTopWalletNotes(holders);
}
function holderUiAmountClient(raw,decimals){
 const value=BigInt(raw||"0"),base=10n**BigInt(decimals),whole=value/base,fraction=(value%base).toString().padStart(decimals,"0").replace(/0+$/,"");
 return fraction?whole.toString()+"."+fraction:whole.toString();
}
function holderPercentClient(amount,supply){return supply>0n?Number(amount*100000n/supply)/1000:null}
async function loadCompleteHolderProfile(c,request,panel){
 const wallets=new Map(),seenCursors=new Set(),seenAccountKeys=new Set(),seenHolderAccounts=new Set();let supplyRaw=null,decimals=null,scannedAccounts=0,pages=0,programIndex=0,cursor=null;
 do{
  if(pages>=100)throw Error("Complete holder scan exceeded the 1,000,000-account safety limit. No partial totals are shown.");
  if(cursor){if(seenCursors.has(cursor))throw Error("Holder pagination repeated a cursor at page "+(pages+1)+" ("+cursor.slice(0,8)+"). Scan stopped rather than double-counting wallets.");seenCursors.add(cursor)}
  const holdersBase=INTEL_API_BASE+"/api/holders-v2";
  const url=cursor
   ?holdersBase+"/"+encodeURIComponent(cursor)+"?token_address="+encodeURIComponent(c.mint)+"&program="+programIndex+"&page="+(pages+1)
   :holdersBase+"?token_address="+encodeURIComponent(c.mint)+"&program="+programIndex+"&page="+(pages+1);
  const page=await getFresh(url,30000);
  if(request!==holderRequest||selected?.mint!==c.mint)return null;
  if(page?.success!==true)throw Error(page?.detail||page?.error||"Holder page unavailable");
  if(!Array.isArray(page.holders)||!Number.isSafeInteger(Number(page.account_count))||Number(page.account_count)<0)throw Error("Holder page was incomplete or malformed. No partial totals are shown.");
  if(page.account_keys!=null&&(!Array.isArray(page.account_keys)||page.account_keys.length!==Number(page.account_count)))throw Error("Holder page account-key ledger was incomplete. No partial totals are shown.");
  if(Number.isInteger(page.program_index))programIndex=page.program_index;
  if(page.supply_amount!=null&&page.supply_amount!==""){
   if(!/^\d+$/.test(String(page.supply_amount))||!Number.isInteger(page.decimals)||page.decimals<0||page.decimals>18)throw Error("Token supply metadata was invalid. No holder percentages are shown.");
   if(supplyRaw!==null&&(String(supplyRaw)!==String(page.supply_amount)||decimals!==page.decimals))throw Error("Token supply changed during pagination. Restart the scan to avoid mixed-supply percentages.");
   supplyRaw=String(page.supply_amount);decimals=page.decimals;
  }
  if(Array.isArray(page.account_keys)){
   for(const key of page.account_keys){
    if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(String(key)))throw Error("Holder page contained an invalid token-account key. No partial totals are shown.");
    if(!seenAccountKeys.has(key)){seenAccountKeys.add(key);scannedAccounts++}
   }
  }else scannedAccounts+=Number(page.account_count);
  pages++;
  for(const holder of page.holders){
   const owner=String(holder?.owner||""),tokenAccount=String(holder?.token_account||"");
   if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(owner)||!/^\d+$/.test(String(holder?.amount??"")))throw Error("Holder page contained an invalid wallet or balance. No partial totals are shown.");
   if(tokenAccount&&!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(tokenAccount))throw Error("Holder page contained an invalid token-account key. No partial totals are shown.");
   if(tokenAccount&&seenHolderAccounts.has(tokenAccount))continue;
   if(tokenAccount)seenHolderAccounts.add(tokenAccount);
   const amount=BigInt(holder.amount);
   if(amount>0n)wallets.set(owner,(wallets.get(owner)||0n)+amount);
  }
  if(panel)panel.innerHTML='<div class="empty-note">Scanning complete on-chain holders… '+count(scannedAccounts)+' token accounts checked across '+pages+' pages. No partial totals are being presented.</div>';
  // Helius can emit an empty terminal page while still carrying its prior
  // cursor. Stop on zero returned accounts; only treat a repeated cursor on
  // a non-empty page as an unsafe pagination failure.
  const holderPageDebug={page:pages,accountCount:Number(page.account_count),uniqueAccounts:scannedAccounts,holders:page.holders.length,cursorIn:cursor?.slice(0,8)||null,cursorOut:page.next_cursor?.slice(0,8)||null,cursorUsed:page.cursor_used??null,cursorRepeated:page.cursor_repeated??null,programIndex,done:Number(page.account_count)===0||!page.next_cursor};
  if(panel)panel.dataset.holderLastPage=JSON.stringify(holderPageDebug);
  console.log("POKOBOT holder page",JSON.stringify(holderPageDebug));
  cursor=Number(page.account_count)===0?null:(page.next_cursor||null);
 }while(cursor);
 if(supplyRaw===null||!Number.isInteger(decimals)||BigInt(supplyRaw)<=0n)throw Error("Token supply unavailable after holder pagination");
 const supply=BigInt(supplyRaw),ranked=[...wallets.entries()].sort((a,b)=>a[1]===b[1]?0:a[1]>b[1]?-1:1),top10=ranked.slice(0,10).reduce((sum,item)=>sum+item[1],0n);
 const deployer=String(c.deployer||'');const deployerAmount=deployer?wallets.get(deployer)||0n:null;const devHoldingsPercent=deployerAmount===null?null:holderPercentClient(deployerAmount,supply);
 return {success:true,mode:"full",complete:true,source:"Solana public RPC · complete paginated on-chain scan",coverage:"complete-visible-token-accounts",holder_count:wallets.size,top10_percent:holderPercentClient(top10,supply),dev_holdings_percent:devHoldingsPercent,scanned_accounts:scannedAccounts,decimals,top_holders:ranked.map(([owner,amount])=>({owner,amount:holderUiAmountClient(amount.toString(),decimals),percent_of_supply:holderPercentClient(amount,supply)})),fetched_at:new Date().toISOString()};
}
async function loadHolderProfile(c,mode='quick'){
 if(!c?.mint)return;
 if(holderFullInflight.has(c.mint))return;
 const request=++holderRequest;
 if(mode==='full')holderFullInflight.add(c.mint);
 const panel=$('[data-detail-panel="Holders"]');
 const base=HOLDER_PROFILE_API+'?token_address='+encodeURIComponent(c.mint);
 if(mode==='quick'){
  if(panel&&!renderKnownHolderFacts(c))panel.innerHTML='<div class="empty-note">Loading quick holder snapshot…</div>';
  try{
   const profile=await get(base+'&mode=quick',30000);
   if(request!==holderRequest||selected?.mint!==c.mint)return;
   if(profile?.success!==true||profile.complete!==false)throw Error(profile?.error||'Quick sample unavailable');
   renderQuickHolderProfile(profile);reportTab('Holders',true,'quick snapshot in');loadHolderProfile(c,'full');
  }catch(error){
   if(request===holderRequest&&selected?.mint===c.mint&&panel)panel.innerHTML='<div class="empty-note">Quick holder sample unavailable. Open Holders to retry the on-chain scan.</div>';reportTab('Holders',false,'quick snapshot failed');
  }
  return;
 }
 try{
  const cached=JSON.parse(localStorage.getItem('pokobot.holders.full.v1:'+c.mint)||'null');
  if(cached?.complete===true&&Array.isArray(cached.top_holders)&&Number.isFinite(Number(cached.holder_count))&&cached.top10_percent!=null&&Number.isFinite(Number(cached.top10_percent))&&Number.isFinite(Number(cached.scanned_accounts))&&Date.now()-new Date(cached.fetched_at).getTime()<300000){
   if(request===holderRequest&&selected?.mint===c.mint){c.holders=cached.holder_count;c.top10Pct=Number.isFinite(Number(cached.top10_percent))&&cached.top10_percent!=null?Number(cached.top10_percent):null;c.top10Source='full';c.holdersComplete=true;if(cached.dev_holdings_percent!=null){c.devPct=Number(cached.dev_holdings_percent);c.devPctSource='Creator wallet · full on-chain scan'}renderAll();refreshCoinAudit(c);maybeRefreshBrief();renderHolderProfile(cached)}
   holderFullInflight.delete(c.mint);
   return;
  }
 }catch{}
 if(panel)panel.innerHTML='<div class="empty-note">Starting complete on-chain holder scan…</div>';
 try{
  const profile=await loadCompleteHolderProfile(c,request,panel);
  if(!profile||request!==holderRequest||selected?.mint!==c.mint)return;
  c.holders=profile.holder_count;c.top10Pct=Number.isFinite(Number(profile.top10_percent))&&profile.top10_percent!=null?Number(profile.top10_percent):null;c.top10Source='full';c.holdersComplete=profile.complete===true;if(profile.dev_holdings_percent!=null){c.devPct=Number(profile.dev_holdings_percent);c.devPctSource='Creator wallet · full on-chain scan'}renderAll();refreshCoinAudit(c);maybeRefreshBrief();
  try{localStorage.setItem('pokobot.holders.full.v1:'+c.mint,JSON.stringify(profile))}catch{}
  renderHolderProfile(profile);reportTab('Holders',true,(Number(profile?.holder_count)||Number(c.holders)||0)+' holders');
 }catch(error){
  if(request===holderRequest&&selected?.mint===c.mint&&panel){const note='<p class="muted">Complete holder scan stopped: '+esc(error.message||'unavailable')+'. The wallet list above is the largest-account sample, not a full holder count.</p>';if(panel.querySelector('.holder-list'))panel.insertAdjacentHTML('beforeend',note);else panel.innerHTML='<div class="empty-note">'+esc(error.message||'Complete holder scan unavailable')+'.</div>'}
 }finally{
  if(mode==='full')holderFullInflight.delete(c.mint);
 }
}
function setLocalSort(scope,mode){if(scope==='standings')standingsSort=mode;else discoverSort=mode;const nav=$('[data-sort-scope="'+scope+'"]');if(nav)nav.querySelectorAll('button[data-local-sort]').forEach(b=>b.classList.toggle('active',b.dataset.localSort===mode));if(scope==='standings')renderList($('#standingsRows'),standingsList(),mode);else renderList($('#trendingRows'),feedRows(mode),mode)}
function setFeed(tab){const mode=tab.dataset.feedTab;activeFeed=mode;$$('[data-feed-tab]').forEach(x=>x.classList.toggle('active',x===tab));const titles={New:'New pairs',Watch:'Saved',Migrated:'Migrated pairs','Recently launched':'Last 24 hours'};$('#feedTitle').textContent=titles[mode]||mode;renderFeed(mode)}
$('#coinRows').innerHTML='<div class="empty-note">Connecting to live Solana pools…</div>';$('#trendingRows').innerHTML='<div class="empty-note">Loading market activity…</div>';$('#standingsRows').innerHTML='<div class="empty-note">Loading movers…</div>';
const metaInflight=new Set(),metaAttempted=new Set();
function gatewayUrl(value){const raw=String(value||'').trim();if(!raw)return '';if(raw.startsWith('ipfs://'))return 'https://ipfs.filebase.io/ipfs/'+raw.slice(7);return raw.replace('https://ipfs.io/ipfs/','https://ipfs.filebase.io/ipfs/')}
function metaSocials(meta){const ext=meta?.extensions||{};return [['twitter',meta?.twitter||ext.twitter],['telegram',meta?.telegram||ext.telegram],['website',meta?.website||meta?.external_url||ext.website]].map(([type,url])=>{const href=safeExternalUrl(String(url||'').startsWith('http')?url:'');return href?{type,url:href}:null}).filter(Boolean)}
function paintDetailMeta(c){const el=$('#detailMeta');if(!el)return;const text=String(c?.description||'').replace(/\s+/g,' ').trim();el.hidden=!text;el.textContent=text}
function applyTokenMeta(mint,meta){if(!meta||typeof meta!=='object')return false;const image=gatewayUrl(meta.image||meta.image_uri||''),description=typeof meta.description==='string'?meta.description.replace(/\s+/g,' ').trim().slice(0,600):'',socials=metaSocials(meta);let changed=false;for(const list of [coins,newPoolCache,trendingPoolCache,poolCache]){const coin=list.find(c=>c.mint===mint);if(!coin)continue;if(image.startsWith('https://')&&image.length<500&&!coin.image){coin.image=image;changed=true}if(description&&!coin.description){coin.description=description;changed=true}if(socials.length&&!(coin.socials||[]).length){coin.socials=socials;changed=true}if(meta.name&&(!coin.name||coin.name==='Unknown token'||coin.name==='New token'||isMintFallbackName(coin.name))){coin.name=String(meta.name).slice(0,40);changed=true}if(meta.symbol&&!coin.symbol){coin.symbol=String(meta.symbol).slice(0,12);changed=true}}if(selected?.mint===mint){const fresh=coins.find(c=>c.mint===mint);if(fresh)selected=fresh;paintDetailMeta(selected);lookTweet(selected);const about=$('[data-detail-panel="About"]');if(about&&!about.hidden)loadTokenAbout(selected);const avatar=$('#detailAvatar');if(avatar)avatar.innerHTML=tokenImageMarkup(selected,true)}return changed}
function enrichMissingTokenNames(rows){for(const coin of (Array.isArray(rows)?rows:[]).filter(c=>isMintFallbackName(c?.name)&&c.uri).slice(0,8))resolveLaunchImage(coin.mint,coin.uri)}
function metadataHostAllowed(value){try{const host=new URL(gatewayUrl(value)).hostname.toLowerCase();return /(^|\.)((ipfs\.io)|(ipfs\.filebase\.io)|(cf-ipfs\.com)|(gateway\.pinata\.cloud)|(pump\.mypinata\.cloud)|(arweave\.net)|(metadata\.pumployer\.fun))$/.test(host)}catch{return false}}
async function resolveLaunchImage(mint,uri){if(!mint||!uri||!/^https:\/\/|^ipfs:\/\//i.test(uri)||metaInflight.has(mint)||metaAttempted.has(mint))return;metaAttempted.add(mint);metaInflight.add(mint);try{let meta=null;if(metadataHostAllowed(uri)){try{meta=await get(gatewayUrl(uri),8000)}catch{}}if(!meta?.image&&!meta?.description&&!meta?.name&&!meta?.symbol){try{meta=await get(INTEL_API_BASE+'/api/token-meta?uri='+encodeURIComponent(uri),6000)}catch{}}if(applyTokenMeta(mint,meta))renderAll()}catch{}finally{metaInflight.delete(mint)}}


const chartPointers=new Map();let chartPinch=0,chartPinchCount=0,chartPanX=0,chartPanStart=0,chartScaleDrag=false,chartTap=0;
function rebaseChartPan(){const remaining=chartPointers.values().next().value;if(remaining){chartPanX=remaining.x;chartPanStart=chartView.start;chartScaleDrag=false}}
document.addEventListener('pointerdown',event=>{const svg=event.target instanceof Element?event.target.closest('.chart-placeholder svg'):null;if(!svg||!chartView.candles.length)return;event.preventDefault();chartPointers.set(event.pointerId,{x:event.clientX,y:event.clientY});if(chartPointers.size===1){chartPanX=event.clientX;chartPanStart=chartView.start;const rect=svg.getBoundingClientRect();chartScaleDrag=(event.clientX-rect.left)/rect.width>0.86;const now=Date.now();if(now-chartTap<280){chartView.follow=true;chartView.yPad=0.12;chartView.count=Math.min(chartView.candles.length,48);chartView.start=Math.max(0,chartView.candles.length-chartView.count);chartPanStart=chartView.start;drawChart()}chartTap=now}else if(chartPointers.size===2){const pts=[...chartPointers.values()];chartPinch=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y)||1;chartPinchCount=chartView.count;chartScaleDrag=false}});
document.addEventListener('pointermove',event=>{if(!chartPointers.has(event.pointerId))return;const svg=document.querySelector('.chart-placeholder svg');if(!svg)return;event.preventDefault();const prev=chartPointers.get(event.pointerId);chartPointers.set(event.pointerId,{x:event.clientX,y:event.clientY});if(chartPointers.size>=2){const pts=[...chartPointers.values()],dist=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y)||1;chartView.count=chartPinchCount*(chartPinch/dist);chartView.follow=false}else if(chartScaleDrag){chartView.yPad=Math.max(0.02,Math.min(0.9,chartView.yPad+(event.clientY-prev.y)*0.003))}else{const rect=svg.getBoundingClientRect(),candlePx=Math.max(1,rect.width*.84/chartView.count);chartView.start=chartPanStart-(event.clientX-chartPanX)/candlePx;chartView.follow=false;chartView.cross=Math.round((((event.clientX-rect.left)/rect.width)*chartView.count)-.5)}clampChartView();drawChart()},{passive:false});
const endChartPointer=event=>{chartPointers.delete(event.pointerId);if(chartPointers.size===1){rebaseChartPan();chartView.cross=null}else if(!chartPointers.size){chartPinch=0;chartView.cross=null;drawChart()}};
document.addEventListener('pointerup',endChartPointer);document.addEventListener('pointercancel',endChartPointer);
document.addEventListener('wheel',event=>{const svg=event.target instanceof Element?event.target.closest('.chart-placeholder svg'):null;if(!svg)return;event.preventDefault();const rect=svg.getBoundingClientRect();zoomChart(event.deltaY>0?1.18:.84,Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width)))},{passive:false});
$$('[data-chart-zoom]').forEach(b=>b.addEventListener('click',()=>zoomChart(b.dataset.chartZoom==='in'?0.72:1.4,1)));
document.querySelector('[data-chart-latest]')?.addEventListener('click',()=>{chartView.follow=true;chartView.start=Math.max(0,chartView.candles.length-chartView.count);drawChart()});
document.querySelector('[data-chart-settings]')?.addEventListener('click',()=>{const panel=$('#chartSettings');if(panel)panel.hidden=!panel.hidden});
$$('[data-chart-mode]').forEach(b=>b.addEventListener('click',()=>{chartView.mode=b.dataset.chartMode;$$('[data-chart-mode]').forEach(x=>x.classList.toggle('active',x===b));drawChart()}));
$$('[data-chart-style]').forEach(b=>b.addEventListener('click',()=>{chartView.style=b.dataset.chartStyle;$$('[data-chart-style]').forEach(x=>x.classList.toggle('active',x===b));drawChart()}));
readCache();loadExitArm();document.addEventListener('click',e=>{const target=e.target instanceof Element?e.target:e.target?.parentElement;if(!target)return;if(deskClick(e,target))return;const auditBtn=target.closest('[data-audit-toggle]');if(auditBtn){e.preventDefault();const mint=auditBtn.dataset.auditToggle;const panel=document.querySelector('[data-audit-panel="'+CSS.escape(mint)+'"]');if(panel){panel.hidden=!panel.hidden;if(!panel.hidden){const coin=[...coins,...newPoolCache,...trendingPoolCache,...migratedPoolCache].find(x=>x&&x.mint===mint);if(coin)loadCoinAuditEvidence(coin)}}return}const bubbleBtn=target.closest('[data-about-holders]');if(bubbleBtn&&selected){e.preventDefault();const tab=document.querySelector('[data-detail-tab="Holders"]');if(tab)tab.click();document.querySelector('[data-detail-panel="Holders"]')?.scrollIntoView({block:'start',behavior:'smooth'});return}const fundingBtn=target.closest('[data-wallet-funding]');if(fundingBtn){e.preventDefault();loadWalletFunding(fundingBtn.dataset.walletFunding,fundingBtn);return}const pairBtn=target.closest('[data-use-pair]');if(pairBtn&&selected){e.preventDefault();selected.pool=pairBtn.dataset.usePair||selected.pool;if(pairBtn.dataset.pairDex)selected.dex=pairBtn.dataset.pairDex;const liq=Number(pairBtn.dataset.pairLiq);if(liq>0)selected.liquidity=liq;showScreen('detail');loadChart(selected,chartRange);document.querySelector('.token-chart')?.scrollIntoView({block:'start'});return}const c=target.closest('[data-coin-mint]');if(c){e.preventDefault();const mint=c.dataset.coinMint;const byMint=coins.find(x=>String(x.mint)===String(mint));const cached=[...newPoolCache,...trendingPoolCache,...migratedPoolCache].find(x=>String(x?.mint)===String(mint));const index=Number(c.dataset.coinIndex);const coin=byMint||cached||(Number.isInteger(index)&&index>=0?coins[index]:null);if(coin&&c.closest('#calloutCoinRows')){selected=coin;loadCallouts(coin);loadLinkedX(coin);document.querySelector('#calloutsRows')?.scrollIntoView({block:'start'});return}if(coin){try{showCoin(coin.mint)}catch(error){console.error('POKOBOT coin page failed to open',error);showScreen('detail');const title=$('#detailTitle');if(title)title.textContent=coin.name||coin.symbol||'Token';const symbol=$('#detailSymbol');if(symbol)symbol.textContent=(coin.symbol||'')+' · Solana';}}return}const s=target.closest('[data-screen]');if(s){e.preventDefault();showScreen(s.dataset.screen);return}const sort=target.closest('[data-local-sort]');if(sort){e.preventDefault();setLocalSort(sort.closest('[data-sort-scope]')?.dataset.sortScope,sort.dataset.localSort);return}const t=target.closest('[data-detail-tab]');if(t){e.preventDefault();$$('[data-detail-tab]').forEach(b=>b.classList.toggle('active',b===t));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!==t.dataset.detailTab);paintTabReport();const tab=t.dataset.detailTab;if(tab==='Holders'&&selected&&!tabFresh('Holders',45000))loadHolderProfile(selected,'quick');if(tab==='About'&&selected)loadTokenAbout(selected);if(tab==='Intel'&&selected&&!tabFresh('Intel',180000))loadCoinBrief(selected);if(tab==='Pairs'&&selected&&!tabFresh('Pairs',120000))loadTokenPairs(selected);return}const scan=target.closest('[data-holder-scan]');if(scan&&selected){e.preventDefault();loadHolderProfile(selected,'full');return}const brief=target.closest('[data-ai-brief]');if(brief&&selected){e.preventDefault();const host=$('#coinBrief');if(host)host.hidden=false;loadCoinBrief(selected);return}} ,true);$$('[data-feed-tab]').forEach(b=>b.addEventListener('click',()=>setFeed(b)));$$('[data-range]').forEach(b=>b.addEventListener('click',()=>{$$('[data-range]').forEach(x=>x.classList.toggle('active',x===b));chartRange=b.dataset.range||b.textContent.trim().toLowerCase();if(selected)loadChart(selected,chartRange)}));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!=='Holders');
const statAt=new Map();
function renderKnownHolderFacts(c){const panel=$('[data-detail-panel="Holders"]');if(!panel||!c)return false;const bits=[];if(Number(c.holders)>0)bits.push('<span>Holders <b>'+count(c.holders)+'</b></span>');if(Number.isFinite(Number(c.devPct)))bits.push('<span>Dev <b>'+pctLabel(c.devPct)+'</b></span>');if(Number.isFinite(Number(c.bundlerPct)))bits.push('<span>Bundlers <b>'+pctLabel(c.bundlerPct)+'</b></span>');if(Number.isFinite(Number(c.top10Pct)))bits.push('<span>Top 10 <b>'+pctLabel(c.top10Pct)+'</b></span>');if(!bits.length)return false;panel.innerHTML='<h3 class="audit-title">Indexed holder facts</h3><div class="holder-summary">'+bits.join('')+'</div><p class="muted">Jupiter datapi. The on-chain account list replaces this when the snapshot returns.</p>';return true}
async function openCoinFlow(c){const token=++coinFlow,mint=c?.mint;if(!mint)return;const alive=()=>token===coinFlow&&selected?.mint===mint;loadTradeTape(c);trackSelectedX(c);enrichVisibleIdentities(c);if(c.uri&&!c.description)resolveLaunchImage(mint,c.uri);if(c.pool)loadChart(c,chartRange);else $$('.chart-placeholder').forEach(box=>{box.innerHTML='<div class="muted" style="padding:18px">Loading PumpData candle history by mint…</div>'});if(!alive())return;if(String(chartView.key||'').indexOf(mint)===-1)loadChart(c,chartRange);if(!alive())return;renderCoinStats(selected);paintDetailMeta(selected);const about=$('[data-detail-panel="About"]');if(about&&!about.hidden)loadTokenAbout(selected);const holders=$('[data-detail-panel="Holders"]');if(holders&&!holders.hidden)loadHolderProfile(selected,'quick');loadMintAuth(selected);lookTweet(selected);maybeRefreshBrief();renderAll()}

loadPools(true).then(()=>loadMarket(true));setInterval(()=>loadPools(),POLL_POOLS);setInterval(()=>loadMarket(),POLL_MARKET);chartTimer=setInterval(()=>{if(activeScreen==='detail'&&selected&&document.visibilityState==='visible'&&!chartBusy)loadChart(selected,chartRange )},30000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){return}loadPools(true);loadMarket(true);if(activeScreen==='standings')loadStandingsBoard();if(activeScreen==='detail'&&selected&&!chartBusy)loadChart(selected,chartRange)});
window.addEventListener('pagehide',()=>{if(cacheWriteTimer){clearTimeout(cacheWriteTimer);cacheWriteTimer=null;persistCache()}});

function loadWatch(){try{const v=JSON.parse(localStorage.getItem('pokobot.watch.v1')||'[]');return new Set(Array.isArray(v)?v.filter(x=>typeof x==='string'):[])}catch{return new Set()}}
function loadAlerts(){try{const v=JSON.parse(localStorage.getItem('pokobot.alerts.v1')||'[]');return Array.isArray(v)?v.filter(x=>x&&x.mint&&x.text):[]}catch{return []}}
function holderMarks(owner){if(!owner||!selected)return '';const marks=[];if(owner===selected.pool||owner===selected.migrationPool)marks.push('liquidity pool');if(selected.deployer&&owner===selected.deployer)marks.push('dev');if(Array.isArray(selected.bundlerWallets)&&selected.bundlerWallets.includes(owner))marks.push('first 10s buyer');return marks.length?' <em class="mark">'+marks.join(' · ')+'</em>':''}
async function runJarvisDeepScan(c){
 if(!c?.mint)return;
 const text=$('#tradeBotText');
 if(text)text.textContent='Jarvis is refreshing market, chart, holder, authority, linked-post and evidence checks…';
 await Promise.allSettled([
  loadChart(c,chartRange),
  loadHolderProfile(c,'quick'),
  loadMintAuth(c),
  lookTweet(c),
  loadCallouts(c)
 ]);
 if(selected?.mint===c.mint){paintTradeBot(c);maybeRefreshBrief();renderCoinStats(c)}
 if(text)text.textContent='Jarvis scan complete. The selected coin’s X narrative, source posts, Intel and Holders have been refreshed.';
}
function deskClick(e,target){if(target.closest('[data-bot-scan]')){e.preventDefault();runJarvisDeepScan(selected);return true}if(target.closest('[data-bot-arm]')){e.preventDefault();toggleExitArm();return true}if(target.closest('[data-bot-explain]')){e.preventDefault();$$('[data-detail-tab]').forEach(b=>b.classList.toggle('active',b.dataset.detailTab==='Intel'));$$('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!=='Intel');if(selected)loadCoinBrief(selected);document.querySelector('[data-detail-panel="Intel"]')?.scrollIntoView({block:'nearest'});return true}const watchBtn=target.closest('[data-watch]');if(watchBtn){e.preventDefault();e.stopPropagation();toggleWatch(watchBtn.dataset.watch);return true}const copyBtn=target.closest('[data-copy-mint]');if(copyBtn){e.preventDefault();copyMint();return true}const slipBtn=target.closest('[data-slip]');if(slipBtn){e.preventDefault();const input=$('#slippageBps');if(input)input.value=String(Math.min(500,Math.max(10,Number(slipBtn.dataset.slip)||100)));buyQuote=null;paintTradeSide();return true}if(target.closest('.deposit-button')){e.preventDefault();connectWallet();return true}if(target.closest('.notification-button')){e.preventDefault();toggleAlerts();return true}if(target.closest('[data-close-alerts]')){e.preventDefault();toggleAlerts(false);return true}if(target.closest('[data-feed-settings]')){e.preventDefault();const sheet=$('#feedSettings');if(sheet)sheet.hidden=!sheet.hidden;return true}if(target.closest('[data-sol-filter]')){e.preventDefault();solOnly=!solOnly;document.querySelector('[data-sol-filter]')?.classList.toggle('active',solOnly);renderAll();return true}const sideBtn=target.closest('[data-trade-side]');if(sideBtn){e.preventDefault();tradeSide=sideBtn.dataset.tradeSide==='sell'?'sell':'buy';buyQuote=null;paintTradeSide();return true}const sellBtn=target.closest('[data-sell-pct]');if(sellBtn){e.preventDefault();sellPct=Number(sellBtn.dataset.sellPct)||1;buyQuote=null;$$('[data-sell-pct]').forEach(b=>b.classList.toggle('active',Number(b.dataset.sellPct)===sellPct));paintTradeSide();return true}const amt=target.closest('[data-buy-sol]');if(amt){e.preventDefault();setBuyAmount(Number(amt.dataset.buySol));return true}if(target.closest('#buyConfirm')){e.preventDefault();confirmBuy();return true}const jump=target.closest('[data-alert-mint]');if(jump){e.preventDefault();toggleAlerts(false);showCoin(jump.dataset.alertMint);return true}return false}
function toggleWatch(mint){if(!mint)return;if(watch.has(mint))watch.delete(mint);else watch.add(mint);try{localStorage.setItem('pokobot.watch.v1',JSON.stringify([...watch]))}catch{}renderAll()}
function copyMint(){const mint=selected?.mint;if(!mint)return;const done=()=>{const btn=document.querySelector('[data-copy-mint]');if(!btn)return;btn.textContent='Copied';setTimeout(()=>{btn.textContent='Copy mint'},900)};const fallback=()=>{const ta=document.createElement('textarea');ta.value=mint;document.body.appendChild(ta);ta.select();try{document.execCommand('copy');done()}catch{}ta.remove()};if(navigator.clipboard?.writeText)navigator.clipboard.writeText(mint).then(done).catch(fallback);else fallback()}
function paintAlerts(){const sheet=$('#alertSheet');const btn=document.querySelector('.notification-button');if(btn){btn.classList.toggle('has-alerts',alerts.length>0);btn.setAttribute('data-count',String(alerts.length))}if(!sheet||sheet.hidden)return;sheet.innerHTML='<div class="desk-sheet-head"><b>Alerts</b><button type="button" data-close-alerts>Close</button></div>'+(alerts.length?alerts.map(a=>'<button type="button" class="alert-row" data-alert-mint="'+esc(a.mint)+'"><b>'+esc(a.name||'Coin')+'</b><span>'+esc(a.text)+'</span><small>'+esc(ago(a.at))+'</small></button>').join(''):'<p class="muted">No alerts yet. Saved coins and the open coin are watched for a skip verdict, the curve crossing 80%, a graduation, a dev sell, the same ticker launching again, a dev balance jump of 5 points, or liquidity falling by 40%.</p>')}
function toggleAlerts(force){const sheet=$('#alertSheet');if(!sheet)return;sheet.hidden=force===false?true:force===true?false:!sheet.hidden;paintAlerts()}
function scanAlerts(){if(document.visibilityState==='hidden')return;const care=new Set(watch);if(selected?.mint)care.add(selected.mint);for(const mint of care){const c=coins.find(x=>x.mint===mint);if(!c)continue;const prev=alertSeen.get(mint);const cur={curve:curvePct(c),dev:Number(c.devPct),liq:Number(c.liquidity),level:tradeVerdict(c).level};alertSeen.set(mint,cur);if(!prev)continue;if(prev.level!=='skip'&&cur.level==='skip')pushAlert(c,'Trade bot says skip');if(prev.curve!=null&&cur.curve!=null&&prev.curve<80&&cur.curve>=80)pushAlert(c,'Bonding curve crossed 80%');if(Number.isFinite(prev.dev)&&Number.isFinite(cur.dev)&&cur.dev-prev.dev>=5)pushAlert(c,'Dev balance jumped '+(cur.dev-prev.dev).toFixed(0)+' pts');if(prev.liq>1000&&cur.liq>0&&cur.liq<=prev.liq*0.6)pushAlert(c,'Liquidity dropped to '+fmt(cur.liq))}}
function pushAlert(c,text){const id=c.mint+'|'+text;if(alerts.some(a=>a.id===id&&Date.now()-Number(a.at)<6*3600000))return;alerts.unshift({id,mint:c.mint,name:c.symbol||c.name,text,at:Date.now()});if(alerts.length>20)alerts.length=20;try{localStorage.setItem('pokobot.alerts.v1',JSON.stringify(alerts))}catch{}paintAlerts()}
async function sampleYoungMint(mint){const coin=coins.find(x=>x.mint===mint);if(!coin||coin.holdersSampled||youngBudget<=0)return;if(Number(coin.holders)>0&&coin.holdersComplete)return;coin.holdersSampled=true;youngBudget--;try{const profile=await get(HOLDER_PROFILE_API+'?token_address='+encodeURIComponent(mint)+'&mode=quick',20000);if(profile?.success!==true)return;const n=Number(profile.sample_wallet_count);if(n>0&&!(Number(coin.holders)>0&&coin.holdersComplete)){coin.holders=n;coin.holdersComplete=false;coin.holdersSample=true}const top=Number(profile.sample_top10_percent);if(Number.isFinite(top)&&!Number.isFinite(Number(coin.top10Pct)))coin.top10Pct=top;renderAll()}catch{}}
async function loadMintAuth(c){if(!c?.mint||c.mintAuthKnown||c.mintAuthPending)return;c.mintAuthPending=true;const payload=JSON.stringify({jsonrpc:'2.0',id:1,method:'getAccountInfo',params:[c.mint,{encoding:'jsonParsed'}]});for(const rpc of ['https://solana-rpc.publicnode.com','https://api.mainnet-beta.solana.com']){try{const r=await fetch(rpc,{method:'POST',headers:{'content-type':'application/json'},body:payload,signal:AbortSignal.timeout(8000)});const body=await r.json();const program=body?.result?.value?.data?.program;const info=body?.result?.value?.data?.parsed?.info;if(!info||(program!=='spl-token'&&program!=='spl-token-2022'))continue;c.mintAuthority=info.mintAuthority||null;c.freezeAuthority=info.freezeAuthority||null;const fee=(info.extensions||[]).find(x=>x.extension==='transferFeeConfig');const bps=Number(fee?.state?.newerTransferFee?.transferFeeBasisPoints);c.transferFeeBps=Number.isFinite(bps)?bps:0;c.mintAuthKnown=true;c.mintAuthError=false;refreshCoinAudit(c);if(selected?.mint===c.mint){renderCoinStats(selected);maybeRefreshBrief();const about=$('[data-detail-panel="About"]');if(about&&!about.hidden)loadTokenAbout(selected)}return}catch{}}c.mintAuthPending=false;c.mintAuthError=true;refreshCoinAudit(c);if(selected?.mint===c.mint){const about=$('[data-detail-panel="About"]');if(about&&!about.hidden)loadTokenAbout(selected)}}
async function loadStandingsBoard(){
 if(document.visibilityState==='hidden'||standingsBusy)return;
 standingsBusy=true;
 try{
  const rows=withoutMayhem(trendingPoolCache).slice(0,90);
  standingsBoard=rows;
  if(activeScreen==='standings')renderAll();
 }finally{standingsBusy=false}
}

const SOL_MINT='So11111111111111111111111111111111111111112';
function walletProvider(){return window.phantom?.solana||window.solana||window.solflare||window.backpack?.solana||null}
function paintWallet(){const btn=document.querySelector('.deposit-button');if(btn){btn.disabled=false;btn.removeAttribute('aria-disabled');btn.textContent=walletKey?walletKey.slice(0,4)+'…'+walletKey.slice(-4):'Wallet'}const avatar=document.querySelector('.avatar');if(avatar&&walletKey)avatar.textContent=walletKey.slice(0,1).toUpperCase()}
async function connectWallet(){const provider=walletProvider();const note=$('#buyQuote');if(!provider?.connect){paintWalletOpen();if(note)note.textContent='No wallet is available in this browser. Open in Phantom below, then approve the quote there. Nothing is sent until you approve it.';return}try{const res=await provider.connect();walletKey=String(res?.publicKey||provider.publicKey||'');paintWallet();void paintHoldings();if(note)note.textContent='Wallet connected. Get a quote, then confirm. The wallet still has to approve the transaction.'}catch{if(note)note.textContent='Wallet connection was cancelled. Nothing was sent.'}}
function setBuyAmount(v){buySol=Number(v)||0.1;buyQuote=null;$$('[data-buy-sol]').forEach(b=>b.classList.toggle('active',Number(b.dataset.buySol)===buySol));const confirm=$('#buyConfirm');if(confirm)confirm.textContent='Get quote';const note=$('#buyQuote');if(note)note.textContent=buySol+' SOL selected. Get a quote, then confirm in the wallet. Nothing is sent until you approve it.'}
async function broadcastSigned(bytes,requestId,lastValidBlockHeight){const encoded=btoa(String.fromCharCode(...bytes));if(requestId){const result=await jupExecute(encoded,requestId,lastValidBlockHeight);return String(result?.signature||result?.txid||result?.transactionSignature||'')}const payload=JSON.stringify({jsonrpc:'2.0',id:1,method:'sendTransaction',params:[encoded,{encoding:'base64',skipPreflight:false,maxRetries:2}]});let last='The public RPC did not accept the signed transaction';for(const rpc of ['https://solana-rpc.publicnode.com','https://api.mainnet-beta.solana.com']){try{const r=await fetch(rpc,{method:'POST',headers:{'content-type':'application/json'},body:payload,signal:AbortSignal.timeout(12000)});const body=await r.json();if(body?.result)return String(body.result);last=body?.error?.message||last}catch(error){last=error?.message||last}}throw Error(String(last).slice(0,160))}
async function jupOrder(inputMint,outputMint,amount,taker){
 const params=new URLSearchParams({inputMint,outputMint,amount:String(amount),taker,slippageBps:String(Math.min(500,Math.max(10,Number(document.querySelector('#slippageBps')?.value)||100)))});
 const targets=[...(ON_PAGES?[INTEL_API_BASE+'/api/swap/order?'+params.toString()]:['/api/swap/order?'+params.toString()]),'https://lite-api.jup.ag/swap/v1/quote?'+params.toString()];
 let quote=null,last='Quote unavailable';
 for(const url of targets){try{const r=await fetch(url,{method:'GET',headers:{accept:'application/json'}});const data=await r.json().catch(()=>null);if(r.ok&&data&&(data.transaction||data.swapTransaction))return data;if(r.ok&&data&&(data.outAmount||Array.isArray(data.routePlan)))quote=data;else last=data?.error||data?.message||('HTTP '+r.status)}catch(error){last=error?.message||'fetch failed'}}
 if(quote){try{const built=await fetch('https://lite-api.jup.ag/swap/v1/swap',{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify({quoteResponse:quote,userPublicKey:taker,wrapAndUnwrapSol:true,dynamicComputeUnitLimit:true})});const swap=await built.json().catch(()=>null);if(built.ok&&swap?.swapTransaction)return Object.assign({},quote,{transaction:swap.swapTransaction,swapTransaction:swap.swapTransaction,lastValidBlockHeight:swap.lastValidBlockHeight||null,requestId:swap.requestId||null});last=swap?.error||swap?.message||('HTTP '+built.status)}catch(error){last=error?.message||last}}
 throw Error(String(last).slice(0,180));
}
async function jupExecute(signedTransaction,requestId,lastValidBlockHeight){
 const payload={signedTransaction,requestId,lastValidBlockHeight};
 const targets=[...(ON_PAGES?[INTEL_API_BASE+'/api/swap/execute']:['/api/swap/execute'])];
 let last='Transaction execution unavailable';
 for(const url of targets){try{const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify(payload)});const data=await r.json().catch(()=>null);if(r.ok&&data)return data;last=data?.error||data?.message||('HTTP '+r.status)}catch(error){last=error?.message||'fetch failed'}}
 throw Error(String(last).slice(0,180));
}
async function confirmBuy(){if(buyBusy)return;const note=$('#buyQuote'),btn=$('#buyConfirm');if(!selected?.mint){if(note)note.textContent='Open a coin first.';return}if(!walletKey){await connectWallet();if(!walletKey)return}if(buyQuote&&Date.now()-buyQuotedAt>30000){buyQuote=null;if(note)note.textContent='Quote expired. Getting a new one. Nothing was sent.'}if(!buyQuote){buyBusy=true;if(btn)btn.textContent='Quoting…';try{let inputMint=SOL_MINT,outputMint=selected.mint,amount=String(Math.round(buySol*1e9)),sideLabel=buySol+' SOL';if(tradeSide==='sell'){const raw=await tokenRawBalance(walletKey,selected.mint);const units=raw*BigInt(Math.round(Number(sellPct)*10000))/10000n;if(units<=0n){buyQuote=null;if(note)note.textContent=raw<=0n?'This wallet holds none of this coin. Nothing was sent.':'That share rounds to zero tokens. Nothing was sent.';if(btn)btn.textContent='Get quote';buyBusy=false;return}inputMint=selected.mint;outputMint=SOL_MINT;amount=units.toString();sideLabel=Math.round(Number(sellPct)*100)+'% of the wallet balance'}const order=await jupOrder(inputMint,outputMint,amount,walletKey);const transaction=order?.transaction||order?.swapTransaction;if(!transaction)throw Error(order?.error||'No executable route was returned');buyQuote=order;buyQuotedAt=Date.now();if(note)note.textContent=describeQuote(order,sideLabel);if(btn)btn.textContent='Confirm in wallet'}catch(error){buyQuote=null;if(note)note.textContent='Quote failed. '+String(error.message||error).slice(0,160);if(btn)btn.textContent='Get quote'}finally{buyBusy=false}return}buyBusy=true;if(btn)btn.textContent='Waiting for wallet…';try{const provider=walletProvider();if(!provider?.signTransaction&&!provider?.signAndSendTransaction)throw Error('This wallet cannot sign transactions from the page');const mod=await import('https://esm.sh/@solana/web3.js@1.98.0');const transaction=buyQuote.transaction||buyQuote.swapTransaction;if(!transaction)throw Error('Jupiter returned no transaction');const raw=Uint8Array.from(atob(transaction),ch=>ch.charCodeAt(0));const tx=mod.VersionedTransaction.deserialize(raw);let sig='';if(provider.signTransaction){const signed=await provider.signTransaction(tx);const bytes=signed?.serialize? signed.serialize():Uint8Array.from(atob(typeof signed==='string'?signed:''),ch=>ch.charCodeAt(0));const signedTransaction=bytes instanceof Uint8Array?bytes:tx.serialize();sig=await broadcastSigned(signedTransaction,buyQuote.requestId,buyQuote.lastValidBlockHeight)}else{const sent=await provider.signAndSendTransaction(tx);sig=typeof sent==='string'?sent:String(sent?.signature||'')}if(note)note.innerHTML=sig?'Submitted. <a href="https://solscan.io/tx/'+encodeURIComponent(sig)+'" target="_blank" rel="noopener noreferrer">View transaction</a>':'Submitted to the wallet.';buyQuote=null;if(btn)btn.textContent='Get quote'}catch(error){const msg=String(error?.message||error);if(note)note.textContent=(/reject|cancel|denied|closed/i.test(msg)?'Wallet closed the request. Nothing was sent.':(tradeSide==='sell'?'Sell was not submitted. ':'Buy was not submitted. '))+msg.slice(0,160);if(btn)btn.textContent='Confirm in wallet'}finally{buyBusy=false}}
function amountText(raw,decimals){try{const base=10n**BigInt(decimals),v=BigInt(String(raw||'0')),whole=v/base,frac=v%base,n=Number(whole)+Number(frac)/Number(base);if(!Number.isFinite(n)||n<0)return '';if(n>=1000)return n.toLocaleString('en-US',{maximumFractionDigits:0});if(n>=1)return n.toLocaleString('en-US',{maximumFractionDigits:2});if(n>0)return n.toPrecision(3);return '0'}catch{return ''}}function describeQuote(order,sideLabel){const selling=tradeSide==='sell',dec=selling?9:6,unit=selling?'SOL':(selected?.symbol||'tokens');const got=amountText(order?.outAmount,dec),floor=amountText(order?.otherAmountThreshold,dec);const impact=order?.priceImpactPct!=null&&order.priceImpactPct!==''?' Price impact '+order.priceImpactPct+'%.':'';const usd=Number(order?.swapUsdValue),usdText=Number.isFinite(usd)&&usd>0?' Route value about $'+usd.toFixed(usd>=100?0:2)+'.':'';const receive=got?' You receive about '+got+' '+unit+(floor&&floor!==got?' (at least '+floor+' after slippage)':'')+'.':'';return 'Quote ready: '+sideLabel+'.'+receive+impact+usdText+' Tap confirm to open your wallet. Nothing is sent until you approve it.'}function caseClaims(c){const claims=[];const dev=Number(c?.devPct);if(!Number.isFinite(dev))claims.push({name:'Dev',state:'unproven',why:'Dev balance is not in this PumpData row'});else claims.push({name:'Dev',state:dev>=8?'true':'false',why:'Dev balance is '+dev.toFixed(0)+'%'});const top=Number(c?.top10Pct);if(!Number.isFinite(top))claims.push({name:'Top 10',state:'unproven',why:'Top-holder share is not in this row'});else claims.push({name:'Top 10',state:top>=45?'true':'false',why:'Top 10 wallets hold '+top.toFixed(0)+'%'});const buys=Number(c?.txns?.buys)||0,sells=Number(c?.txns?.sells)||0,net=Number(c?.netSol),flowKnown=buys||sells||Number.isFinite(net);if(!flowKnown)claims.push({name:'Flow',state:'unproven',why:'No buy or sell counts in this window'});else if((Number.isFinite(net)&&net<=-1)||(sells>buys&&sells>0))claims.push({name:'Flow',state:'true',why:'Sells lead'+(Number.isFinite(net)?' by '+Math.abs(net).toFixed(2)+' SOL. ':' . ')+buys+' buys, '+sells+' sells'});else claims.push({name:'Flow',state:'false',why:(Number.isFinite(net)?net.toFixed(2)+' SOL net. ':'')+buys+' buys, '+sells+' sells'});const curve=typeof curvePct==='function'?curvePct(c):null;if(c?.migrated===true)claims.push({name:'Curve',state:'true',why:'PumpData recorded a PumpSwap migration'});else if(curve==null)claims.push({name:'Curve',state:'unproven',why:'Bonding progress is not in this row'});else if(curve>=75)claims.push({name:'Curve',state:'true',why:'Bonding curve is '+curve.toFixed(0)+'% and not migrated yet'});else claims.push({name:'Curve',state:'false',why:'Bonding curve is '+curve.toFixed(0)+'%'});return claims}function caseTitle(name){if(name==='Dev')return 'Dev still holds a large share';if(name==='Top 10')return 'Top 10 hold most of the supply';if(name==='Flow')return 'Sellers are ahead in this window';return 'Curve is nearly finished'}function caseAnswer(c,q){const s=String(q||'').toLowerCase(),claims=caseClaims(c),one=name=>claims.find(x=>x.name===name);if(/kol|influencer|smart money|cabal/.test(s))return 'Named trader wallets are not in the PumpData row. That is unproven here.';if(/bundle|sniper|same slot|insider/.test(s)){const bits=[];const b=Number(c.bundlerPct);if(Number.isFinite(b))bits.push('Bundler share '+b.toFixed(1)+'%');const share=Number(c.bundleSupplyShare);if(Number.isFinite(share))bits.push('Bundle supply share '+share.toFixed(1)+'%');const early=Number(c.earlyConcentrationShare);if(Number.isFinite(early))bits.push('Early concentration '+early.toFixed(1)+'%');const first=Number(c.buyersFirst10s);if(Number.isFinite(first))bits.push(first+' buyers in the first 10 seconds');return bits.length?bits.join('. ')+'.':'Same-slot bundle detail is not in this row. Unproven.';}if(/dev|creator|deployer/.test(s)){const x=one('Dev');return x.why+'. The large-dev claim is '+(x.state==='true'?'true':x.state==='false'?'false':'unproven')+'.';}if(/holder|top ?10|concentrat|whale/.test(s))return one('Top 10').why+'. The concentration claim is '+(one('Top 10').state==='true'?'true':one('Top 10').state==='false'?'false':'unproven')+'.';if(/curve|migrat|bond|graduate/.test(s))return one('Curve').why+'.';if(/buy|sell|flow|volume|net sol|net /.test(s))return one('Flow').why+'.';if(/peak|ath|high|chart|dump|run/.test(s)){const w=typeof chartWatch==='function'?chartWatch():null;if(!w)return 'The chart has not printed enough candles to measure a move.';return 'On the '+(w.range||'open')+' chart the last stretch is '+w.move+(w.change?' ('+(w.change>0?'+':'')+w.change+'%)':'')+(w.off?' and '+Math.abs(w.off)+'% off the high':'')+'.';}if(/\bx\b|twitter|tweet|post|narrative/.test(s)){const read=c.tweetRead;if(read?.summary)return read.summary+' '+(read.why||'')+(read.note?'. '+read.note:'');return 'No linked post was read. A keyword search of X is not available, so the narrative is unproven.';}if(/liq|safe|rug|real|risk/.test(s)){const liq=Number(c.liquidity),cap=typeof usdCap==='function'?usdCap(c):0;const depth=liq>0&&cap>0?'Liquidity is $'+Math.round(liq).toLocaleString('en-US')+' against a $'+Math.round(cap).toLocaleString('en-US')+' market cap. ':'';return depth+claims.map(x=>caseTitle(x.name)+': '+x.why).join(' ');}return claims.map(x=>{const word=x.state==='true'?'True':x.state==='false'?'False':'Unproven';return caseTitle(x.name)+' — '+word+'. '+x.why+'.'}).join(' ')}function pushCase(who,text){const host=$('#caseThread');if(!host)return;const line=document.createElement('p');line.className='case-line '+(who==='you'?'you':'case');line.textContent=text;host.appendChild(line);while(host.children.length>8)host.removeChild(host.firstChild);host.scrollTop=host.scrollHeight}function paintCase(c){const el=$('#coinCase');if(!el)return;if(!c?.mint){el.hidden=true;return}el.hidden=false;const claims=caseClaims(c),risks=claims.filter(x=>x.name!=='Curve'&&x.state==='true'),open=claims.filter(x=>x.state==='unproven'),call=$('#caseCall'),host=$('#caseLenses');if(call)call.textContent=risks.length?'Risk on the record':open.length?'Incomplete':'Clear on these reads';if(host)host.innerHTML=claims.map(x=>{const word=x.state==='true'?'True':x.state==='false'?'False':'Unproven';const tone=x.state==='unproven'?'unproven':(x.name!=='Curve'&&x.state==='true')?'risk':'clear';return '<p class="case-lens '+tone+'"><b>'+esc(caseTitle(x.name))+'</b><span>'+word+'</span><small>'+esc(x.why)+'</small></p>'}).join('');if(caseMint!==c.mint){caseMint=c.mint;const thread=$('#caseThread');if(thread)thread.innerHTML='';pushCase('case','Case opened on '+(c.symbol||c.name||'this coin')+'. Ask about the dev, holders, flow or curve. Answers use this PumpData row only.')}}function askCase(raw){const q=String(raw||'').trim();if(!q)return;const mint=(q.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/)||[])[0];if(mint&&mint!==selected?.mint){showCoin(mint);return}if(!selected?.mint){pushCase('you',q);pushCase('case','Open a coin, or paste a mint.');return}pushCase('you',q);pushCase('case',caseAnswer(selected,q))}function paintTradeRisk(c){const el=$('#tradeRisk');if(!el)return;const lines=[];const top=Number(c?.top10Pct),dev=Number(c?.devPct),liq=Number(c?.liquidity),cap=typeof usdCap==='function'?usdCap(c):0;if(Number.isFinite(top)&&top>=45)lines.push('Top 10 wallets hold '+top.toFixed(0)+'%');if(Number.isFinite(dev)&&dev>=8)lines.push('Dev balance is '+dev.toFixed(0)+'%');if(liq>0&&cap>0&&liq/cap<0.05)lines.push('Liquidity is under 5% of market cap');el.hidden=!lines.length;el.textContent=lines.length?lines.join(' · ')+'. From PumpData, not a recommendation.':''}async function paintHoldings(){const el=$('#walletHold');if(!el)return;const owner=walletKey,mint=selected?.mint;if(!owner||!mint){el.hidden=true;el.textContent='';return}el.hidden=false;el.textContent='Reading this wallet…';try{const [lamports,raw]=await Promise.all([solRpc('getBalance',[owner,{commitment:'confirmed'}]),tokenRawBalance(owner,mint)]);if(walletKey!==owner||selected?.mint!==mint)return;const sol=Number(lamports)/1e9,solText=Number.isFinite(sol)?sol.toFixed(sol>=10?2:3)+' SOL':'SOL balance unread';const held=raw>0n?'about '+amountText(raw.toString(),6)+' '+(selected.symbol||'tokens'):'none of this coin';el.textContent='Wallet '+solText+' · '+held}catch{if(walletKey===owner&&selected?.mint===mint)el.textContent='Wallet balance could not be read.'}}function watchQuote(){if(!buyQuote||buyBusy)return;if(Date.now()-buyQuotedAt<=30000)return;const btn=$('#buyConfirm'),note=$('#buyQuote');if(btn)btn.textContent='Get a new quote';if(note)note.textContent='Quote expired. Get a new one before the wallet opens. Nothing was sent.'}function paintTradeSide(){paintWalletOpen();const buyBox=$('#buyAmounts'),sellBox=$('#sellAmounts'),label=$('#tradeSideLabel');if(buyBox)buyBox.hidden=tradeSide!=='buy';if(sellBox)sellBox.hidden=tradeSide!=='sell';$$('[data-trade-side]').forEach(b=>b.classList.toggle('active',b.dataset.tradeSide===tradeSide));if(label)label.textContent=tradeSide==='sell'?'Sell':'Buy';const confirm=$('#buyConfirm');if(confirm&&!buyQuote)confirm.textContent='Get quote';const note=$('#buyQuote');const slipPct=(Math.min(500,Math.max(10,Number($('#slippageBps')?.value)||100))/100).toFixed(1);$$('[data-slip]').forEach(b=>b.classList.toggle('active',Number(b.dataset.slip)===Number($('#slippageBps')?.value||100)));if(note&&!buyQuote)note.textContent=tradeSide==='sell'?Math.round(Number(sellPct)*100)+'% of this wallet balance at '+slipPct+'% slippage. Get a quote, then approve the sell. Nothing is sent until you approve it.':buySol+' SOL at '+slipPct+'% slippage. Get a quote, then confirm in the wallet. Nothing is sent until you approve it.';if(tradeSide==='sell'&&walletKey&&selected?.mint&&!buyQuote){const mint=selected.mint,symbol=selected.symbol||'tokens';tokenRawBalance(walletKey,mint).then(raw=>{if(tradeSide!=='sell'||buyQuote||selected?.mint!==mint)return;const held=amountText(raw.toString(),6),box=$('#buyQuote');if(box)box.textContent='Wallet holds about '+held+' '+symbol+'. Selling '+Math.round(Number(sellPct)*100)+'% at '+slipPct+'% slippage. Nothing is sent until you approve it.'}).catch(()=>{})}}function bootDesk(){paintWallet();paintAlerts();paintTradeSide();paintRecent();const search=$('#coinSearch');if(search)search.addEventListener('input',()=>{searchQuery=search.value.trim().slice(0,48);renderAll()});const liq=$('#minLiq'),capIn=$('#minCap');const apply=()=>{minLiq=Math.max(0,Number(liq?.value)||0);minCap=Math.max(0,Number(capIn?.value)||0);renderAll()};liq?.addEventListener('change',apply);capIn?.addEventListener('change',apply);loadStandingsBoard();setInterval(()=>loadStandingsBoard(),60000);setInterval(()=>scanAlerts(),5000);setInterval(watchQuote,1000);document.querySelector('#caseAsk')?.addEventListener('submit',e=>{e.preventDefault();const input=$('#caseInput');askCase(input?.value||'');if(input)input.value=''})}
bootDesk();

})();
