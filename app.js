const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const ENDPOINTS={pump:'wss://pumpportal.fun/api/data',gecko:'https://api.geckoterminal.com/api/v2',rpc:'https://api.mainnet-beta.solana.com',rug:'https://api.rugcheck.xyz/v1'};
const state={tokens:new Map(),watch:new Set(JSON.parse(localStorage.getItem('ss_v2_watch')||'[]')),profile:localStorage.getItem('ss_v2_profile')||'diamond',filter:'all',sort:localStorage.getItem('ss_v4_sort')||'newest',query:'',visible:40,ws:null,geckoBusy:false,dexBusy:new Set(),selected:null,events:0,lastUpdate:0,launchpadFilter:localStorage.getItem('pokobot_launchpad')||'all'};
const profiles={diamond:'Prioritise liquidity durability, concentration and evidence quality. This changes monitoring emphasis only.',swing:'Prioritise pool age, liquidity depth, volatility and deterioration in trading activity.',momentum:'Prioritise fresh launches, acceleration, volume changes and fast shifts in buy / sell activity.'};
const fmt=(n,d=2)=>n==null||!Number.isFinite(Number(n))?'—':Number(n).toLocaleString('en-US',{maximumFractionDigits:d});
const usd=n=>n==null?'—':Number(n)>=1e6?'$'+(n/1e6).toFixed(2)+'m':Number(n)>=1e3?'$'+(n/1e3).toFixed(1)+'k':'$'+fmt(n,4);
const short=s=>s?String(s).slice(0,5)+'…'+String(s).slice(-5):'—';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function fastAssetUrl(value,base){if(!value)return null;let raw=String(value).trim();if(!raw)return null;if(/^ipfs:\/\//i.test(raw)){raw=raw.replace(/^ipfs:\/\//i,'').replace(/^ipfs\//i,'');raw='https://dweb.link/ipfs/'+raw.replace(/^\/+/, '')}else if(/^ar:\/\//i.test(raw)){raw='https://arweave.net/'+raw.replace(/^ar:\/\//i,'').replace(/^\/+/, '')}else if(raw.startsWith('//'))raw='https:'+raw;else if(/^http:\/\//i.test(raw))raw='https://'+raw.slice(7);else if(!/^https:\/\//i.test(raw)){if(!base)return null;try{raw=new URL(raw,fastAssetUrl(base)).href}catch{return null}}try{const u=new URL(raw);if(u.protocol!=='https:'&&u.protocol!=='http:')return null;if(u.hostname==='ipfs.io'&&u.pathname.startsWith('/ipfs/'))u.hostname='dweb.link';return u.href}catch{return null}}
const IPFS_IMAGE_GATEWAYS=['https://dweb.link/ipfs/','https://ipfs.io/ipfs/','https://gateway.pinata.cloud/ipfs/','https://4everland.io/ipfs/'];
function imageValue(value){if(typeof value==='string')return value;if(value&&typeof value==='object')return value.uri||value.url||value.src||null;return null}
function imageCandidates(value,base){const raw=imageValue(value);if(!raw)return[];const src=fastAssetUrl(raw,base);if(!src)return[];const m=src.match(/^https?:\/\/[^/]+\/ipfs\/(.+)$/);if(!m)return[src];return IPFS_IMAGE_GATEWAYS.map(g=>g+m[1])}
function tokenAvatar(t,eager=false){const letter=String(t?.symbol||t?.name||'?').slice(0,1).toUpperCase(),fallback='<span class="token-avatar">'+esc(letter)+'</span>',candidates=imageCandidates(t?.image,t?.uri);if(!candidates.length)return fallback;return '<img class="token-avatar token-avatar-img" src="'+esc(candidates[0])+'" data-image-candidates="'+esc(JSON.stringify(candidates))+'" data-image-index="0" alt="" width="55" height="55" loading="'+(eager?'eager':'lazy')+'" decoding="async" fetchpriority="'+(eager?'high':'low')+'" referrerpolicy="no-referrer" data-fallback="'+esc(letter)+'">'}
document.addEventListener('error',e=>{const img=e.target;if(!(img instanceof HTMLImageElement)||!img.classList.contains('token-avatar-img'))return;let candidates=[];try{candidates=JSON.parse(img.dataset.imageCandidates||'[]')}catch{}const next=Number(img.dataset.imageIndex||0)+1;if(next<candidates.length){img.dataset.imageIndex=String(next);img.src=candidates[next];return}const fallback=document.createElement('span');fallback.className='token-avatar';fallback.textContent=img.dataset.fallback||'?';img.replaceWith(fallback)},true);

const age=t=>{if(!t)return'—';const m=Math.max(0,Math.floor((Date.now()-t)/60000));return m<1?'now':m<60?m+'m':m<1440?Math.floor(m/60)+'h':Math.floor(m/1440)+'d'};
const setSource=(id,status,kind)=>{const e=$('#'+id);e.className='source '+kind;e.innerHTML='<i></i>'+esc(status)};
function toast(msg){const e=$('#toast');e.textContent=msg;e.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>e.classList.remove('show'),2200)}
function narrative(t){const s=((t.name||'')+' '+(t.symbol||'')+' '+(t.description||'')).toLowerCase();const groups=[['AI AGENTS',['agent','ai','autonomous','llm','inference','compute']],['DEPIN',['depin','wireless','sensor','physical','mapping','gpu']],['MEME CULTURE',['meme','dog','cat','frog','pepe','wojak']],['POLITICS',['president','trump','election','political','maga']],['GAMING',['game','gaming','play-to-earn','metaverse']],['RWA / FINANCE',['rwa','tokenized','yield','treasury','finance']],['QUANTUM',['quantum','qbit','qubit','pqc']],['INFRASTRUCTURE',['protocol','oracle','bridge','layer 2','infra']]];for(const [name,words] of groups){const hits=words.filter(w=>s.includes(w));if(hits.length)return{name,hits:hits.length,grade:hits.length>1?'MODERATE':'EARLY',evidence:hits.join(', ')}}return{name:'UNCLASSIFIED',hits:0,grade:'LOW',evidence:'No clear theme keywords in observed metadata'}}
const launchTimeQueue=[];let launchTimeWorker=false;
function tokenSortTime(t){return Number(t?.launchBlockTime||t?.launchObservedAt||t?.poolCreatedAt||t?.pairCreatedAt||t?.firstSeenAt||t?.createdAt)||0}
function tokenSortCompare(a,b){const time=tokenSortTime(b)-tokenSortTime(a);if(time)return time;const slot=(Number(b?.launchSlot)||0)-(Number(a?.launchSlot)||0);if(slot)return slot;return(Number(b?.launchTransactionIndex)||0)-(Number(a?.launchTransactionIndex)||0)}
function queueLaunchTime(t){if(!t?.signature||t.launchBlockTime||t.launchTimeQueued)return;t.launchTimeQueued=true;launchTimeQueue.push(t);if(!launchTimeWorker)processLaunchTimeQueue()}
async function processLaunchTimeQueue(){if(launchTimeWorker)return;launchTimeWorker=true;while(launchTimeQueue.length){const t=launchTimeQueue.shift();let tx=null;for(let attempt=0;attempt<3&&!tx?.blockTime;attempt++){try{tx=await rpcScan('getTransaction',[t.signature,{commitment:'confirmed',maxSupportedTransactionVersion:0}])}catch{}if(!tx?.blockTime&&attempt<2)await new Promise(resolve=>setTimeout(resolve,700))}if(Number(tx?.blockTime)>0){t.launchBlockTime=Number(tx.blockTime)*1000;t.launchSlot=Number(tx.slot)||0;t.launchTransactionIndex=Number(tx.transactionIndex)||0;t.launchTimeSource='Solana confirmed transaction';render()}await new Promise(resolve=>setTimeout(resolve,250))}launchTimeWorker=false}
function mergeTokenBase(raw){if(!raw.mint)return null;const old=state.tokens.get(raw.mint)||{},firstSeenAt=old.firstSeenAt||raw.firstSeenAt||Date.now(),launchObservedAt=old.launchObservedAt||raw.launchObservedAt||null,poolCreatedAt=raw.poolCreatedAt||old.poolCreatedAt||null;const t={...old,...raw,mint:raw.mint,firstSeenAt,launchObservedAt,poolCreatedAt,createdAt:launchObservedAt||poolCreatedAt||old.createdAt||raw.createdAt||firstSeenAt,sources:new Set([...(old.sources||[]),...(raw.sources||[])])};t.theme=narrative(t);state.tokens.set(t.mint,t);return t}
async function loadMetadata(t){if(!t.uri||t.metadataLoaded||t.metadataBusy||Date.now()<(t.metadataRetryAt||0))return;t.metadataBusy=true;try{const urls=imageCandidates(t.uri);let j=null,lastError=null;for(const url of urls.length?urls:[fastAssetUrl(t.uri)]){if(!url)continue;try{const r=await fetch(url,{signal:AbortSignal.timeout(6500)});if(!r.ok)throw Error('HTTP '+r.status);j=await r.json();break}catch(e){lastError=e}}if(!j)throw lastError||Error('Metadata unavailable from all gateways');t.name=t.name||j.name;t.symbol=t.symbol||j.symbol;t.description=j.description||j.descriptionText||t.description||'';const file=j.properties?.files?.find(x=>String(x.type||'').startsWith('image/'))?.uri;t.image=t.image||imageValue(j.image)||imageValue(j.imageUrl)||imageValue(j.logo)||imageValue(file)||imageValue(j.animation_url)||null;t.metadataLoaded=true;t.metadataRetryAt=0;t.theme=narrative(t);const observed=state.narrativeEvents?.find(x=>x.mint===t.mint);if(observed)observed.name=t.theme.name;render()}catch(e){t.metadataLoaded=false;t.metadataRetryAt=Date.now()+30000;t.metadataError=String(e.message||e)}finally{t.metadataBusy=false}}
function onPumpEventBase(d){if(!d||!d.mint)return;const receivedAt=Date.now(),t=mergeToken({mint:d.mint,name:d.name||'Unknown token',symbol:d.symbol||'—',uri:d.uri||null,creator:d.traderPublicKey||null,initialBuy:d.initialBuy??null,marketCapSol:d.marketCapSol??null,launchObservedAt:receivedAt,firstSeenAt:receivedAt,createdAt:receivedAt,source:'Pump.fun',launchpad:'Pump.fun',launchpadKey:'pumpfun',sources:['PumpPortal'],signature:d.signature||null});state.events++;queueLaunchTime(t);loadMetadata(t);if(!t.dexChecked)enrichDex(t);render();$('#globalStatus').textContent='EVENTS RECEIVED';$('#globalDot').classList.add('on');setSource('pumpStatus','PumpPortal · event received','good')}
function connectPumpBase(){try{const ws=new WebSocket(ENDPOINTS.pump);state.ws=ws;ws.onopen=()=>{ws.send(JSON.stringify({method:'subscribeNewToken'}));ws.send(JSON.stringify({method:'subscribeMigration'}));setSource('pumpStatus','PumpPortal · connected / waiting','wait')};ws.onmessage=e=>{try{onPumpEvent(JSON.parse(e.data))}catch{}};ws.onerror=()=>setSource('pumpStatus','PumpPortal · unavailable','bad');ws.onclose=()=>{setSource('pumpStatus','PumpPortal · reconnecting','wait');setTimeout(connectPump,5000)}}catch(e){setSource('pumpStatus','PumpPortal · unavailable','bad')}}
async function pollPoolsBase(){if(state.geckoBusy)return;state.geckoBusy=true;let discovered=0;try{const url=ENDPOINTS.gecko+'/networks/solana/new_pools?include=base_token,quote_token,dex&page=1';const r=await fetch(url,{headers:{accept:'application/json;version=20230203'},signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('GeckoTerminal '+r.status);const j=await r.json(),included=new Map((j.included||[]).map(x=>[x.id,x]));for(const p of j.data||[]){const a=p.attributes||{},rel=p.relationships||{},baseRef=rel.base_token?.data,baseId=baseRef?.id||'',baseAttrs=included.get(baseId)?.attributes||{},dexRef=rel.dex?.data,dexId=String(dexRef?.id||'').replace(/^solana_/,'').toLowerCase(),dexAttrs=included.get(dexRef?.id)?.attributes||{},dexName=String(dexAttrs.name||dexId||''),dexKey=(dexId+' '+dexName).toLowerCase().replace(/[^a-z0-9]/g,''),launchpadMap=[['pumpfun','pumpfun','Pump.fun'],['pumpswap','pumpfun','Pump.fun'],['raydiumlaunchlab','raydium_launchlab','Raydium LaunchLab'],['meteoradbc','meteora_dbc','Meteora DBC'],['letsbonk','letsbonk','LetsBonk'],['moonshot','moonshot','Moonshot'],['moonit','moonit','Moonit'],['boop','boop','Boop.fun'],['wavebreak','orca_wavebreak','Orca Wavebreak'],['heaven','heaven','Heaven'],['virtuals','virtuals','Virtuals'],['bags','bags','Bags'],['believe','believe','Believe'],['juppad','juppad','Juppad'],['jupiterstudio','jupiter_studio','Jupiter Studio'],['tokenmill','token_mill','Token Mill']],lp=launchpadMap.find(([needle])=>dexKey.includes(needle)),mint=baseAttrs.address||baseId.replace(/^solana_/,'')||a.base_token_address;if(!mint)continue;const pairName=String(a.name||''),fallbackName=pairName.split(' / ')[0]||mint,created=Date.parse(a.pool_created_at||'');const t=mergeToken({mint,name:baseAttrs.name||fallbackName,symbol:baseAttrs.symbol||fallbackName,pool:p.id?.split('_').pop()||a.address||null,poolName:pairName||null,dex:dexName,...(lp?{launchpad:lp[2],launchpadKey:lp[1]}:{}),liquidity:Number(a.reserve_in_usd)||null,fdv:Number(a.fdv_usd)||null,volume24:Number(a.volume_usd?.h24)||null,price:Number(a.base_token_price_usd)||null,...(Number.isFinite(created)&&created>0?{poolCreatedAt:created}:{}),source:'GeckoTerminal',sources:['GeckoTerminal']});if(t){discovered++;if(!t.dexChecked&&Date.now()>=(t.dexRetryAt||0))enrichDex(t)}}setSource('geckoStatus',discovered?'GeckoTerminal · '+discovered+' pool tokens indexed':'GeckoTerminal · connected / no new pools returned',discovered?'good':'wait');$('#metricPools').textContent=[...state.tokens.values()].filter(t=>t.pool).length;state.lastUpdate=Date.now();render()}catch(e){setSource('geckoStatus','GeckoTerminal · unavailable: '+String(e.message||e).slice(0,72),'bad')}finally{state.geckoBusy=false;const retry=[...state.tokens.values()].filter(t=>!t.dexChecked&&Date.now()>=(t.dexRetryAt||0)).slice(0,6);retry.forEach(t=>enrichDex(t));if(discovered===0)pollGeckoNewPoolsFallback()}}
/* GeckoTerminal batch adapter is the sole market enrichment path. */
function riskFlagsBase(t){const flags=[];if(t.liquidity!=null&&t.liquidity<10000)flags.push(['HIGH','Thin indexed liquidity',usd(t.liquidity)+' in the selected indexed pool. Exit depth may be limited.']);if(t.volume1h!=null&&t.liquidity>0&&t.volume1h/t.liquidity>5)flags.push(['REVIEW','Extreme turnover vs liquidity',fmt(t.volume1h/t.liquidity,1)+'× 1h volume / liquidity. Could reflect bots or churn.']);if(t.buys1h!=null&&t.sells1h!=null&&t.sells1h>t.buys1h*2&&t.sells1h>=10)flags.push(['REVIEW','Sell transactions dominate',t.sells1h+' sells vs '+t.buys1h+' buys in the provider-reported 1h window.']);if(t.pairCreatedAt&&Date.now()-t.pairCreatedAt<15*60*1000&&t.liquidity!=null&&t.liquidity<25000)flags.push(['HIGH','Very new, shallow pool','Pool is under 15 minutes old with less than $25k indexed liquidity.']);return flags}
function feedUnknownCount(t){return [t.liquidity,t.volume1h??t.volume24,t.priceChange1h,t.fdv].filter(v=>v==null||!Number.isFinite(Number(v))).length}
function feedRiskCount(t){return riskFlags(t).reduce((n,f)=>n+(f[0]==='HIGH'?3:f[0]==='REVIEW'?2:1),0)}
function feedRadarScore(t){const liq=Math.log10(1+Math.max(0,Number(t.liquidity)||0)),vol=Math.log10(1+Math.max(0,Number(t.volume1h??t.volume24)||0)),change=Number.isFinite(Number(t.priceChange1h))?Number(t.priceChange1h):-35,buy=Number(t.buys1h)||0,sell=Number(t.sells1h)||0,unknown=feedUnknownCount(t),risk=feedRiskCount(t);if(state.profile==='diamond')return liq*9+Math.log10(1+Math.max(0,Number(t.volume24)||0))*2-risk*12-unknown*9;if(state.profile==='swing')return liq*7+vol*5+Math.min(12,Math.log10(1+Math.max(0,Number(t.pairCreatedAt?Date.now()-t.pairCreatedAt:0))/3600000)*5)-risk*10-unknown*7;return vol*7+change*.65+Math.min(12,Math.log10(1+buy)*4)-Math.min(12,Math.log10(1+sell)*4)-risk*8-unknown*7}
function compareFeed(a,b){const mode=state.sort||'newest';if(mode==='liquidity')return(Number(b.liquidity)||-1)-(Number(a.liquidity)||-1)||tokenSortCompare(a,b);if(mode==='volume')return(Number(b.volume1h??b.volume24)||-1)-(Number(a.volume1h??a.volume24)||-1)||tokenSortCompare(a,b);if(mode==='momentum'){const score=t=>(Number.isFinite(Number(t.priceChange1h))?Number(t.priceChange1h):-100)+Math.log10(1+Math.max(0,Number(t.volume1h)||0))*8+Math.log10(1+Math.max(0,Number(t.buys1h)||0))*3-Math.log10(1+Math.max(0,Number(t.sells1h)||0))*3;return score(b)-score(a)||tokenSortCompare(a,b)}if(mode==='risk')return feedRiskCount(a)-feedRiskCount(b)||feedUnknownCount(a)-feedUnknownCount(b)||tokenSortCompare(a,b);if(mode==='radar')return feedRadarScore(b)-feedRadarScore(a)||tokenSortCompare(a,b);return tokenSortCompare(a,b)}
function renderBase(){const all=[...state.tokens.values()].sort(compareFeed);const themes={};for(const t of all){const n=t.theme||narrative(t);if(n.name!=='UNCLASSIFIED')themes[n.name]=(themes[n.name]||0)+1}const ranked=Object.entries(themes).sort((a,b)=>b[1]-a[1]);const filtered=all.filter(t=>{const q=state.query.toLowerCase();if(q&&!([t.name,t.symbol,t.mint].join(' ').toLowerCase().includes(q)))return false;if(state.launchpadFilter!=='all'&&t.launchpadKey!==state.launchpadFilter)return false;if(state.filter==='fresh'&&Date.now()-tokenSortTime(t)>15*60*1000)return false;if(state.filter==='liquid'&&!(t.liquidity>=10000))return false;if(state.filter==='watch'&&!state.watch.has(t.mint))return false;return true});const visible=filtered;const migration=visible.filter(t=>!t.migrated&&Number(t.migrationProgress??t.bondingCurveProgress)>=75);const migrated=visible.filter(t=>t.migrated===true);const fresh=visible.filter(t=>!t.migrated&&!migration.includes(t));const fill=(id,items,empty)=>{const el=$('#'+id);if(el)el.innerHTML=items.length?items.map(cardHTML).join(''):'<div class="board-empty">'+empty+'</div>'};fill('newTokenCards',fresh.slice(0,state.visible),'No new tokens match this filter.');fill('migrationTokenCards',migration.slice(0,state.visible),'No verified migration-progress signals are available yet.');fill('migratedTokenCards',migrated.slice(0,state.visible),'No confirmed migrations observed in this session.');$('#newCount').textContent=fresh.length;$('#migrationCount').textContent=migration.length;$('#migratedCount').textContent=migrated.length;$('#feedCount').textContent=filtered.length+' tokens · '+state.tokens.size+' observed';$('#lastUpdated').textContent=state.lastUpdate?'Updated '+age(state.lastUpdate)+' ago':'Waiting for feed';$('#metricDiscovered').textContent=state.tokens.size;$('#metricPools').textContent=all.filter(t=>t.pool).length;$('#metricRisk').textContent=all.filter(t=>riskFlags(t).length).length;$('#metricNarrative').textContent=ranked[0]?.[0]||'—';$('#metricNarrativeSub').textContent=ranked[0]?ranked[0][1]+' observed tokens':'Based on observed launches';$('#pulseFresh').textContent=all.filter(t=>Date.now()-tokenSortTime(t)<300000).length;$('#pulsePools').textContent=all.filter(t=>t.pool).length;$('#pulseThemes').textContent=ranked.length;const score=Math.min(99,Math.round(all.filter(t=>Date.now()-tokenSortTime(t)<300000).length*8+all.filter(t=>t.liquidity>25000).length*3));$('#pulseScore').textContent=all.length?score:'—';$('#pulseBar').style.width=score+'%';$('#pulseLabel').textContent=score>65?'Active session':score>25?'Building activity':'Quiet session';$('#pulseCaption').textContent=all.length?'Observed feed activity, not a market-wide index':'Waiting for observed launches';$('#narrativeList').innerHTML=ranked.length?ranked.slice(0,5).map(([n,c])=>'<div class="narrative-item"><div><b>'+esc(n)+'</b><small>Keyword matches · heuristic</small><div class="narrative-meter"><i style="width:'+Math.min(100,c/Math.max(1,ranked[0][1])*100)+'%"></i></div></div><span class="narrative-count">'+c+'</span></div>').join(''):'<div class="quiet">No recurring theme has emerged yet.</div>';$('#watchCount').textContent=state.watch.size;$('#loadMoreBtn').hidden=fresh.length<=state.visible&&migration.length<=state.visible&&migrated.length<=state.visible;$$('[data-profile]').forEach(b=>b.classList.toggle('selected',b.dataset.profile===state.profile))}
function cardHTML(t){const flags=riskFlags(t),theme=t.theme||narrative(t),saved=state.watch.has(t.mint);const avatar=tokenAvatar(t);;return '<article class="token-card" role="button" tabindex="0" data-mint="'+esc(t.mint)+'"><div class="token-main">'+avatar+'<div class="token-title"><b>'+esc(t.name||'Unknown token')+'</b><small>$'+esc(t.symbol||'—')+' · '+esc(age(tokenSortTime(t)))+' · '+esc(t.source||'Observed')+'</small></div></div><div class="token-stat"><span>Liquidity</span><b class="'+(t.liquidity<10000?'bad':'good')+'">'+usd(t.liquidity)+'</b></div><div class="token-stat"><span>Market cap / FDV</span><b>'+usd(t.fdv)+'</b></div><div class="token-stat"><span>Volume 24h</span><b>'+usd(t.volume24)+'</b></div><div class="token-trail"><span class="tag '+(flags.some(f=>f[0]==='HIGH')?'bad':flags.length?'warn':theme.grade==='MODERATE'?'lime':'')+'">'+(flags.length?flags.length+' FLAG'+(flags.length>1?'S':''):esc(theme.name))+'</span><span class="scan-pill" data-scan-mint="'+esc(t.mint)+'" data-scan-state="wait">QUEUED</span><button class="star-btn '+(saved?'saved':'')+'" data-watch="'+esc(t.mint)+'" aria-label="'+(saved?'Remove from':'Add to')+' watchlist">'+(saved?'★':'☆')+'</button></div></article>'}
function closeDrawerBase(){document.body.classList.remove('drawer-open');$('#tokenDrawer').setAttribute('aria-hidden','true');state.selected=null;state.liveChartResize?.disconnect();try{state.liveChartApi?.remove()}catch{}state.liveChartApi=null;state.liveChartSeries=null;state.liveChartMint=null;state.liveChartHost=null;state.liveChartCandle=null}
async function rpc(method,params){const r=await fetch(ENDPOINTS.rpc,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(9000)});if(!r.ok)throw Error('Solana RPC HTTP '+r.status);const j=await r.json();if(j.error)throw Error(j.error.message||method+' unavailable');return j.result}
async function runOnchainBase(t){const btn=$('#runDeepCheck'),out=$('#riskResults');btn.disabled=true;btn.textContent='CHECKING…';out.innerHTML='<div class="quiet">Querying Solana RPC. Some public endpoints disable holder scans.</div>';const rows=[];try{const info=await rpc('getAccountInfo',[t.mint,{encoding:'base64',commitment:'confirmed'}]);const acc=info.value;if(!acc){rows.push(['HIGH','Mint account not found','RPC returned no mint account for this address.'])}else{const raw=Uint8Array.from(atob(acc.data[0]),c=>c.charCodeAt(0));if(raw.length>=82){const u32=i=>raw[i]|raw[i+1]<<8|raw[i+2]<<16|raw[i+3]<<24;const mintActive=u32(0)!==0,freezeActive=u32(46)!==0;rows.push([mintActive?'HIGH':'PASS',mintActive?'Mint authority is active':'Mint authority appears disabled',mintActive?'Authority can potentially mint additional supply.':'Decoded mint account indicates no active mint authority.']);rows.push([freezeActive?'HIGH':'PASS',freezeActive?'Freeze authority is active':'Freeze authority appears disabled',freezeActive?'Authority can potentially freeze token accounts.':'Decoded mint account indicates no active freeze authority.'])}else rows.push(['UNKNOWN','Unexpected mint account size','Could not decode authority fields reliably.'])}}catch(e){rows.push(['UNKNOWN','Mint authority check unavailable',e.message])}
try{const [supply,largest]=await Promise.all([rpc('getTokenSupply',[t.mint,{commitment:'confirmed'}]),rpc('getTokenLargestAccounts',[t.mint,{commitment:'confirmed'}])]);const total=Number(supply.value?.uiAmountString||supply.value?.uiAmount);const accounts=largest.value||[];if(!accounts.length)rows.push(['UNKNOWN','No largest accounts returned','RPC returned no token accounts. This is not proof of decentralised ownership.']);else{const pcts=accounts.map(a=>Number(a.uiAmountString||a.uiAmount)/total*100).filter(Number.isFinite);const top=Math.max(...pcts);rows.push([top>=20?'HIGH':top>=4?'REVIEW':'PASS','Largest returned account',fmt(top,2)+'% of supply in the largest returned token account. Up to 20 accounts only; not a beneficial-owner census.']);if(pcts.some(p=>p>=4))rows.push(['REVIEW','4% concentration threshold crossed','At least one of the returned largest token accounts holds 4% or more. Account owner identity is not verified.'])}}catch(e){rows.push(['UNKNOWN','Holder concentration unavailable',e.message+' Public mainnet RPC may disable getTokenLargestAccounts.'])}
out.innerHTML=rows.map(r=>riskHTML(r)).join('');btn.disabled=false;btn.textContent='REFRESH ON-CHAIN CHECK'}
function toggleWatch(mint){if(state.watch.has(mint))state.watch.delete(mint);else state.watch.add(mint);localStorage.setItem('ss_v2_watch',JSON.stringify([...state.watch]));render();if(state.selected===mint){$('#detailWatch').textContent=state.watch.has(mint)?'★ SAVED':'☆ WATCH TOKEN';$('#detailWatch').classList.toggle('saved',state.watch.has(mint))}}
function exportCSV(){const rows=[['name','symbol','mint','liquidity_usd','fdv_usd','volume_24h_usd','pool','source','narrative','observed_at'],...[...state.tokens.values()].map(t=>[t.name,t.symbol,t.mint,t.liquidity,t.fdv,t.volume24,t.pool,t.source,t.theme?.name,new Date(t.createdAt).toISOString()])];const csv=rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='pokobot-market-radar.csv';a.click();URL.revokeObjectURL(a.href)}
async function refreshBase(){await pollPools();for(const t of [...state.tokens.values()].slice(0,10))if(!t.dexChecked)enrichDex(t);toast('Public feeds refreshed')}
$('#searchInput').addEventListener('input',e=>{state.query=e.target.value;render()});$$('[data-filter]').forEach(b=>b.addEventListener('click',()=>{state.filter=b.dataset.filter;$$('[data-filter]').forEach(x=>x.classList.toggle('active',x===b));state.visible=40;render()}));$$('[data-profile]').forEach(b=>b.addEventListener('click',()=>{state.profile=b.dataset.profile;localStorage.setItem('ss_v2_profile',state.profile);$('#profileDescription').textContent=profiles[state.profile];render()}));$('#profileDescription').textContent=profiles[state.profile]||profiles.diamond;$('#feedSort').value=state.sort;$('#feedSort').addEventListener('change',e=>{state.sort=e.target.value;localStorage.setItem('ss_v4_sort',state.sort);render()});$('#launchpadFilter').value=state.launchpadFilter;$('#launchpadFilter').addEventListener('change',e=>{state.launchpadFilter=e.target.value;localStorage.setItem('pokobot_launchpad',state.launchpadFilter);render()});$('#tokenList').addEventListener('click',e=>{const star=e.target.closest('[data-watch]');if(star){e.stopPropagation();toggleWatch(star.dataset.watch);return}const card=e.target.closest('[data-mint]');if(card)openDrawer(card.dataset.mint)});$('#tokenList').addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-mint]')){e.preventDefault();openDrawer(e.target.dataset.mint)}});$('#closeDrawer').onclick=closeDrawer;$('#drawerBackdrop').onclick=closeDrawer;document.addEventListener('keydown',e=>{if(e.key==='Escape')closeDrawer()});$('#refreshBtn').onclick=refresh;$('#mobileRefresh').onclick=refresh;$('#exportBtn').onclick=exportCSV;$('#loadMoreBtn').onclick=()=>{state.visible+=40;render()};$('#watch-panel');$('#watchCount').textContent=state.watch.size;

/* POKOBOT intelligence layer */
state.trades=[];state.tradeByMint=new Map();state.walletStats=JSON.parse(localStorage.getItem('ss_v3_wallet_stats')||'{}');state.wallets=JSON.parse(localStorage.getItem('ss_v3_wallets')||'[]');state.walletLabels=JSON.parse(localStorage.getItem('ss_v3_wallet_labels')||'{}');state.narrativeEvents=[];state.workerUrl=localStorage.getItem('ss_v3_worker')||'';state.pumpKey=sessionStorage.getItem('ss_v3_pump_key')||'';state.metered=sessionStorage.getItem('ss_v3_metered')==='yes';state.reconnectTimer=null;state.meteredEvents=Math.max(0,Number(sessionStorage.getItem('ss_v3_metered_events')||0));
const V3_GROUPS=[['AI AGENTS',['ai agent','agent','autonomous','llm','inference','gpu compute']],['DEPIN',['depin','wireless','sensor','physical network','mapping','iot']],['MEME CULTURE',['meme','dog','cat','frog','pepe','wojak','shiba','inu']],['POLITICS',['president','trump','election','political','maga']],['GAMING',['game','gaming','play to earn','metaverse']],['RWA / FINANCE',['rwa','tokenized','treasury','yield','finance']],['QUANTUM / PQC',['quantum','qbit','qubit','pqc','post quantum']],['INFRASTRUCTURE',['protocol','oracle','bridge','layer 2','infrastructure','validator']]];
function narrative(t){const s=((t.name||'')+' '+(t.symbol||'')+' '+(t.description||'')).toLowerCase(),m=V3_GROUPS.map(([name,words])=>({name,words:words.filter(w=>s.includes(w))})).filter(x=>x.words.length).sort((a,b)=>b.words.length-a.words.length),p=m[0];return{name:p?.name||'UNCLASSIFIED',labels:m.map(x=>x.name),hits:m.reduce((n,x)=>n+x.words.length,0),grade:!p?'NO MATCH':p.words.length>=3?'STRONG THEME MATCH':p.words.length>=2?'MULTI-SIGNAL':'EARLY HINT',evidence:m.slice(0,3).map(x=>x.name+': '+x.words.join(', ')).join(' · ')||'No clear keyword evidence in observed metadata'}}
function mergeToken(raw){const existed=state.tokens.has(raw?.mint),t=mergeTokenBase(raw);if(t&&!existed&&!raw?.isMigrated){state.narrativeEvents.push({mint:t.mint,name:t.theme?.name||narrative(t).name,time:Date.now()});state.narrativeEvents=state.narrativeEvents.filter(x=>Date.now()-x.time<3600000)}return t}
function renderNarrativePulse(){const box=$('#narrativePulse');if(!box)return;const n=Date.now(),a=new Map(),b=new Map();state.narrativeEvents.forEach(x=>{const d=n-x.time;if(d<300000)a.set(x.name,(a.get(x.name)||0)+1);else if(d<600000)b.set(x.name,(b.get(x.name)||0)+1)});const names=[...new Set([...a.keys(),...b.keys()])].filter(x=>x!=='UNCLASSIFIED').sort((x,y)=>(a.get(y)||0)-(a.get(x)||0));box.innerHTML=names.length?names.slice(0,6).map(x=>{const c=a.get(x)||0,p=b.get(x)||0,d=c-p;return'<div class="momentum-line"><span><b>'+esc(x)+'</b><small style="display:block;color:var(--dim)">'+c+' launches / 5m · '+p+' previous 5m</small></span><b>'+(d>0?'+':'')+d+' · '+(d>0?'ACCELERATING':d<0?'COOLING':'STEADY')+'</b></div>'}).join(''):'<div class="quiet">Not enough launches to establish a trend. Session acceleration is not social attention or a market-wide index.</div>'}
function riskFlags(t){const f=riskFlagsBase(t)||[];if(t.liquidity==null)f.push(['UNKNOWN','Pool liquidity not indexed','No usable liquidity value returned; not a zero-liquidity measurement.']);if(t.volume1h!=null&&t.liquidity>0&&t.volume1h/t.liquidity>3)f.push(['REVIEW','High turnover vs liquidity',fmt(t.volume1h/t.liquidity,1)+'× reported 1h volume / liquidity; bots or churn may contribute.']);if(t.priceChange1h!=null&&t.priceChange1h<=-25)f.push(['HIGH','Sharp 1h price decline',fmt(t.priceChange1h,1)+'% provider-reported change.']);if(t.liquiditySnapshots?.length>=2){const x=t.liquiditySnapshots[0],y=t.liquiditySnapshots.at(-1);if(x.value>0&&y.time-x.time>=60000&&(x.value-y.value)/x.value>=.25)f.push(['HIGH','Indexed liquidity has fallen',fmt((x.value-y.value)/x.value*100,1)+'% decline across this session.'])}return f}
function workerBase(){try{const u=new URL(state.workerUrl||'');return u.protocol==='https:'?u.origin:''}catch{return''}}
function walletLabel(w){return state.walletLabels[w]||''}function walletName(w){return walletLabel(w)||short(w)}
function saveWallets(){localStorage.setItem('ss_v3_wallets',JSON.stringify(state.wallets));localStorage.setItem('ss_v3_wallet_labels',JSON.stringify(state.walletLabels))}
function renderClusters(){const box=$('#clusterSummary');if(!box)return;const groups=new Map();state.trades.filter(x=>x.type==='buy'&&Date.now()-x.time<300000).forEach(x=>{if(!groups.has(x.mint))groups.set(x.mint,new Set());groups.get(x.mint).add(x.wallet)});const list=[...groups.entries()].filter(x=>x[1].size>=2).sort((a,b)=>b[1].size-a[1].size);box.innerHTML=list.length?'<b>REPEATED CO-BUY SIGNALS · 5M</b>'+list.slice(0,5).map(([mint,ws])=>'<div class="tool-results"><span class="cluster-chip">'+ws.size+' wallets</span><b>'+esc(state.tokens.get(mint)?.name||short(mint))+'</b><small style="display:block;color:var(--dim)">'+[...ws].map(walletName).map(esc).join(', ')+'</small></div>').join(''):'<div class="quiet">No multi-wallet co-buy pattern observed in the last five minutes.</div>'}
function renderWalletRows(){const box=$('#walletRows');if(!box)return;box.innerHTML=state.wallets.length?state.wallets.map(w=>{const s=state.walletStats[w]||{buys:0,sells:0,tokens:{},themes:{}};return'<div class="tool-wallet-row"><span><b>'+esc(walletName(w))+'</b><small>'+esc(short(w))+' · '+(walletLabel(w)?'manual label':'unlabelled address')+' · '+s.buys+' buys / '+s.sells+' sells · '+Object.keys(s.tokens||{}).length+' observed tokens · '+Object.keys(s.themes||{}).length+' narrative groups</small></span><span><button class="mini-action" data-rename-wallet="'+esc(w)+'">LABEL</button> <button class="mini-action" data-remove-wallet="'+esc(w)+'">REMOVE</button></span></div>'}).join(''):'<div class="quiet">No tracked wallets yet.</div>';renderClusters()}
let v3StatsTimer=null;function saveWalletStats(){if(v3StatsTimer)return;v3StatsTimer=setTimeout(()=>{v3StatsTimer=null;localStorage.setItem('ss_v3_wallet_stats',JSON.stringify(state.walletStats))},400)}
function recordTrade(d,type){const mint=d.mint||d.tokenAddress,w=d.traderPublicKey||d.user||d.owner;if(!mint)return;if(state.selected===mint)pushLiveChartTick(d);if(!w)return;const ta=Number(d.tokenAmount),sa=Number(d.solAmount),x={mint,wallet:w,type,time:Date.now(),tokenAmount:Number.isFinite(ta)?ta:null,solAmount:Number.isFinite(sa)?sa:null};state.trades.push(x);state.trades=state.trades.filter(v=>Date.now()-v.time<600000).slice(-5000);const s=state.walletStats[w]||{buys:0,sells:0,tokens:{},themes:{},firstSeen:Date.now()};s[type==='buy'?'buys':'sells']++;s.tokens[mint]=(s.tokens[mint]||0)+1;const theme=state.tokens.get(mint)?.theme?.name;if(theme)s.themes[theme]=(s.themes[theme]||0)+1;s.lastSeen=Date.now();state.walletStats[w]=s;saveWalletStats();if(type==='buy'){const arr=state.tradeByMint.get(mint)||[];arr.push(x);state.tradeByMint.set(mint,arr.filter(v=>Date.now()-v.time<300000))}if(!state.tokens.has(mint))mergeToken({mint,name:'Observed trade',symbol:'—',source:'PumpPortal trade stream',sources:['PumpPortal account/token stream']});if(state.selected===mint){renderBuyerIntel(mint);renderTradeFlow(mint)}renderWalletRows()}
function renderMeteredUsage(){const box=$('#meteredUsage');if(!box)return;const events=Math.max(0,Number(state.meteredEvents)||0),estimate=events*0.01/10000,connected=state.ws?.readyState===1,tokenCount=state.selected?1:0,accountCount=state.wallets.length;box.innerHTML='<div class="buyer-row"><span><b>Trade events received</b><small>Current browser session</small></span><b>'+fmt(events,0)+'</b></div><div class="buyer-row"><span><b>Estimated stream cost</b><small>0.01 SOL / 10,000 received events · provider billing is authoritative</small></span><b>'+estimate.toFixed(6)+' SOL</b></div><div class="quiet">'+(!state.metered?'Metered stream disabled':!connected?'Connecting to PumpPortal…':tokenCount+ ' token stream'+(tokenCount===1?'':'s')+' · '+accountCount+' wallet stream'+(accountCount===1?'':'s')+' configured')+'</div>'}
function subscribeSelectedToken(mint){if(state.ws?.readyState===1&&state.metered&&state.pumpKey){state.ws.send(JSON.stringify({method:'subscribeTokenTrade',keys:[mint]}));renderMeteredUsage()}}
function connectPump(){if(state.reconnectTimer)clearTimeout(state.reconnectTimer);const old=state.ws;if(old){try{old.close()}catch{}}const url=ENDPOINTS.pump+(state.metered&&state.pumpKey?'?api-key='+encodeURIComponent(state.pumpKey):'');try{const ws=new WebSocket(url);state.ws=ws;ws.onopen=()=>{if(state.ws!==ws)return;ws.send(JSON.stringify({method:'subscribeNewToken'}));ws.send(JSON.stringify({method:'subscribeMigration'}));if(state.metered&&state.pumpKey){state.wallets.forEach(w=>ws.send(JSON.stringify({method:'subscribeAccountTrade',keys:[w]})));if(state.selected)ws.send(JSON.stringify({method:'subscribeTokenTrade',keys:[state.selected]}))}setSource('pumpStatus',state.metered?'PumpPortal · metered trades enabled':'PumpPortal · free launch feed connected','good');renderMeteredUsage()};ws.onmessage=e=>{try{const d=JSON.parse(e.data),type=String(d.txType||d.type||'').toLowerCase();if(d.error||d.message){setSource('pumpStatus','PumpPortal · provider notice','wait');return}if(type==='buy'||type==='sell'){if(state.metered){state.meteredEvents=(state.meteredEvents||0)+1;sessionStorage.setItem('ss_v3_metered_events',String(state.meteredEvents));renderMeteredUsage()}recordTrade(d,type);}else if(d.mint){const migrated=type==='migration'||type==='migrated'||d.isMigrated===true;if(migrated)d.isMigrated=true;onPumpEventBase(d);if(migrated){const token=state.tokens.get(d.mint);if(token){token.migrated=true;token.migrationTime=Date.now();if(state.selected===d.mint)renderTradePanel(token);render()}}}}catch{}};ws.onerror=()=>setSource('pumpStatus','PumpPortal · connection issue','bad');ws.onclose=()=>{if(state.ws!==ws)return;setSource('pumpStatus','PumpPortal · reconnecting','wait');state.reconnectTimer=setTimeout(()=>{if(state.ws===ws)connectPump()},6000)}}catch{setSource('pumpStatus','PumpPortal · unavailable','bad')}}
function renderBuyerIntel(mint){const box=$('#buyerRows');if(!box)return;const t=state.tokens.get(mint),supply=Number(t?.supply?.uiAmountString||t?.supply?.uiAmount)||0,by=new Map();state.trades.filter(x=>x.mint===mint&&x.type==='buy'&&Date.now()-x.time<600000).forEach(x=>{let r=by.get(x.wallet);if(!r){r={w:x.wallet,n:0,t:0,sol:0,has:false};by.set(x.wallet,r)}r.n++;if(x.tokenAmount!=null){r.t+=x.tokenAmount;r.has=true}if(x.solAmount!=null)r.sol+=x.solAmount});const rows=[...by.values()].sort((a,b)=>b.t-a.t||b.n-a.n);box.innerHTML=(rows.length?rows.slice(0,20).map(x=>'<div class="buyer-row"><span><b>'+esc(walletName(x.w))+'</b><small>'+esc(short(x.w))+' · '+x.n+' buys · '+(x.has?fmt(x.t,4)+' tokens':'amount unavailable')+' · '+fmt(x.sol,4)+' SOL</small><small>'+(walletLabel(x.w)?'Manual label':'Wallet identity unverified')+'</small></span><b class="holder-pct">'+(supply&&x.has?fmt(x.t/supply*100,4)+'%':'—')+'<small>stream buy share</small></b></div>').join(''):'<div class="quiet">'+'No buy events observed in the last ten minutes. Free selected-token tape is best-effort and may be rate-limited.'+'</div>')+'<button class="outline-btn" id="resolveBuyers">RESOLVE CURRENT ON-CHAIN HOLDINGS</button><div id="buyerBalanceRows" class="tool-results"></div>'}
function renderTradeFlow(mint){const box=$('#tradeFlowRows');if(!box)return;const rows=state.trades.filter(x=>x.mint===mint&&Date.now()-x.time<600000).slice(-15).reverse();box.innerHTML=rows.length?rows.map(x=>'<div class="flow-row"><span><b>'+x.type.toUpperCase()+'</b><small>'+esc(walletName(x.wallet))+' · '+esc(short(x.wallet))+'</small></span><span><small>'+(x.tokenAmount==null?'amount n/a':fmt(x.tokenAmount,4)+' tokens')+'</small><small>'+new Date(x.time).toLocaleTimeString()+'</small></span></div>').join(''):'<div class="quiet">No trade events captured in this browser session.</div>'}
async function resolveBuyerHoldings(mint){const box=$('#buyerBalanceRows'),t=state.tokens.get(mint);if(!box||!t)return;const buyers=[...new Set(state.trades.filter(x=>x.mint===mint&&x.type==='buy'&&Date.now()-x.time<600000).map(x=>x.wallet))].slice(0,10);if(!buyers.length){box.textContent='No recent buyer wallets available to resolve.';return}box.textContent='Resolving up to ten recent buyer wallets against current on-chain token accounts…';try{let supply=t.supply;if(!supply){const result=await rpcScan('getTokenSupply',[mint,{commitment:'confirmed'}]);supply=result.value;t.supply=supply}const total=Number(supply.uiAmountString||supply.uiAmount),rows=[];for(const w of buyers){try{const r=await rpcScan('getTokenAccountsByOwner',[w,{mint},{encoding:'jsonParsed',commitment:'confirmed'}]);const bal=(r.value||[]).reduce((n,x)=>n+Number(x.account?.data?.parsed?.info?.tokenAmount?.uiAmountString||0),0);rows.push({w,bal,pct:total>0?bal/total*100:null})}catch(e){rows.push({w,error:e.message})}}box.innerHTML=rows.length?rows.map(x=>'<div class="buyer-row"><span><b>'+esc(walletName(x.w))+'</b><small>'+esc(short(x.w))+' · '+(x.error?'RPC unavailable':fmt(x.bal,4)+' current tokens')+'</small></span><b class="holder-pct">'+(x.pct==null?'—':fmt(x.pct,4)+'%')+'<small>current supply share</small></b></div>').join(''):'<div class="quiet">No recent buyer wallets available to resolve.</div>'}catch(e){box.textContent='Current holdings unavailable: '+e.message}}
function xHandle(t){const raw=t.twitter||t.extensions?.twitter||t.socials?.twitter||'',m=String(raw).match(/(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{1,15})/i)||String(raw).match(/^@?([A-Za-z0-9_]{1,15})$/);return m?m[1]:''}
function xResearchLinks(t,h){const terms=[t.symbol?'$'+t.symbol:'',t.name||'',t.mint||''].filter(Boolean),q=terms.map(x=>'"'+String(x).replace(/"/g,'')+'"').join(' OR '),links=[['Search token mentions','https://x.com/search?q='+encodeURIComponent(q)],['Search creator',h?'https://x.com/search?q='+encodeURIComponent('from:'+h):'https://x.com/search?q='+encodeURIComponent(q)],['Creator profile',h?'https://x.com/'+h:'https://x.com/search?q='+encodeURIComponent(q)],['Indexed history','https://www.google.com/search?q='+encodeURIComponent((h?'site:x.com/'+h+' ':'')+q)],['Archive snapshots',h?'https://web.archive.org/web/*/https://x.com/'+h:'https://web.archive.org/']];return'<div class="detail-actions-grid">'+links.map(([n,u])=>'<a target="_blank" rel="noopener" href="'+esc(u)+'">'+n+' ↗</a>').join('')+'</div>'}
state.xIntelCache=state.xIntelCache||new Map();
function scanXIntel(mint){
 const t=state.tokens.get(mint),box=$('#xIntelResult');if(!t||!box)return;const socialBrief=$('#coinSocialBrief'),cached=state.xIntelCache.get(mint);if(cached&&Date.now()-cached.time<300000){box.innerHTML=cached.html;if(socialBrief)socialBrief.textContent=cached.summary;return}if(socialBrief)socialBrief.textContent='Searching matching public posts and the linked creator account…';
 const h=xHandle(t),base=workerBase(),links=xResearchLinks(t,h);
 if(!base){box.innerHTML='<span class="confidence-pill">NO WORKER CONFIGURED</span>'+links+'<p class="tool-note">Automated X search requires a secure Worker with X_BEARER_TOKEN. No posts or creator identity are inferred.</p>';return}
 const u=new URL('/api/x-intel',base);u.searchParams.set('mint',mint);u.searchParams.set('name',t.name||'');u.searchParams.set('symbol',t.symbol||'');if(h)u.searchParams.set('handle',h);
 box.textContent='Searching public X posts and creator history…';
 fetch(u,{signal:AbortSignal.timeout(25000)}).then(async r=>{
  const j=await r.json().catch(()=>({}));if(!r.ok||!j.ok)throw Error(j.error||'Worker HTTP '+r.status);
  const ai=j.ai||{},posts=Array.isArray(j.posts)?j.posts:[],creatorPosts=Array.isArray(j.projectPosts)?j.projectPosts:[];
  const postUrl=p=>typeof p.url==='string'&&/^https:\/\/x\.com\//.test(p.url)?p.url:'https://x.com/search?q='+encodeURIComponent(t.mint);
  const all=[...creatorPosts,...posts],announcement=ai.announcementPostId?all.find(p=>String(p.id)===String(ai.announcementPostId)):null;
  const evidence=Array.isArray(ai.evidence)?ai.evidence:[],risks=Array.isArray(ai.risks)?ai.risks:[];
  const cards=posts.slice(0,12).map(p=>{const m=p.metrics||{},a=p.author||{},verified=a.verified?'<span class="confidence-pill verified">X VERIFIED ACCOUNT</span>':'';return'<article class="x-post"><div class="confidence-line"><b>@'+esc(a.username||'unknown')+'</b>'+verified+'<span class="confidence-pill">'+(p.created_at?new Date(p.created_at).toLocaleDateString():'Date unavailable')+'</span></div><p>'+esc(p.text||'Post text unavailable')+'</p><small>'+Number(m.like_count||0)+' likes · '+Number(m.retweet_count||0)+' reposts · '+Number(m.reply_count||0)+' replies · '+Number(a.followers_count||0).toLocaleString()+' followers</small><a target="_blank" rel="noopener" href="'+esc(postUrl(p))+'">OPEN ORIGINAL POST ↗</a></article>'}).join('');
  const socialSummary=(ai.available?'AI brief: ':'Post sample: ')+(ai.summary||ai.idea||('Retrieved '+Number(j.count||posts.length)+' matching public posts.'))+' · '+Number(j.count||posts.length)+' posts · '+(j.searchWindow||'window unknown')+' · '+(ai.available?'model-assisted':'no model result');if(socialBrief){socialBrief.dataset.scanned='true';socialBrief.textContent=socialSummary;}box.innerHTML=links+'<div class="confidence-line"><span class="confidence-pill">'+esc(ai.grade||'UNRATED')+'</span><span class="confidence-pill">RISK '+esc(ai.riskLevel||'UNKNOWN')+'</span><span class="confidence-pill verified">'+Number(j.count||posts.length)+' POSTS</span><span class="confidence-pill">'+esc(j.searchWindow||'SEARCH WINDOW UNKNOWN')+'</span></div><p><b>'+esc(ai.idea||ai.narrative||'Project idea unavailable')+'</b></p><p>'+esc(ai.summary||'No AI summary returned.')+'</p><div class="momentum-line"><span>Attention momentum</span><b>'+esc(ai.momentum||'UNKNOWN')+'</b></div><p class="tool-note">Attention grade: '+esc(ai.gradeReason||ai.reason||'No grade reasoning returned.')+'</p><p class="tool-note">Risk assessment: '+esc(ai.riskReason||'No risk reasoning returned.')+'</p>'+
   (announcement?'<div class="tool-results"><b>ORIGINAL CREATOR ANNOUNCEMENT CANDIDATE</b><p>'+esc(ai.announcementReason||'Selected from linked creator posts.')+'</p><a target="_blank" rel="noopener" href="'+esc(postUrl(announcement))+'">OPEN ANNOUNCEMENT ↗</a></div>':'<p class="tool-note">Creator announcement: '+esc(ai.announcementReason||'No original announcement could be identified from supplied posts.')+'</p>')+
   (evidence.length?'<div class="tool-results"><b>SUPPORTING EVIDENCE</b>'+evidence.map(x=>'<div class="risk-row"><span class="risk-icon">i</span><span><small>'+esc(typeof x==='string'?x:JSON.stringify(x))+'</small></span></div>').join('')+'</div>':'')+
   (risks.length?'<div class="tool-results"><b>RISK INDICATORS</b>'+risks.map(x=>'<div class="risk-row review"><span class="risk-icon">△</span><span><small>'+esc(typeof x==='string'?x:JSON.stringify(x))+'</small></span></div>').join('')+'</div>':'')+
   '<div class="tool-results"><b>RECENT MATCHING POSTS</b><p class="tool-note">Sample: '+posts.length+' posts. Search window: '+esc(j.searchWindow||'unknown')+'.</p>'+(cards||'<div class="quiet">No matching posts returned. No social attention grade should be inferred from an empty sample.</div>')+'</div><p class="tool-note">'+esc(ai.available?'AI interpretation is evidence-limited and separate from risk assessment.':'AI analysis unavailable: '+(ai.reason||'No configured model service.'))+' X account verification does not prove project legitimacy. Archive links help investigate historic names and handles; automated profile-change history is not provided by this search endpoint.</p>';state.xIntelCache.set(mint,{time:Date.now(),html:box.innerHTML,summary:socialSummary});
 }).catch(e=>{box.innerHTML=links+'<div class="quiet">X scan unavailable: '+esc(e.message)+'</div>';if(socialBrief)socialBrief.textContent='X scan failed: '+e.message+' · retry when available.'});
}
function findCallouts(n,d=0){if(d>6||n==null)return[];if(Array.isArray(n)){if(n.some(x=>x&&typeof x==='object'&&('calloutId'in x||'coinMint'in x)&&('author'in x||'userId'in x)))return n;for(const x of n){const a=findCallouts(x,d+1);if(a.length)return a}return[]}if(typeof n==='object'){for(const x of Object.values(n)){const a=findCallouts(x,d+1);if(a.length)return a}}return[]}
function runCallouts(mint){const box=$('#calloutResult'),base=workerBase();if(!box)return;if(!base){box.innerHTML='<span class="confidence-pill">NOT CONNECTED</span><p class="tool-note">Official count requires a Worker with PUMP_API_KEY. No data is guessed.</p>';return}const u=new URL('/api/pump-callouts',base);u.searchParams.set('mint',mint);box.textContent='Requesting official Pump.fun callouts…';fetch(u,{signal:AbortSignal.timeout(18000)}).then(async r=>{const j=await r.json().catch(()=>({}));if(!r.ok||!j.ok)throw Error(j.error||'Pump.fun HTTP '+r.status);const rows=findCallouts(j.data);if(!rows.length){box.textContent='API returned no matching rows. This does not prove nobody promoted the token.';return}const callers=new Set(rows.map(x=>x.author?.userName||x.author?.username||x.author?.userId||x.userId).filter(Boolean)),multiples=rows.map(x=>x.multiple==null?null:Number(x.multiple)).filter(Number.isFinite),buyers=rows.map(x=>x.tailBuyers==null?null:Number(x.tailBuyers)).filter(Number.isFinite),vol=rows.map(x=>x.tailVolumeUsd==null?null:Number(x.tailVolumeUsd)).filter(Number.isFinite),sum=a=>a.length?a.reduce((p,c)=>p+c,0):null;box.innerHTML='<div class="confidence-line"><span class="confidence-pill verified">OFFICIAL API</span><span class="confidence-pill">'+rows.length+' CALLOUTS</span><span class="confidence-pill">'+callers.size+' CALLERS</span></div><div class="detail-grid"><div class="detail-metric"><span>AVG PEAK</span><b>'+(sum(multiples)==null?'Unknown':fmt(sum(multiples)/multiples.length,2)+'×')+'</b></div><div class="detail-metric"><span>HIGHEST PEAK</span><b>'+(multiples.length?fmt(Math.max(...multiples),2)+'×':'Unknown')+'</b></div><div class="detail-metric"><span>TAIL BUYERS</span><b>'+(sum(buyers)==null?'Unknown':fmt(sum(buyers),0))+'</b></div><div class="detail-metric"><span>TAIL VOLUME</span><b>'+(sum(vol)==null?'Unknown':usd(sum(vol)))+'</b></div></div>'+rows.slice(0,8).map(x=>'<div class="buyer-row"><b>'+esc(x.author?.userName||x.author?.username||x.userId||'Caller unavailable')+'</b><b>'+(x.multiple==null?'Unknown':fmt(x.multiple,2)+'×')+'</b></div>').join('')+'<p class="tool-note">Only returned API fields are counted. Missing values are unknown, not zero. Historical performance is not predictive.</p>'}).catch(e=>box.textContent='Callout scan unavailable: '+e.message)}
async function testWorker(){const b=workerBase();if(!b){$('#workerStatus').textContent='Enter a valid HTTPS Worker URL.';return}try{const r=await fetch(b+'/health'),j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'HTTP '+r.status);$('#workerStatus').textContent='Worker reachable · X '+(j.xConfigured?'configured':'not configured')+' · Pump.fun '+(j.pumpCalloutsConfigured?'configured':'not configured')+' · AI '+(j.aiConfigured?'configured':'not configured')}catch(e){$('#workerStatus').textContent='Worker health check failed: '+e.message}}
async function rpcScan(method,params){const r=await fetch(ENDPOINTS.rpc,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('Solana RPC HTTP '+r.status);const j=await r.json();if(j.error)throw Error(j.error.message);return j.result}
function riskHTML(f){const k=String(f[0]||'').toLowerCase();return'<div class="risk-row '+(k==='high'?'high':k==='review'?'review':k==='pass'?'pass':'')+'"><span class="risk-icon">'+(k==='high'?'▲':k==='pass'?'●':'△')+'</span><span><b>'+esc(f[1])+'</b><small>'+esc(f[2])+'</small></span></div>'}
function runOnchain(t){const btn=$('#runDeepCheck'),out=$('#riskResults'),holders=$('#holderRows');if(!btn||!out)return;btn.disabled=true;btn.textContent='CHECKING CHAIN…';out.textContent='Reading mint authority, supply and up to 20 largest token accounts…';(async()=>{const rows=[];try{const [info,supply,largestResult]=await Promise.all([rpcScan('getAccountInfo',[t.mint,{encoding:'base64',commitment:'confirmed'}]),rpcScan('getTokenSupply',[t.mint,{commitment:'confirmed'}]),rpcScan('getTokenLargestAccounts',[t.mint,{commitment:'confirmed'}])]);if(!info.value)rows.push(['HIGH','Mint account not found','RPC returned null for this address.']);else{const b=Uint8Array.from(atob(info.value.data[0]),c=>c.charCodeAt(0)),ok=info.value.owner==='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'||info.value.owner==='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';if(!ok||b.length<82)rows.push(['UNKNOWN','Mint layout not decoded','Unsupported owner or account size.']);else{const u=i=>(b[i]|b[i+1]<<8|b[i+2]<<16|b[i+3]<<24)>>>0,ma=u(0)===1,fa=u(46)===1;rows.push([ma?'HIGH':'PASS',ma?'Mint authority active':'Mint authority disabled',ma?'Authority may increase supply.':'No active mint authority reported.']);rows.push([fa?'HIGH':'PASS',fa?'Freeze authority active':'Freeze authority disabled',fa?'Authority may freeze token accounts.':'No active freeze authority reported.'])}}const total=Number(supply.value?.uiAmountString||supply.value?.uiAmount);t.supply=supply.value;rows.push(['INFO','Total supply',fmt(total,4)+' tokens · '+supply.value.decimals+' decimals.']);try{const largest=largestResult,a=(largest.value||[]).map(x=>({...x,pct:total>0?Number(x.uiAmountString||x.uiAmount)/total*100:null})).filter(x=>x.pct!=null).sort((x,y)=>y.pct-x.pct),over=a.filter(x=>x.pct>=4);t.topHolderPct=a.length?a[0].pct:null;rows.push([over.length?'HIGH':'INFO',over.length?'4%+ account concentration detected':'No returned account at or above 4%',a.length+' largest accounts returned; '+over.length+' cross the 4% review threshold. Token accounts are not beneficial-owner identities.']);if(holders){holders.dataset.loaded='true';holders.innerHTML=a.slice(0,20).map((x,i)=>'<div class="holder-row '+(x.pct>=4?'alert':'')+'"><span class="holder-wallet"><span class="holder-icon">▣</span><span><b>#'+(i+1)+' · '+esc(short(x.address))+'</b><small class="mono">Token account · '+fmt(x.uiAmountString||x.uiAmount,4)+' tokens</small></span></span><b class="holder-pct">'+fmt(x.pct,3)+'%'+(x.pct>=4?'<small>4% REVIEW</small>':'')+'</b></div>').join('');const summary=$('#holderSummary');if(summary)summary.innerHTML='<span>'+a.length+' largest token accounts returned</span><b class="'+(over.length?'bad':'good')+'">'+over.length+' at 4%+</b>'}}catch(e){rows.push(['UNKNOWN','Holder scan unavailable',e.message]);if(holders)holders.textContent='Unknown. RPC may disable largest-account queries.'}}catch(e){rows.push(['UNKNOWN','On-chain check incomplete',e.message])}out.innerHTML=rows.map(riskHTML).join('');btn.disabled=false;btn.textContent='REFRESH ON-CHAIN CHECK';if(window.POKOBOT_FORENSICS)window.POKOBOT_FORENSICS.render(t,state);renderBuyerIntel(t.mint)})()}
function openDrawer(mint){const t=state.tokens.get(mint);if(!t)return;if(state.selected&&state.selected!==mint&&state.metered&&state.ws?.readyState===1)state.ws.send(JSON.stringify({method:'unsubscribeTokenTrade',keys:[state.selected]}));state.selected=mint;if(window.POKOBOT_FREE_STREAM)window.POKOBOT_FREE_STREAM.start(mint,t.pool||null);subscribeSelectedToken(mint);renderMeteredUsage();const th=t.theme||narrative(t),flags=riskFlags(t),h=xHandle(t),av=tokenAvatar(t,true);$('#drawerContent').innerHTML='<div class="drawer-hero">'+av+'<div><h2>'+esc(t.name||'Unknown token')+'</h2><p>$'+esc(t.symbol||'—')+' · '+esc(short(mint))+'</p></div></div><div class="drawer-actions"><button id="detailWatch" class="'+(state.watch.has(mint)?'saved':'')+'">'+(state.watch.has(mint)?'★ SAVED':'☆ WATCH TOKEN')+'</button><button id="copyMint">COPY MINT</button>'+(t.url?'<a href="'+esc(t.url)+'" target="_blank" rel="noopener">DEXSCREENER ↗</a>':'')+'<a href="https://solscan.io/token/'+encodeURIComponent(mint)+'" target="_blank" rel="noopener">SOLSCAN ↗</a></div><div class="detail-grid"><div class="detail-metric"><span>PRICE USD</span><b>'+(t.price?'$'+fmt(t.price,8):'—')+'</b></div><div class="detail-metric"><span>LIQUIDITY</span><b class="'+(t.liquidity==null?'unknown':t.liquidity<10000?'bad':t.liquidity<25000?'warn':'good')+'">'+usd(t.liquidity)+'</b></div><div class="detail-metric"><span>FDV / MCAP</span><b>'+usd(t.fdv)+'</b></div><div class="detail-metric"><span>VOLUME 1H</span><b>'+usd(t.volume1h)+'</b></div><div class="detail-metric"><span>BUYS / SELLS 1H</span><b class="'+(t.buys1h==null?'unknown':t.buys1h>t.sells1h?'good':t.sells1h>t.buys1h?'bad':'')+'">'+(t.buys1h==null?'—':t.buys1h+' / '+t.sells1h)+'</b></div><div class="detail-metric"><span>POOL AGE</span><b>'+age(t.pairCreatedAt)+'</b></div></div><section class="detail-section holder-panel" id="holderPanel"><h3>Holders</h3><p class="tool-note">Largest on-chain token accounts and their percentage of total supply. This is a top-account sample, not a complete holder census.</p><div class="holder-summary" id="holderSummary"><span>Not scanned yet</span><b>—</b></div><button class="action-btn" id="runHolderScan">SCAN TOP HOLDERS</button><div id="holderRows" class="tool-results"><div class="quiet">Open Holders to load the latest on-chain distribution.</div></div></section><section class="detail-section"><div class="chart-heading"><h3>Live market chart</h3><span class="chart-unit-label">USD history · live trades</span></div><div class="chart-range-tabs" role="group" aria-label="Chart timeframe"><button type="button" data-chart-range="1s">1s</button><button type="button" data-chart-range="1m" class="active" aria-pressed="true">1m</button><button type="button" data-chart-range="5m">5m</button><button type="button" data-chart-range="15m">15m</button><button type="button" data-chart-range="1h">1h</button><button type="button" data-chart-range="4h">4h</button><button type="button" data-chart-range="1d">1d</button></div><div class="chart-wrap"><div id="priceChart" class="live-chart"></div></div><p id="freeStreamStatus" class="detail-footnote">Free on-chain trade tape connects when this token opens.</p><p id="chartStatus" class="detail-footnote">Loading indexed candles…</p></section><section class="detail-section"><h3>Narrative identity & acceleration</h3><div class="confidence-line"><span class="confidence-pill">'+esc(th.grade)+'</span><span class="confidence-pill">'+(th.labels?.length||1)+' theme matches</span></div><p><b>'+esc(th.name)+'</b> · '+esc(th.evidence)+'</p><p>'+(t.description?esc(t.description):'No project description returned by metadata.')+'</p><div id="tokenNarrativeMomentum" class="tool-results"></div><p class="tool-note">Keyword theme match; session launch acceleration is not social attention or a market-wide index.</p></section><section class="detail-section"><h3>Buyer radar & live flow</h3><div id="buyerRows" class="tool-results"></div><div class="tool-divider"></div><div id="tradeFlowRows" class="tool-results"></div><p class="tool-note">Free selected-token trade tape reads confirmed Pump.fun and PumpSwap balance changes over shared public RPC. It is best-effort, may be rate-limited and is not a complete archival feed. Stream purchase share is not current holdings.</p></section><section class="detail-section"><h3>Creator investigator · X</h3><p>'+(h?'Metadata links @'+esc(h):'No X handle found; no creator identity assumed.')+'</p><button class="action-btn" id="cmdXScan">RUN X INVESTIGATION</button><div id="xIntelResult" class="tool-results"></div></section><section class="detail-section"><h3>Official Pump.fun callouts</h3><p class="tool-note">Requires Worker with official Pump.fun API key. No count is guessed.</p><button class="action-btn" id="cmdCallouts">FETCH OFFICIAL CALLOUTS</button><div id="calloutResult" class="tool-results"></div></section><section class="detail-section"><h3>On-chain risk gate</h3><div id="riskResults">'+(flags.length?flags.map(riskHTML).join(''):'<div class="quiet">No current market flag. Authorities and holders have not been checked; this is not a safety pass.</div>')+'</div><button class="action-btn" id="runDeepCheck">RUN ON-CHAIN CHECK</button><p class="tool-note">Largest accounts are not beneficial-owner identities. 4% is a review threshold, not proof of insider control.</p></section><section class="detail-section"><h3>RugCheck independent report</h3><button class="outline-btn" id="runRugToken">REQUEST RUGCHECK</button><div id="rugTokenResult" class="tool-results">Not requested.</div></section><section class="detail-section"><h3>Exit reality</h3><button class="outline-btn" id="cmdExitPrefill">USE THIS MINT IN EXIT TEST</button></section><section class="detail-section"><h3>Source evidence</h3><p>Observed sources: '+esc([...(t.sources||[])].join(', ')||t.source||'Unknown')+'</p><p>First observed: '+new Date(t.createdAt||Date.now()).toLocaleString()+'</p><p>Launch wallet: <span class="mono">'+esc(t.creator||'Not supplied')+'</span></p><p>Pool: <span class="mono">'+esc(t.pool||'Not indexed')+'</span></p><div class="confidence-line"><span class="confidence-pill verified">PROVIDER FIELDS</span><span class="confidence-pill inferred">HEURISTIC NARRATIVE</span><span class="confidence-pill">UNKNOWN KEPT UNKNOWN</span></div></section>';const detailNav=document.createElement('nav');detailNav.className='mobile-detail-tabs';detailNav.setAttribute('aria-label','Token detail sections');detailNav.innerHTML='<button type="button" class="active" data-detail-target="about">About</button><button type="button" data-detail-target="holders">Holders</button><button type="button" data-detail-target="callouts">Callouts</button><button type="button" data-detail-target="chart">Chart</button>';$('#drawerContent').querySelector('.detail-grid')?.after(detailNav);$('#tokenDrawer').querySelector('.mobile-detail-cta')?.remove();const detailCta=document.createElement('button');detailCta.type='button';detailCta.className='mobile-detail-cta';detailCta.textContent='↓  Open trade';detailCta.onclick=()=>{closeDrawer();document.querySelector('.trade-sidebar')?.scrollIntoView({behavior:'smooth',block:'start'})};$('#tokenDrawer').append(detailCta);detailNav.addEventListener('click',e=>{const b=e.target.closest('[data-detail-target]');if(!b)return;detailNav.querySelectorAll('button').forEach(x=>x.classList.toggle('active',x===b));const sections=[...$('#drawerContent').querySelectorAll('.detail-section')];const key=b.dataset.detailTarget;const target=key==='chart'?sections.find(x=>x.textContent.includes('Live market chart')):key==='holders'?$('#holderPanel'):key==='callouts'?sections.find(x=>x.textContent.includes('Official Pump.fun callouts')):sections.find(x=>x.textContent.includes('Narrative identity'))||sections[0];target?.scrollIntoView({behavior:'smooth',block:'start'});if(key==='holders'&&$('#holderRows')?.dataset.loaded!=='true')runOnchain(state.tokens.get(mint))});document.body.classList.add('drawer-open');$('#tokenDrawer').setAttribute('aria-hidden','false');loadChart(t);renderBuyerIntel(mint);renderTradeFlow(mint);const c=state.narrativeEvents.filter(x=>x.name===th.name&&Date.now()-x.time<300000).length,p=state.narrativeEvents.filter(x=>x.name===th.name&&Date.now()-x.time>=300000&&Date.now()-x.time<600000).length;$('#tokenNarrativeMomentum').innerHTML='<div class="momentum-line"><span>Last 5m launches</span><b>'+c+'</b></div><div class="momentum-line"><span>Previous 5m</span><b>'+p+'</b></div><div class="momentum-line"><span>Change</span><b>'+(c-p>0?'+':'')+(c-p)+'</b></div>';if(state.metered)subscribeSelectedToken(mint);$('#detailWatch').onclick=()=>toggleWatch(mint);$('#copyMint').onclick=()=>navigator.clipboard?.writeText(mint).then(()=>toast('Mint copied')).catch(()=>toast('Clipboard unavailable'));$('#runDeepCheck').onclick=()=>runOnchain(t);$('#runHolderScan').onclick=()=>runOnchain(t);$('#cmdXScan').onclick=()=>scanXIntel(mint);$('#cmdCallouts').onclick=()=>runCallouts(mint);$('#runRugToken').onclick=()=>runRugToken(mint);const resolveBtn=$('#resolveBuyers');if(resolveBtn)resolveBtn.onclick=()=>resolveBuyerHoldings(mint);$('#cmdExitPrefill').onclick=()=>{$('#exitMint').value=mint;closeDrawer();$('#intelTools').scrollIntoView({behavior:'smooth'})}}
async function runRugToken(mint){const box=$('#rugTokenResult');box.textContent='Requesting RugCheck…';try{const r=await fetch(ENDPOINTS.rug+'/tokens/'+encodeURIComponent(mint)+'/report/summary',{signal:AbortSignal.timeout(15000)}),j=await r.json();if(!r.ok)throw Error('HTTP '+r.status);const a=Array.isArray(j.risks)?j.risks:[];box.innerHTML='<span class="confidence-pill verified">RUGCHECK RESPONSE</span> SCORE '+(j.score??'Unknown')+(a.length?a.slice(0,10).map(x=>riskHTML([x.level||'REVIEW',x.name||'Risk item',x.description||'No detail returned'])).join(''):'<p>No risk rows returned. Not a clean bill of health.</p>')}catch(e){box.textContent='RugCheck unavailable: '+e.message+'. No result inferred.'}}
async function runRugCheck(){const m=$('#rugMint').value.trim();if(!m){$('#rugResult').textContent='Enter a mint first.';return}const x=document.createElement('div');x.id='rugTokenResult';x.className='tool-results';$('#rugResult').replaceChildren(x);await runRugToken(m)}
async function runExitCheck(){const mint=$('#exitMint').value.trim(),size=Number($('#exitSize').value),out=$('#exitResult');if(!mint||!Number.isFinite(size)||size<=0){out.textContent='Enter a mint and positive hypothetical USD size.';return}out.textContent='Fetching largest indexed pool…';try{let t=state.tokens.get(mint)||mergeToken({mint,name:'Indexing token…',symbol:'—',source:'GeckoTerminal',sources:['GeckoTerminal']});if(!t.liquidity||!t.pool){const r=await fetch(ENDPOINTS.gecko+'/networks/solana/tokens/'+encodeURIComponent(mint)+'?include=top_pools',{headers:{accept:'application/json;version=20230203'},signal:AbortSignal.timeout(9000)});if(!r.ok)throw Error('GeckoTerminal HTTP '+r.status);const j=await r.json();if(!j.data||!applyGeckoToken(t,j.data,j.included||[]))throw Error('No indexed pool liquidity found')}const l=Number(t.liquidity);if(!Number.isFinite(l)||l<=0)throw Error('No indexed pool liquidity found');const share=size/l*100,impact=d=>100*size/(d+size),sc=[['Current depth proxy',l/2],['30% liquidity removed',l*.7/2],['60% liquidity removed',l*.4/2],['80% liquidity removed',l*.2/2]];out.innerHTML='<div class="confidence-line"><span class="confidence-pill verified">INDEXED LIQUIDITY</span><span class="confidence-pill">'+usd(l)+'</span></div><div class="detail-grid"><div class="detail-metric"><span>POSITION / POOL</span><b>'+fmt(share,2)+'%</b></div><div class="detail-metric"><span>POOL / POSITION</span><b>'+fmt(l/size,1)+'×</b></div></div>'+sc.map(([n,d])=>'<div class="momentum-line"><span>'+n+'</span><b class="'+(impact(d)>15?'bad':impact(d)>5?'warn':'good')+'">'+fmt(impact(d),1)+'% proxy</b></div>').join('')+'<p class="tool-note">'+(share>=10?'SEVERE: position is at least 10% of pool liquidity.':share>=3?'REVIEW: meaningful share of pool liquidity.':'Below 3% of reported pool liquidity, but execution can still differ.')+' Assumes half reported liquidity is available on the sell side. This is a rough depth proxy, not a quote or guaranteed execution price.</p>'}catch(e){out.textContent='Exit-depth estimate unavailable: '+e.message+'. No result inferred.'}}
function runScenario(){const s={organic:{n:'Balanced activity',l:90000,v:18000,b:48,s:43,h:2,d:0},wash:{n:'Thin pool / extreme turnover',l:9000,v:95000,b:180,s:12,h:2,d:0},whale:{n:'Concentrated holder / shallow exit',l:14000,v:12000,b:24,s:18,h:18,d:0},selloff:{n:'Sudden sell pressure',l:12000,v:42000,b:9,s:96,h:3,d:68},unknown:{n:'Missing / stale data',l:null,v:null,b:null,s:null,h:null,d:null}}[$('#scenarioPick').value],f=[];if(s.l==null||s.v==null)f.push('UNKNOWN: market fields missing; no safety conclusion.');else{if(s.l<10000)f.push('HIGH: liquidity below $10,000.');if(s.v/s.l>3)f.push('REVIEW: extreme turnover vs liquidity.');if(s.s>s.b*2&&s.s>=10)f.push('HIGH: sells dominate buys.')}if(s.h>=4)f.push('REVIEW: largest account crosses 4%.');if(s.d>=30)f.push('HIGH: simulated liquidity decline '+s.d+'%.');$('#scenarioResult').innerHTML='<b>'+s.n+'</b><div class="confidence-line"><span class="confidence-pill">SIMULATION ONLY</span><span class="confidence-pill">'+f.length+' checks triggered</span></div>'+(f.map(x=>'<div class="risk-row review"><span class="risk-icon">△</span><span><b>'+esc(x)+'</b></span></div>').join('')||'<p>No warning fired. That does not mean safe.</p>')+'<p class="tool-note">Synthetic inputs only. Not live-token analysis.</p>'}
function addTrackedWallet(){const w=$('#walletInput').value.trim(),label=$('#walletLabel').value.trim();if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(w)){toast('Enter a valid-looking Solana address');return}if(!state.wallets.includes(w))state.wallets.push(w);if(label)state.walletLabels[w]=label.slice(0,48);$('#walletInput').value='';$('#walletLabel').value='';saveWallets();renderWalletRows();if(state.metered&&state.ws?.readyState===1)state.ws.send(JSON.stringify({method:'subscribeAccountTrade',keys:[w]}));renderMeteredUsage()}
async function scanFundingLinks(){const box=$('#fundingResult');if(state.wallets.length<2){box.textContent='Track at least two wallets first.';return}box.textContent='Checking up to ten recent signatures per wallet for direct SOL transfers…';try{const rows=[];for(const w of state.wallets.slice(0,10)){let sigs=[];try{sigs=await rpcScan('getSignaturesForAddress',[w,{limit:10,commitment:'confirmed'}])}catch{continue}for(const s of sigs){let tx;try{tx=await rpcScan('getTransaction',[s.signature,{encoding:'jsonParsed',maxSupportedTransactionVersion:0,commitment:'confirmed'}])}catch{continue}const ins=[...(tx?.transaction?.message?.instructions||[]),...(tx?.meta?.innerInstructions||[]).flatMap(x=>x.instructions||[])];for(const ix of ins){const p=ix.parsed;if(p?.type==='transfer'&&p.info?.destination===w&&p.info?.source&&Number(p.info.lamports)>0)rows.push({w,source:p.info.source})}}}const map=new Map();rows.forEach(x=>{if(!map.has(x.source))map.set(x.source,[]);map.get(x.source).push(x.w)});const shared=[...map.entries()].filter(([,ws])=>new Set(ws).size>=2);box.innerHTML=shared.length?'<b>REPEATED DIRECT FUNDER CANDIDATES</b>'+shared.map(([src,ws])=>'<div class="buyer-row"><span><b>'+esc(short(src))+'</b><small>'+[...new Set(ws)].map(walletName).map(esc).join(', ')+'</small></span><a href="https://solscan.io/account/'+encodeURIComponent(src)+'" target="_blank" rel="noopener">VIEW ↗</a></div>').join(''):'No shared direct SOL sender in sample. Does not rule out intermediaries, exchanges or older funding.'}catch(e){box.textContent='Funding scan unavailable: '+e.message}box.innerHTML+='<p class="tool-note">Up to ten recent successful signatures per wallet, parsed direct SOL transfers only. No intermediary tracing or full history. Shared sender is a lead, not proof of common control.</p>'}
function bindDesk(){$('#addWallet')?.addEventListener('click',addTrackedWallet);$('#walletRows')?.addEventListener('click',e=>{const r=e.target.closest('[data-remove-wallet]'),n=e.target.closest('[data-rename-wallet]');if(r){state.wallets=state.wallets.filter(w=>w!==r.dataset.removeWallet);saveWallets();renderWalletRows()}if(n){const w=n.dataset.renameWallet,v=prompt('Manual wallet label:',walletLabel(w));if(v!==null){if(v.trim())state.walletLabels[w]=v.trim().slice(0,48);else delete state.walletLabels[w];saveWallets();renderWalletRows()}}});$('#savePumpKey')?.addEventListener('click',()=>{const k=$('#pumpApiKey').value.trim();if(!$('#enableMetered').checked||!k){toast('Enter key and acknowledge metered costs');return}if(!confirm('PumpPortal documents 0.01 SOL per 10,000 trade events. Token/account streams require a funded linked wallet. Enable now?'))return;sessionStorage.setItem('ss_v3_pump_key',k);sessionStorage.setItem('ss_v3_metered','yes');state.pumpKey=k;state.metered=true;renderMeteredUsage();connectPump();toast('Metered stream enabled')});$('#clearPumpKey')?.addEventListener('click',()=>{sessionStorage.removeItem('ss_v3_pump_key');sessionStorage.removeItem('ss_v3_metered');state.pumpKey='';state.metered=false;$('#pumpApiKey').value='';$('#enableMetered').checked=false;renderMeteredUsage();connectPump();toast('Metered streams disabled')});$('#saveWorkerUrl')?.addEventListener('click',()=>{try{const u=new URL($('#intelWorkerUrl').value.trim());if(u.protocol!=='https:')throw Error();state.workerUrl=u.origin;localStorage.setItem('ss_v3_worker',state.workerUrl);$('#workerStatus').textContent='Worker URL saved. Test health before use.'}catch{$('#workerStatus').textContent='Enter a valid HTTPS Worker URL.'}});$('#testWorker')?.addEventListener('click',testWorker);$('#scanFunders')?.addEventListener('click',scanFundingLinks);$('#runExitCheck')?.addEventListener('click',runExitCheck);$('#runScenario')?.addEventListener('click',runScenario);$('#runRugCheck')?.addEventListener('click',runRugCheck)}

function closeDrawer(){if(state.metered&&state.ws?.readyState===1&&state.selected)state.ws.send(JSON.stringify({method:'unsubscribeTokenTrade',keys:[state.selected]}));closeDrawerBase()}
function render(){renderBase();renderNarrativePulse();renderWalletRows()}
async function pollPools(){await pollPoolsBase();renderNarrativePulse()}
async function refresh(){await pollPoolsBase();for(const t of [...state.tokens.values()].slice(0,10))if(!t.dexChecked)enrichDex(t);renderNarrativePulse();toast('Public feeds refreshed')}
$('#enableMetered').checked=state.metered;$('#pumpApiKey').value=state.pumpKey;renderMeteredUsage();$('#intelWorkerUrl').value=state.workerUrl;bindDesk();renderNarrativePulse();renderWalletRows();


/* Terminal feed presentation + Phantom/Jupiter v2 trading */
state.walletProvider=null;state.walletAddress='';state.jupApiKey=sessionStorage.getItem('ss_jup_api_key')||'';state.tradeSide='buy';state.tradeQuote=null;state.tradeBusy=false;
const SOL_MINT='So11111111111111111111111111111111111111112';
function coinSignal(t){
 const flags=riskFlags(t),liq=Number(t.liquidity),vol=Number(t.volume1h??t.volume24),change=Number(t.priceChange1h),buys=Number(t.buys1h),sells=Number(t.sells1h);
 if(flags.some(f=>f[0]==='HIGH'))return{icon:'⛔',label:'RISK FLAG',tone:'bad',reason:flags.find(f=>f[0]==='HIGH')?.[1]||'High-severity risk'};
 if(t.liquidity==null)return{icon:'?',label:'LIQ UNKNOWN',tone:'unknown',reason:'Liquidity has not been verified'};
 if(liq<10000)return{icon:'🩸',label:'THIN LIQ',tone:'bad',reason:'Less than $10k indexed liquidity'};
 if(flags.some(f=>f[0]==='REVIEW'))return{icon:'⚠',label:'REVIEW',tone:'warn',reason:flags.find(f=>f[0]==='REVIEW')?.[1]||'Review signal'};
 const complete=t.price!=null&&t.fdv!=null&&t.volume1h!=null&&t.buys1h!=null&&t.sells1h!=null;
 const buyPressure=buys!=null&&sells!=null&&buys>=Math.max(3,sells*1.25);
 if(complete&&liq>=50000&&vol>=10000&&change>=8&&buyPressure)return{icon:'💎',label:'DIAMOND',tone:'diamond',reason:'Strong liquidity, positive momentum and buy-side activity'};
 if(change>=12&&vol>0&&liq>0&&vol/liq>=.35&&buyPressure)return{icon:'🔥',label:'FIRE',tone:'fire',reason:'Positive price momentum with elevated turnover and buy pressure'};
 if(change>0&&buyPressure)return{icon:'⚡',label:'BUILDING',tone:'good',reason:'Positive price change and observed buy pressure'};
 return{icon:'◇',label:'WATCH',tone:'neutral',reason:'No standout signal from current indexed fields'};
}
function renderCoinBrief(t){
 const box=$('#coinBriefBody');if(!box)return;
 const sig=coinSignal(t),liq=Number(t.liquidity),vol=Number(t.volume1h??t.volume24),buys=Number(t.buys1h),sells=Number(t.sells1h),change=Number(t.priceChange1h),flags=riskFlags(t),th=t.theme||narrative(t);
 const liquidity= t.liquidity==null?'UNKNOWN — pool depth not indexed':liq<10000?'THIN — '+usd(liq)+' indexed liquidity':liq<25000?'FRAGILE — '+usd(liq)+' indexed liquidity':'DEPTH — '+usd(liq)+' indexed liquidity';
 const flow=t.buys1h==null||t.sells1h==null?'Buy/sell flow unavailable':buys+' buys vs '+sells+' sells in the provider window';
 const momentum=t.priceChange1h==null?'1h price momentum unavailable':(change>0?'+':'')+fmt(change,1)+'% over 1h';
 const warnings=flags.filter(f=>f[0]==='HIGH'||f[0]==='REVIEW').slice(0,3);
 const brief=(t.description?String(t.description).slice(0,180)+' · ':'')+th.name+'. '+liquidity+'. '+momentum+'. '+flow+'. '+(warnings.length?warnings.map(f=>f[1]).join('; '):'No high/review market flag currently detected; this is not a safety clearance.');
 box.innerHTML='<div class="coin-brief-signal '+sig.tone+'"><span>'+sig.icon+'</span><b>'+esc(sig.label)+'</b><small>'+esc(sig.reason)+'</small></div><p class="coin-brief-copy">'+esc(brief)+'</p><div class="coin-brief-facts"><span>LIQUIDITY <b class="'+(t.liquidity==null?'unknown':liq<10000?'bad':liq<25000?'warn':'good')+'">'+esc(liquidity.split(' — ')[0])+'</b></span><span>1H FLOW <b>'+esc(flow)+'</b></span><span>NARRATIVE <b>'+esc(th.name)+'</b></span><span>DATA <b>'+esc(t.dexUpdatedAt?'DEX '+Math.max(0,Math.floor((Date.now()-t.dexUpdatedAt)/1000))+'s':'PARTIAL')+'</b></span></div>';
 if(window.POKOBOT_FORENSICS)window.POKOBOT_FORENSICS.render(t,state);
 const social=$('#coinSocialBrief');if(social&&!social.dataset.scanned)social.textContent=workerBase()?'X post scanning is manual and optional; free Workers AI coin analysis runs separately. X API reads may incur charges.':'X API is not connected. Use the public search link; free coin analysis uses indexed metadata and on-chain observations only.';
}
state.coinAiCache=state.coinAiCache||new Map();
async function runCoinAI(mint,force=false){
 const box=$('#coinAiBrief'),t=state.tokens.get(mint);if(!box||!t)return;
 const base=workerBase(),cached=state.coinAiCache.get(mint);
 if(!base){box.innerHTML='<b>AI COIN ANALYSIS · NOT CONNECTED</b><p>Live evidence synthesis is active. Add the free Cloudflare Workers AI binding to your POKOBOT Worker to enable model-written analysis. No OpenAI key is required.</p>';return}
 if(!force&&cached&&Date.now()-cached.time<180000){box.innerHTML=cached.html;return}
 const th=t.theme||narrative(t),flags=riskFlags(t).map(f=>String(f[0])+': '+String(f[1])+' — '+String(f[2]));
 box.innerHTML='<b>AI COIN ANALYSIS · RUNNING</b><p>Model is checking liquidity, flow, narrative evidence, risk flags and missing data…</p>';
 const payload={mint,name:t.name||'',symbol:t.symbol||'',description:t.description||'',launchpad:t.launchpad||t.source||'',narrative:th.name||'',narrativeEvidence:th.evidence||'',market:{price:t.price,fdv:t.fdv,liquidity:t.liquidity,volume1h:t.volume1h,volume24:t.volume24,priceChange1h:t.priceChange1h,buys1h:t.buys1h,sells1h:t.sells1h,supply:t.supply?.uiAmountString==null?null:Number(t.supply.uiAmountString)},riskFlags:flags,dataSources:[...(t.sources||[]),t.source||''].filter(Boolean)};
 try{
  const r=await fetch(base+'/api/coin-brief',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(25000)}),j=await r.json().catch(()=>({}));
  if(!r.ok||!j.ok)throw Error(j.error||'Worker HTTP '+r.status);
  const a=j.ai||{},list=(name,items,tone)=>Array.isArray(items)&&items.length?'<div class="ai-brief-list '+tone+'"><b>'+name+'</b>'+items.map(x=>'<span>• '+esc(x)+'</span>').join('')+'</div>':'';
  const html='<div class="ai-brief-head"><b>POKOBOT AI READ</b><span class="confidence-pill">'+esc(a.confidence||'LOW')+' CONFIDENCE</span><span class="confidence-pill '+(a.riskLevel==='HIGH'?'bad':a.riskLevel==='MEDIUM'?'warn':'')+'">'+esc(a.riskLevel||'UNKNOWN')+' RISK</span></div><p class="ai-brief-summary">'+esc(a.summary||'No model summary returned.')+'</p><p class="ai-brief-market">'+esc(a.marketRead||'No market interpretation returned.')+'</p>'+list('STRENGTHS',a.strengths,'good')+list('RISK FACTORS',a.risks,'bad')+list('MISSING EVIDENCE',a.missing,'warn')+list('NEXT CHECKS',a.nextChecks,'neutral')+'<small>Workers AI · '+esc(j.model||'configured model')+' · '+(j.cached?'cached':'fresh')+' · '+new Date(j.scannedAt||Date.now()).toLocaleTimeString()+'</small>';
  box.innerHTML=html;state.coinAiCache.set(mint,{time:Date.now(),html});
 }catch(e){const msg=e.message||'AI unavailable';box.innerHTML='<b>AI ANALYSIS UNAVAILABLE</b><p>'+esc(msg)+'</p><small>Check Worker health: AI binding must show configured. The local evidence brief remains available and no missing AI result is guessed.</small>'}
}
function cardHTML(t,index=0){
 const flags=riskFlags(t),theme=t.theme||narrative(t),saved=state.watch.has(t.mint),sig=coinSignal(t),price=t.price==null?'—':'$'+fmt(t.price,8),change=t.priceChange1h==null?'—':(t.priceChange1h>0?'+':'')+fmt(t.priceChange1h,1)+'%',changeClass=t.priceChange1h==null?'':t.priceChange1h<0?'bad':'good',freshness=t.dexUpdatedAt?Math.max(0,Math.floor((Date.now()-t.dexUpdatedAt)/1000))+'s':'—',tx=(Number(t.buys1h)||0)+(Number(t.sells1h)||0),progress=Number(t.migrationProgress??t.bondingCurveProgress),hasProgress=Number.isFinite(progress)&&progress>=0,avatar=tokenAvatar(t,index<8);
 return '<article class="token-card" role="button" tabindex="0" data-mint="'+esc(t.mint)+'"><div class="token-card-top"><div class="token-main">'+avatar+'<div class="token-title"><b>'+esc(t.name||'Unknown token')+'</b><small>$'+esc(t.symbol||'—')+' · '+esc(age(tokenSortTime(t)))+'</small></div></div><div class="token-cap"><small>MCAP / FDV</small><b>'+usd(t.fdv)+'</b></div></div><div class="token-card-stats"><div><small>PRICE</small><b>'+price+'</b></div><div><small>LIQUIDITY</small><b class="'+(t.liquidity==null?'unknown':t.liquidity<10000?'bad':t.liquidity<25000?'warn':'good')+'">'+usd(t.liquidity)+'</b></div><div><small>VOL 24H</small><b>'+usd(t.volume24)+'</b></div><div><small>1H</small><b class="'+changeClass+'">'+change+'</b></div></div><div class="token-card-foot"><span class="signal-badge '+sig.tone+'" title="'+esc(sig.reason)+'"><i>'+sig.icon+'</i>'+esc(sig.label)+'</span><span class="token-activity">'+(tx?tx+' TX / 1H':esc(t.launchpad||t.source||'Observed'))+'</span><span class="token-freshness">'+(t.dexUpdatedAt?'DEX '+freshness:'INDEXING')+'</span><button class="star-btn '+(saved?'saved':'')+'" data-watch="'+esc(t.mint)+'" aria-label="'+(saved?'Remove from':'Add to')+' watchlist">'+(saved?'★':'☆')+'</button></div>'+(hasProgress?'<div class="migration-progress"><span>Migration signal</span><b>'+fmt(progress,0)+'%</b><i><em style="width:'+Math.min(100,progress)+'%"></em></i></div>':'')+'</article>';
}
function formatRaw(raw,decimals,max=6){try{const n=BigInt(raw),d=10n**BigInt(decimals),whole=n/d,frac=(n%d).toString().padStart(decimals,'0').slice(0,max).replace(/0+$/,'');return whole.toLocaleString('en-US')+(frac?'.'+frac:'')}catch{return'—'}}
function toRaw(value,decimals){const s=String(value).trim();if(!/^\d+(\.\d*)?$/.test(s))throw Error('Enter a valid positive amount');const [w,f='']=s.split('.');if(f.length>decimals)throw Error('Too many decimal places');return(BigInt(w)*10n**BigInt(decimals)+BigInt((f+'0'.repeat(decimals)).slice(0,decimals)||'0')).toString()}
function b64FromBytes(bytes){let out='';for(let i=0;i<bytes.length;i+=0x8000)out+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(out)}
function activePhantom(){return window.phantom?.solana||(window.solana?.isPhantom?window.solana:null)}
let solanaWeb3Loading=null;function ensureSolanaWeb3(){if(window.solanaWeb3)return Promise.resolve(window.solanaWeb3);if(!solanaWeb3Loading)solanaWeb3Loading=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://unpkg.com/@solana/web3.js@1.98.4/lib/index.iife.min.js';s.onload=()=>window.solanaWeb3?resolve(window.solanaWeb3):reject(Error('Solana transaction library unavailable'));s.onerror=()=>reject(Error('Could not load Solana transaction library'));document.head.append(s)});return solanaWeb3Loading}
async function refreshWalletBalance(){if(!state.walletAddress)return;try{const r=await rpcScan('getBalance',[state.walletAddress,{commitment:'confirmed'}]);$('#walletBalance').textContent=(Number(r.value||0)/1e9).toFixed(4)+' SOL available'}catch(e){$('#walletBalance').textContent='SOL balance unavailable'}}
async function connectPhantom(){try{const p=activePhantom();if(!p)throw Error('Phantom not detected. Open this website in the Phantom in-app browser.');const res=await p.connect();state.walletProvider=p;state.walletAddress=(res.publicKey||p.publicKey).toString();$('#walletStatus').textContent='Phantom connected';$('#walletAddress').textContent=short(state.walletAddress);$('#walletConnectBtn').textContent='WALLET '+short(state.walletAddress);$('#walletDisconnectBtn').hidden=false;syncTradeRoute();toast('Phantom connected');refreshWalletBalance();window.POKOBOT_WALLET_FORENSICS?.scan();if(state.tradeSide==='sell'&&state.selected)setTradeSide('sell')}catch(e){toast(e.message||'Wallet connection failed')}}
async function disconnectPhantom(){try{await state.walletProvider?.disconnect()}catch{}state.walletProvider=null;state.walletAddress='';state.tradeQuote=null;$('#walletStatus').textContent='Wallet not connected';$('#walletAddress').textContent='Connect Phantom to trade';$('#walletBalance').textContent='Balance not loaded';$('#walletConnectBtn').textContent='CONNECT WALLET';$('#walletDisconnectBtn').hidden=true;$('#executeSwapBtn').disabled=true;$('#executeSwapBtn').textContent='CONNECT WALLET TO TRADE'}
function assertWalletSigner(tx){const current=state.walletProvider?.publicKey?.toString?.();if(current&&current!==state.walletAddress)throw Error('Phantom account changed. Reconnect before signing.');const m=tx.message||{},keys=m.staticAccountKeys||m.accountKeys||[],n=Number(m.header?.numRequiredSignatures||0),signers=keys.slice(0,n).map(k=>k.toBase58?.()||String(k));if(!state.walletAddress||!signers.includes(state.walletAddress))throw Error('Transaction does not require the connected Phantom wallet as a signer. Refusing to sign.');}
function syncTradeRoute(){const route=$('#tradeRoute').value;$('#jupiterSettings').hidden=route!=='jupiter';if(route==='jupiter')$('#jupiterSettings').closest('details')?.setAttribute('open','');$('#tradeRouteHint').textContent=route==='pump'?'Direct Pump.fun bonding-curve transaction. Use this for pre-graduation Pump.fun launches.':route==='pump-amm'?'PumpSwap route for graduated Pump.fun tokens.':route==='jupiter'?'Jupiter aggregator quote and managed execution. Requires your own API key.':route==='raydium'?'PumpPortal transaction routed to Raydium.':'PumpPortal selects an available supported Solana pool automatically.';$('#getTradeQuoteBtn').textContent=route==='jupiter'?'GET LIVE QUOTE':'BUILD TRADE TRANSACTION';if(!state.tradeQuote){$('#estimatedOutput').textContent='—';$('#executeSwapBtn').disabled=!state.walletAddress||!state.selected;$('#executeSwapBtn').textContent=!state.walletAddress?'CONNECT WALLET TO TRADE':!state.selected?'SELECT A TOKEN':route==='jupiter'?'GET LIVE QUOTE':'BUILD TRADE TRANSACTION'}}
function renderTradePanel(t){state.tradeQuote=null;$("#estimatedOutput").textContent="—";$("#tradeQuoteDetails").innerHTML="<span>Route</span><b>Not built</b><span>Output quote</span><b>Not available yet</b>";$("#outputAssetName").textContent=t?.symbol?"$"+t.symbol:"Select a token";$("#outputAssetHint").textContent=t?short(t.mint):"Choose from the launch feed";$("#outputAssetIcon").textContent=(t?.symbol||"S").slice(0,1).toUpperCase();$("#tradeAmount").value="";const fromPump=t?.sources?.has?.("PumpPortal")||t?.source==="Pump.fun";$("#tradeRoute").value=fromPump?(t?.migrated?"pump-amm":"pump"):"auto";syncTradeRoute();$("#executeSwapBtn").disabled=!state.walletAddress||!t;$("#executeSwapBtn").textContent=!state.walletAddress?"CONNECT WALLET TO TRADE":t?"BUILD TRADE TRANSACTION":"SELECT A TOKEN";if(state.tradeSide==="sell")setTradeSide("buy")}
function setTradeSide(side){state.tradeSide=side;state.tradeQuote=null;$$('[data-trade-side]').forEach(x=>x.classList.toggle('active',x.dataset.tradeSide===side));$('#inputAssetName').textContent=side==='buy'?'SOL':(state.tokens.get(state.selected)?.symbol||'TOKEN');$('#inputAssetHint').textContent=side==='buy'?'Solana':'Token balance';if(side==='sell'&&state.walletAddress&&state.selected){$('#inputAssetHint').textContent='Loading token balance…';getSellBalance(state.selected).then(v=>{if(state.tradeSide===side)$('#inputAssetHint').textContent=formatRaw(v.raw,v.decimals,6)+' available'}).catch(()=>{$('#inputAssetHint').textContent='Token balance unavailable'})}$('#outputAssetName').textContent=side==='buy'?(state.tokens.get(state.selected)?.symbol?'$'+state.tokens.get(state.selected).symbol:'Select a token'):'SOL';$('#outputAssetHint').textContent=side==='buy'?'Selected token':'Solana';$('#buyPresets').hidden=side!=='buy';$('#sellPresets').hidden=side!=='sell';$('#tradeAmount').placeholder=side==='buy'?'0.00 SOL':'0.00 tokens';$('#estimatedOutput').textContent='—';$('#executeSwapBtn').disabled=!state.walletAddress||!state.selected;$('#executeSwapBtn').textContent=state.walletAddress?'BUILD / REFRESH TRANSACTION':'CONNECT WALLET TO TRADE';syncTradeRoute()}
async function getTokenDecimals(mint){const r=await rpcScan('getTokenSupply',[mint,{commitment:'confirmed'}]);return Number(r.value.decimals)}
async function getSellBalance(mint){const r=await rpcScan('getTokenAccountsByOwner',[state.walletAddress,{mint},{encoding:'jsonParsed',commitment:'confirmed'}]);let raw=0n,decimals=null;for(const a of r.value||[]){const x=a.account?.data?.parsed?.info?.tokenAmount;if(x){raw+=BigInt(x.amount||'0');decimals=Number(x.decimals)}}return{raw:raw.toString(),decimals:decimals??await getTokenDecimals(mint)}}
async function buildJupiterOrder(){if(!state.selected)throw Error('Select a token from the launch feed first.');if(!state.walletAddress||!state.walletProvider)throw Error('Connect Phantom first.');if(!state.jupApiKey)throw Error('Add your Jupiter API key under Trading connection settings.');const t=state.tokens.get(state.selected);if(!t)throw Error('Selected token is no longer in the feed.');const rawAmount=Number($('#tradeAmount').value);if(!Number.isFinite(rawAmount)||rawAmount<=0)throw Error('Enter a positive trade amount.');let inputMint,outputMint,amount,decimalsOut;if(state.tradeSide==='buy'){inputMint=SOL_MINT;outputMint=t.mint;amount=toRaw($('#tradeAmount').value,9);const bal=await rpcScan('getBalance',[state.walletAddress,{commitment:'confirmed'}]);if(BigInt(bal.value||0)<BigInt(amount)+5000000n)throw Error('Insufficient SOL after reserving 0.005 SOL for network fees. Reduce the order size.');decimalsOut=await getTokenDecimals(t.mint)}else{inputMint=t.mint;outputMint=SOL_MINT;const d=await getSellBalance(t.mint);amount=toRaw($('#tradeAmount').value,d.decimals);if(BigInt(amount)>BigInt(d.raw))throw Error('Sell amount exceeds your current token balance.');decimalsOut=9}const u=new URL('https://api.jup.ag/swap/v2/order');u.search=new URLSearchParams({inputMint,outputMint,amount,taker:state.walletAddress}).toString();const r=await fetch(u,{headers:{'x-api-key':state.jupApiKey},signal:AbortSignal.timeout(18000)});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||j.errorMessage||'Jupiter order HTTP '+r.status);if(!j.outAmount)throw Error('Jupiter returned no output amount.');return{...j,inputMint,outputMint,amount,decimalsOut,token:t}}
async function buildPumpPortalTransaction(){if(!state.selected)throw Error('Select a token from the launch feed first.');if(!state.walletAddress||!state.walletProvider)throw Error('Connect Phantom first.');const t=state.tokens.get(state.selected);if(!t)throw Error('Selected token is no longer in the feed.');const amount=Number($('#tradeAmount').value),slippage=Number($('#tradeSlippage').value),priorityFee=Number($('#tradePriorityFee').value),pool=$('#tradeRoute').value;if(!Number.isFinite(amount)||amount<=0)throw Error('Enter a positive trade amount.');if(!Number.isFinite(slippage)||slippage<0.1||slippage>50)throw Error('Slippage must be between 0.1% and 50%.');if(!Number.isFinite(priorityFee)||priorityFee<0||priorityFee>1)throw Error('Priority fee must be between 0 and 1 SOL.');if(state.tradeSide==='buy'){const bal=await rpcScan('getBalance',[state.walletAddress,{commitment:'confirmed'}]),required=BigInt(toRaw(String(amount),9))+BigInt(toRaw(String(priorityFee),9))+3000000n;if(BigInt(bal.value||0)<required)throw Error('Insufficient SOL after reserving the priority fee and 0.003 SOL for network costs. Reduce the order size.')}if(state.tradeSide==='sell'){const d=await getSellBalance(t.mint),raw=toRaw($('#tradeAmount').value,d.decimals);if(BigInt(raw)>BigInt(d.raw))throw Error('Sell amount exceeds your current token balance.')}const body={publicKey:state.walletAddress,action:state.tradeSide,mint:t.mint,amount,denominatedInSol:state.tradeSide==='buy'?'true':'false',slippage,priorityFee,pool};const response=await fetch('https://pumpportal.fun/api/trade-local',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});if(!response.ok){const msg=await response.text().catch(()=>response.statusText);throw Error('PumpPortal transaction builder HTTP '+response.status+': '+msg.slice(0,220))}const bytes=new Uint8Array(await response.arrayBuffer());if(bytes.length<100)throw Error('PumpPortal returned an incomplete transaction payload.');return{provider:'pumpportal',transaction:b64FromBytes(bytes),pool,token:t,amount,slippage,priorityFee,action:state.tradeSide}}
async function executePumpPortalSwap(){if(state.tradeBusy)return;const b=$('#executeSwapBtn');state.tradeBusy=true;b.disabled=true;b.textContent='BUILDING FRESH TRANSACTION…';try{const q=await buildPumpPortalTransaction();const msg=q.action.toUpperCase()+' '+q.amount+' '+(q.action==='buy'?'SOL':'tokens')+' on '+q.pool+'. Maximum slippage '+q.slippage+'%. Priority fee '+q.priorityFee+' SOL. PumpPortal does not return an exact output quote; check the transaction details in Phantom before signing. Continue?';if(!confirm(msg))return;b.textContent='WAITING FOR PHANTOM…';const web3=await ensureSolanaWeb3(),bytes=Uint8Array.from(atob(q.transaction),c=>c.charCodeAt(0)),tx=web3.VersionedTransaction.deserialize(bytes);assertWalletSigner(tx);const signed=await state.walletProvider.signTransaction(tx);b.textContent='SUBMITTING TO SOLANA…';const signature=await rpcScan('sendTransaction',[b64FromBytes(signed.serialize()),{encoding:'base64',skipPreflight:false,preflightCommitment:'confirmed',maxRetries:3}]);let confirmed=false,chainError=null;for(let i=0;i<15;i++){try{const status=await rpcScan('getSignatureStatuses',[[signature],{searchTransactionHistory:true}]),item=status.value?.[0];if(item?.err){chainError=JSON.stringify(item.err);break}if(item&&['confirmed','finalized'].includes(item.confirmationStatus)){confirmed=true;break}}catch{}await new Promise(resolve=>setTimeout(resolve,1200))}if(chainError)throw Error('Transaction was submitted but chain execution failed: '+chainError);$('#tradeQuoteDetails').innerHTML='<span>Route</span><b>PumpPortal · '+esc(q.pool)+'</b><span>Transaction</span><b>'+(confirmed?'CONFIRMED':'SUBMITTED · CHECK STATUS')+'</b><span>Slippage</span><b>'+fmt(q.slippage,2)+'%</b><span>Priority fee</span><b>'+fmt(q.priorityFee,6)+' SOL</b>';$('#estimatedOutput').innerHTML='<a target="_blank" rel="noopener" href="https://solscan.io/tx/'+encodeURIComponent(signature)+'">VIEW TRANSACTION ↗</a>';toast(confirmed?'Swap confirmed':'Transaction submitted; confirmation pending');refreshWalletBalance();state.tradeQuote=null}catch(e){state.tradeQuote=null;toast(e.message||'PumpPortal trade failed');$('#tradeQuoteDetails').innerHTML='<span>Trade status</span><b>'+esc(e.message||'Failed')+'</b>'}finally{state.tradeBusy=false;b.disabled=!state.walletAddress||!state.selected;b.textContent=state.walletAddress?'BUILD / REFRESH TRANSACTION':'CONNECT WALLET TO TRADE';syncTradeRoute()}}
function renderJupiterQuote(q){
 const impact=q.priceImpact!=null?Number(q.priceImpact):q.priceImpactPct!=null?Number(q.priceImpactPct)*100:null;
 const min=q.otherAmountThreshold?formatRaw(q.otherAmountThreshold,q.decimalsOut,6):'Unknown';
 const feePct=q.feeBps==null?null:Number(q.feeBps)/100,fee=q.feeBps==null?'Unknown':feePct.toFixed(2)+'% total',feeTone=feePct==null?'unknown':feePct>=2?'bad':feePct>=1?'warn':'good';
 const platform=q.platformFee?.feeBps==null?'Not itemised':(Number(q.platformFee.feeBps)/100).toFixed(2)+'% platform';
 const priority=q.prioritizationFeeLamports==null?'Unknown':(Number(q.prioritizationFeeLamports)/1e9).toFixed(6)+' SOL';
 const rent=q.rentFeeLamports==null?'Unknown':(Number(q.rentFeeLamports)/1e9).toFixed(6)+' SOL';
 $('#tradeQuoteDetails').innerHTML='<span>Best route</span><b>'+esc(q.router||'Jupiter')+'</b><span>Estimated output</span><b>'+esc(formatRaw(q.outAmount,q.decimalsOut,6))+'</b><span>Minimum output</span><b>'+esc(min)+'</b><span>Price impact</span><b class="'+(impact==null?'':Math.abs(impact)>5?'bad':Math.abs(impact)>1?'warn':'good')+'">'+(impact==null?'Unknown':fmt(impact,3)+'%')+'</b><span>Total fee rate</span><b>'+esc(fee)+'</b><span>Platform fee</span><b>'+esc(platform)+'</b><span>Priority fee estimate</span><b>'+esc(priority)+'</b><span>Rent estimate</span><b>'+esc(rent)+'</b><span>Quote mode</span><b>'+esc(q.mode||'—')+'</b>';
 return {impact,fee,min};
}
async function getTradeQuote(){
 const b=$('#getTradeQuoteBtn');b.disabled=true;b.textContent='BUILDING…';
 try{if($('#tradeRoute').value!=='jupiter'){const q=await buildPumpPortalTransaction();state.tradeQuote=q;$('#estimatedOutput').textContent='No exact quote';$('#tradeQuoteDetails').innerHTML='<span>Execution provider</span><b>PumpPortal</b><span>Pool route</span><b>'+esc(q.pool)+'</b><span>Transaction</span><b>Unsigned · ready for Phantom</b><span>Slippage ceiling</span><b>'+fmt(q.slippage,2)+'%</b><span>Priority fee</span><b>'+fmt(q.priorityFee,6)+' SOL</b><span>Expected output</span><b>Not quoted by provider</b>';$('#executeSwapBtn').disabled=false;$('#executeSwapBtn').textContent='SIGN & EXECUTE';toast('Unsigned transaction built. No output quote was supplied.')}else{const q=await buildJupiterOrder();state.tradeQuote=q;$('#estimatedOutput').textContent=formatRaw(q.outAmount,q.decimalsOut,6);renderJupiterQuote(q);if(!q.transaction){$('#executeSwapBtn').disabled=true;$('#executeSwapBtn').textContent='NO EXECUTABLE ROUTE';throw Error(q.errorMessage||'Quote available but Jupiter could not build a transaction.')}$('#executeSwapBtn').disabled=false;$('#executeSwapBtn').textContent='REVIEW & SWAP';toast('Live Jupiter quote ready')}}
 catch(e){state.tradeQuote=null;$('#tradeQuoteDetails').innerHTML='<span>Build status</span><b>'+esc(e.message)+'</b>';toast(e.message)}
 finally{b.disabled=false;syncTradeRoute()}
}
async function executeJupiterSwap(){if(state.tradeBusy)return;const b=$('#executeSwapBtn');state.tradeBusy=true;b.disabled=true;b.textContent='REFRESHING ORDER…';try{const q=await buildJupiterOrder();if(!q.transaction)throw Error(q.errorMessage||'Jupiter did not return an executable transaction.');const out=formatRaw(q.outAmount,q.decimalsOut,6),unit=state.tradeSide==='buy'?(q.token.symbol||'tokens'):'SOL',direction=state.tradeSide.toUpperCase();state.tradeQuote=q;$('#estimatedOutput').textContent=out;const quoteMeta=renderJupiterQuote(q);const impactText=quoteMeta.impact==null?'impact unknown':fmt(quoteMeta.impact,3)+'% price impact';const impactWarning=quoteMeta.impact!=null&&Math.abs(quoteMeta.impact)>=5?'WARNING: high price impact. ':'';const ok=confirm(impactWarning+direction+' '+$('#tradeAmount').value+' '+(state.tradeSide==='buy'?'SOL':'tokens')+' for approximately '+out+' '+unit+' via '+(q.router||'Jupiter')+'. '+impactText+'. Total fee '+quoteMeta.fee+'. Minimum output '+quoteMeta.min+'. Phantom will show the transaction for final review.');if(!ok)return;b.textContent='WAITING FOR PHANTOM…';const web3=await ensureSolanaWeb3();const bytes=Uint8Array.from(atob(q.transaction),c=>c.charCodeAt(0));const tx=web3.VersionedTransaction.deserialize(bytes);assertWalletSigner(tx);const signed=await state.walletProvider.signTransaction(tx);const signedTransaction=b64FromBytes(signed.serialize());b.textContent='SUBMITTING TO JUPITER…';const r=await fetch('https://api.jup.ag/swap/v2/execute',{method:'POST',headers:{'content-type':'application/json','x-api-key':state.jupApiKey},body:JSON.stringify({signedTransaction,requestId:q.requestId,lastValidBlockHeight:q.lastValidBlockHeight}),signal:AbortSignal.timeout(60000)});const result=await r.json().catch(()=>({}));if(!r.ok)throw Error(result.error||'Jupiter execute HTTP '+r.status);if(result.status!=='Success')throw Error(result.error||'Swap failed with code '+result.code+(result.signature?' · '+result.signature:''));$('#tradeQuoteDetails').innerHTML='<span>Transaction</span><b>CONFIRMED</b><span>Actual input</span><b>'+esc(formatRaw(result.totalInputAmount,state.tradeSide==='buy'?9:(await getTokenDecimals(q.token.mint)),6))+'</b><span>Actual output</span><b>'+esc(formatRaw(result.totalOutputAmount,q.decimalsOut,6))+'</b>';toast('Swap confirmed');refreshWalletBalance();const link='https://solscan.io/tx/'+result.signature;$('#estimatedOutput').innerHTML='<a target="_blank" rel="noopener" href="'+esc(link)+'">VIEW TX ↗</a>';state.tradeQuote=null}catch(e){state.tradeQuote=null;toast(e.message||'Swap failed');$('#tradeQuoteDetails').innerHTML='<span>Swap status</span><b>'+esc(e.message||'Failed')+'</b>'}finally{state.tradeBusy=false;b.disabled=!state.walletAddress||!state.selected;syncTradeRoute()}}
function updateMiniPulse(){const n=$('#metricDiscovered')?.textContent||'—';$('#miniPulseCount').textContent=n;$('#miniPulseLabel').textContent=$('#pulseLabel')?.textContent||'Collecting';$('#miniTheme').textContent=$('#metricNarrative')?.textContent||'—'}
function syncFreeTradeStatus(){const stream=window.POKOBOT_FREE_STREAM?.status,el=$('#freeStreamStatus');if(!el||!stream?.connected)return;el.textContent='FREE STREAM CONNECTED · '+stream.subscriptions+'/'+stream.addresses.length+' pool/token feeds · confirmed transactions';el.dataset.state='good'}const priorRender=render;render=function(){priorRender();updateMiniPulse();if(state.selected)renderCoinBrief(state.tokens.get(state.selected));syncFreeTradeStatus()};setInterval(syncFreeTradeStatus,1000);
const tradeCard=$('.trade-sidebar > .trade-card'),tradeHome=$('.trade-sidebar'),tradeAnchor=document.createComment('trade-panel-anchor');if(tradeCard&&tradeHome)tradeHome.insertBefore(tradeAnchor,tradeCard);function restoreTradeCard(){if(tradeCard&&tradeAnchor.parentNode)tradeAnchor.parentNode.insertBefore(tradeCard,tradeAnchor.nextSibling)}function dockTradeCard(){const target=$('#drawerContent');if(tradeCard&&target&&tradeCard.parentNode!==target)target.prepend(tradeCard)}const priorOpenDrawer=openDrawer;openDrawer=function(mint){priorOpenDrawer(mint);renderTradePanel(state.tokens.get(mint));dockTradeCard();const content=$('#drawerContent'),trade=content.querySelector(':scope > .trade-card'),hero=content.querySelector(':scope > .drawer-hero'),actions=content.querySelector(':scope > .drawer-actions'),metrics=content.querySelector(':scope > .detail-grid'),sections=[...content.querySelectorAll(':scope > .detail-section')],holder=content.querySelector(':scope > #holderPanel'),chart=sections.find(x=>x.querySelector('.chart-heading')),narrative=sections.find(x=>x.textContent.includes('Narrative identity & acceleration')),flow=sections.find(x=>x.querySelector('#buyerRows')),creator=sections.find(x=>x.textContent.includes('Creator investigator')),callouts=sections.find(x=>x.textContent.includes('Official Pump.fun callouts')),risk=sections.find(x=>x.textContent.includes('On-chain risk gate')),rug=sections.find(x=>x.textContent.includes('RugCheck independent report')),exit=sections.find(x=>x.textContent.includes('Exit reality')),source=sections.find(x=>x.textContent.includes('Source evidence'));if(trade&&hero&&metrics&&chart&&!content.querySelector('.pf-coin-page')){const page=document.createElement('div'),head=document.createElement('section'),market=document.createElement('div'),main=document.createElement('div'),side=document.createElement('aside'),lower=document.createElement('section'),tabs=document.createElement('nav'),panels=document.createElement('div');page.className='pf-coin-page';head.className='pf-coin-head';market.className='pf-market-layout';main.className='pf-market-main';side.className='pf-market-side';lower.className='pf-coin-lower';tabs.className='pf-coin-tabs';panels.className='pf-coin-panels';head.append(hero);if(actions)head.append(actions);head.append(metrics);const brief=document.createElement('section');brief.className='pf-coin-brief';brief.innerHTML='<div class="pf-brief-heading"><span>POKOBOT SCOUT INTEL</span><small>LIVE EVIDENCE · PER COIN</small></div><div id="coinBriefBody"></div><div id="forensicBrief" class="pf-coin-brief"></div><div class="pf-ai-brief" id="coinAiBrief"><b>AI COIN ANALYSIS</b><p>Connecting to the free Workers AI endpoint when configured…</p></div><div class="pf-social-brief"><b>X / SOCIAL INTELLIGENCE</b><span id="coinSocialBrief">Checking available social evidence…</span><button type="button" id="coinXScan">SCAN X · OPTIONAL</button></div>';const xSearch=document.createElement('a');const selectedCoin=state.tokens.get(mint)||{};const searchTerms=[mint];if(selectedCoin.symbol)searchTerms.push(String.fromCharCode(36)+selectedCoin.symbol);if(selectedCoin.name)searchTerms.push(selectedCoin.name);xSearch.href='https://x.com/search?q='+encodeURIComponent(searchTerms.join(' OR '));xSearch.target='_blank';xSearch.rel='noopener';xSearch.className='pf-x-search-link';xSearch.textContent='OPEN X SEARCH ↗';brief.querySelector('.pf-social-brief')?.append(xSearch);const aiRefresh=document.createElement('button');aiRefresh.type='button';aiRefresh.id='coinAiRefresh';aiRefresh.textContent='REFRESH AI';aiRefresh.className='pf-ai-refresh';brief.querySelector('.pf-ai-brief')?.append(aiRefresh);aiRefresh.addEventListener('click',()=>runCoinAI(mint,true));main.append(chart);const zoom=document.createElement('div');zoom.className='chart-zoom-tools';zoom.innerHTML='<span>CHART ZOOM</span><button type="button" data-chart-zoom="out" aria-label="Zoom out">−</button><button type="button" data-chart-zoom="in" aria-label="Zoom in">+</button><button type="button" data-chart-zoom="fit">FIT</button><button type="button" data-chart-zoom="reset">RESET</button>';chart.querySelector('.chart-heading')?.after(zoom);side.append(trade);market.append(main,side);const groups=[['Trades',flow],['Holders',holder],['About',narrative,source],['Scout Intel',brief]];groups.forEach((g,index)=>{const b=document.createElement('button');b.type='button';b.textContent=g[0];b.className=index===0?'active':'';b.dataset.pfTab=g[0];tabs.append(b);const panel=document.createElement('div');panel.className='pf-tab-panel'+(index===0?' active':'');panel.dataset.pfPanel=g[0];g.slice(1).filter(Boolean).forEach(node=>panel.append(node));if(g[0]==='Scout Intel'){const subnav=document.createElement('nav');subnav.className='pf-intel-tabs';subnav.setAttribute('aria-label','Scout Intel sections');const subpanels=document.createElement('div');subpanels.className='pf-intel-panels';const subgroups=[['Overview',[brief]],['Wallets & Creator',[creator,callouts]],['Risk & Exit',[risk,rug,exit]]];subgroups.forEach((sg,si)=>{const sb=document.createElement('button');sb.type='button';sb.textContent=sg[0];sb.className=si===0?'active':'';sb.dataset.pfIntelTab=sg[0];subnav.append(sb);const sp=document.createElement('div');sp.className='pf-intel-panel'+(si===0?' active':'');sp.dataset.pfIntelPanel=sg[0];sg[1].filter(Boolean).forEach(node=>sp.append(node));subpanels.append(sp)});subnav.addEventListener('click',e=>{const sb=e.target.closest('[data-pf-intel-tab]');if(!sb)return;subnav.querySelectorAll('button').forEach(x=>x.classList.toggle('active',x===sb));subpanels.querySelectorAll('.pf-intel-panel').forEach(x=>x.classList.toggle('active',x.dataset.pfIntelPanel===sb.dataset.pfIntelTab))});panel.append(subnav,subpanels)}panels.append(panel)});tabs.addEventListener('click',e=>{const b=e.target.closest('[data-pf-tab]');if(!b)return;tabs.querySelectorAll('button').forEach(x=>x.classList.toggle('active',x===b));panels.querySelectorAll('.pf-tab-panel').forEach(x=>x.classList.toggle('active',x.dataset.pfPanel===b.dataset.pfTab))});lower.append(tabs,panels);page.append(head,market,lower);content.replaceChildren(page);renderCoinBrief(state.tokens.get(mint))}$('#tokenDrawer').querySelector('.mobile-detail-cta')?.remove();$('#cmdExitPrefill')?.addEventListener('click',restoreTradeCard);$('#coinXScan')?.addEventListener('click',()=>{if(workerBase()){scanXIntel(mint)}else{const social=$('#coinSocialBrief');if(social)social.textContent='No X API Worker connected. Open the public X search link below; automatic tweet retrieval requires an X API connection.';const box=$('#xIntelResult');if(box)box.innerHTML='<a target="_blank" rel="noopener" href="https://x.com/search?q='+encodeURIComponent(mint)+'">SEARCH THIS MINT ON X ↗</a>'}});runCoinAI(mint);const social=$('#coinSocialBrief');if(social)social.textContent=workerBase()?'X search is separate and manual. Scanning posts uses your configured X API credentials and may incur provider charges.':'Free mode: live token/market/on-chain synthesis is active. Open the public X search for this mint; automated tweet retrieval is not a free public API.'};$('#closeDrawer').addEventListener('click',restoreTradeCard);$('#drawerBackdrop').addEventListener('click',restoreTradeCard);
$('#walletConnectBtn').addEventListener('click',connectPhantom);$('#walletDisconnectBtn').addEventListener('click',disconnectPhantom);$('#saveJupKey').addEventListener('click',()=>{const k=$('#jupApiKey').value.trim();if(!k){$('#jupKeyStatus').textContent='Paste a Jupiter API key first.';return}state.jupApiKey=k;sessionStorage.setItem('ss_jup_api_key',k);$('#jupKeyStatus').textContent='Saved for this browser session.';toast('Jupiter key saved for this session')});
$('#jupApiKey').value=state.jupApiKey;$('#jupKeyStatus').textContent=state.jupApiKey?'Session key loaded.':'Required only for Jupiter route.';$('#tradeRoute').addEventListener('change',()=>{state.tradeQuote=null;syncTradeRoute();$('#executeSwapBtn').disabled=!state.walletAddress||!state.selected});$('#tradeAmount').addEventListener('input',()=>{state.tradeQuote=null;syncTradeRoute()});$('#tradeSlippage').addEventListener('input',()=>{state.tradeQuote=null;syncTradeRoute()});$('#tradePriorityFee').addEventListener('input',()=>{state.tradeQuote=null;syncTradeRoute()});syncTradeRoute();
$$('[data-trade-side]').forEach(x=>x.addEventListener('click',()=>setTradeSide(x.dataset.tradeSide)));
$$('[data-buy-amount]').forEach(x=>x.addEventListener('click',()=>{$('#tradeAmount').value=x.dataset.buyAmount;setTradeSide('buy')}));
$$('[data-sell-percent]').forEach(x=>x.addEventListener('click',async()=>{try{if(!state.walletAddress||!state.selected)throw Error('Connect Phantom and select a token first.');const d=await getSellBalance(state.selected),v=Number(d.raw)*Number(x.dataset.sellPercent)/100/10**d.decimals;$('#tradeAmount').value=Number(v.toFixed(Math.min(8,d.decimals)));setTradeSide('sell')}catch(e){toast(e.message)}}));
$('#getTradeQuoteBtn').addEventListener('click',getTradeQuote);$('#executeSwapBtn').addEventListener('click',()=>{if(!state.walletAddress){connectPhantom();return}if(!state.tradeQuote){getTradeQuote();return}if($('#tradeRoute').value==='jupiter')executeJupiterSwap();else executePumpPortalSwap()});

render();connectPump();pollPools();setInterval(pollPools,60000);setInterval(()=>{if(state.tokens.size)render()},30000);setInterval(()=>{for(const t of state.tokens.values())if(state.selected===t.mint||state.watch.has(t.mint))enrichDex(t)},60000);
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));


// TradingView Lightweight Charts: minute OHLC history plus one-second
// OHLC bars built only from actual PumpPortal trade events (never synthetic prices).
state.liveChartTicks = state.liveChartTicks || new Map();
state.liveChartApi = null;
state.liveChartSeries = null;
state.liveChartMint = null;
state.liveChartHost = null;
state.liveChartUnit = null;
state.liveChartCandle = null;
function ensureLiveChart(){
  const host=$('#priceChart');
  const lib=window.LightweightCharts;
  if(!host||!lib?.createChart||!lib?.CandlestickSeries)return false;
  if(state.liveChartMint===state.selected&&state.liveChartHost===host&&state.liveChartApi)return true;
  try{state.liveChartApi?.remove()}catch{}
  state.liveChartApi=lib.createChart(host,{
    width:host.clientWidth||520,height:host.clientHeight||155,
    layout:{background:{type:'solid',color:'#0b1012'},textColor:'#93a19a',fontFamily:'DM Mono, monospace'},
    grid:{vertLines:{color:'#1c2628'},horzLines:{color:'#1c2628'}},
    rightPriceScale:{borderColor:'#344039'},timeScale:{borderColor:'#344039',timeVisible:true,secondsVisible:true},
    crosshair:{mode:0},handleScroll:{mouseWheel:true,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:true},handleScale:{mouseWheel:true,pinch:true,axisPressedMouseMove:true,axisDoubleClickReset:true},
    attributionLogo:true
  });
  state.liveChartSeries=state.liveChartApi.addSeries(lib.CandlestickSeries,{
    upColor:'#6ed69b',downColor:'#fa7777',borderUpColor:'#6ed69b',borderDownColor:'#fa7777',
    wickUpColor:'#6ed69b',wickDownColor:'#fa7777',priceLineVisible:true
  });
  state.liveChartMint=state.selected;state.liveChartHost=host;state.liveChartCandle=null;
  if(typeof ResizeObserver!=='undefined'){
    state.liveChartResize?.disconnect();
    state.liveChartResize=new ResizeObserver(entries=>{const e=entries[0];if(e&&state.liveChartApi)state.liveChartApi.applyOptions({width:Math.max(1,Math.floor(e.contentRect.width)),height:Math.max(1,Math.floor(e.contentRect.height))})});
    state.liveChartResize.observe(host);
  }
  return true;
}
function drawChart(host,rows){
  if(!ensureLiveChart())return false;
  const data=rows.map(r=>({time:Number(r[0]),open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4])}))
    .filter(x=>Number.isFinite(x.time)&&[x.open,x.high,x.low,x.close].every(Number.isFinite))
    .sort((x,y)=>x.time-y.time);
  if(!data.length)return false;
  state.liveChartSeries.setData(data);
  state.liveChartApi.timeScale().fitContent();
  state.liveChartUnit='USD';return true;
}
function pushLiveChartTick(d){
  if(!state.selected||(d.mint||d.tokenAddress)!==state.selected)return;
  const tokenAmount=Number(d.tokenAmount),solAmount=Number(d.solAmount);
  if(!(tokenAmount>0&&solAmount>0))return;
  const price=solAmount/tokenAmount;
  if(!Number.isFinite(price)||price<=0||!ensureLiveChart())return;
  if(state.liveChartUnit!=='SOL/token'){
    state.liveChartSeries.setData([]);
    state.liveChartUnit='SOL/token';state.liveChartCandle=null;
  }
  const second=Math.floor(Date.now()/1000),old=state.liveChartCandle;
  if(old&&second<old.time)return;
  const candle=old&&second===old.time
    ?{...old,high:Math.max(old.high,price),low:Math.min(old.low,price),close:price}
    :{time:second,open:price,high:price,low:price,close:price};
  state.liveChartCandle=candle;
  try{state.liveChartSeries.update(candle);state.liveChartApi.timeScale().scrollToRealTime()}catch{}
  const status=$('#chartStatus');
  if(status)status.textContent='LIVE · 1-SECOND TRADE CANDLES · SOL/token · updated from confirmed on-chain balance deltas via free public RPC. Historical USD candles are replaced when live ticks begin.';
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-chart-zoom]');if(!b||!state.liveChartApi)return;const scale=state.liveChartApi.timeScale(),range=scale.getVisibleLogicalRange();if(b.dataset.chartZoom==='fit'){scale.fitContent();return}if(b.dataset.chartZoom==='reset'){scale.fitContent();try{state.liveChartApi.priceScale('right').applyOptions({autoScale:true})}catch{}return}if(!range)return;const center=(range.from+range.to)/2,width=Math.max(5,range.to-range.from),factor=b.dataset.chartZoom==='in'?.72:1.38,next=width*factor;scale.setVisibleLogicalRange({from:center-next/2,to:center+next/2})});
state.chartRange=state.chartRange||'1m';
state.chartRequestId=state.chartRequestId||0;
state.chartCache=state.chartCache||new Map();
const CHART_RANGES={'1m':{timeframe:'minute',aggregate:1,label:'1-minute'},'5m':{timeframe:'minute',aggregate:5,label:'5-minute'},'15m':{timeframe:'minute',aggregate:15,label:'15-minute'},'1h':{timeframe:'hour',aggregate:1,label:'1-hour'},'4h':{timeframe:'hour',aggregate:4,label:'4-hour'},'1d':{timeframe:'day',aggregate:1,label:'daily'}};
function setChartRange(range){if(range!=='1s'&&!CHART_RANGES[range])return;state.chartRange=range;document.querySelectorAll('[data-chart-range]').forEach(b=>{const active=b.dataset.chartRange===range;b.classList.toggle('active',active);b.setAttribute('aria-pressed',active?'true':'false')});const t=state.tokens.get(state.selected);if(t)loadChart(t,range)}
document.addEventListener('click',e=>{const b=e.target.closest('[data-chart-range]');if(b){e.preventDefault();setChartRange(b.dataset.chartRange)}});
function pushLiveChartTick(d){
 if(state.chartRange!=='1s'||!state.selected||(d.mint||d.tokenAddress)!==state.selected)return;
 const tokenAmount=Number(d.tokenAmount),solAmount=Number(d.solAmount);if(!(tokenAmount>0&&solAmount>0))return;
 const price=solAmount/tokenAmount;if(!Number.isFinite(price)||price<=0||!ensureLiveChart())return;
 if(state.liveChartUnit!=='SOL/token'){state.liveChartSeries.setData([]);state.liveChartUnit='SOL/token';state.liveChartCandle=null}
 const second=Math.floor(Date.now()/1000),old=state.liveChartCandle;if(old&&second<old.time)return;
 const candle=old&&second===old.time?{...old,high:Math.max(old.high,price),low:Math.min(old.low,price),close:price}:{time:second,open:price,high:price,low:price,close:price};
 state.liveChartCandle=candle;try{state.liveChartSeries.update(candle);state.liveChartApi.timeScale().scrollToRealTime()}catch{}
 const status=$('#chartStatus');if(status)status.textContent='LIVE · 1-SECOND TRADE CANDLES · SOL/token · sourced only from confirmed on-chain balance deltas via free public RPC.';
}
async function loadChart(t,range=state.chartRange||'1m'){
 const status=$('#chartStatus');if(!ensureLiveChart()){if(status)status.textContent='Chart library unavailable. Refresh the page to retry the TradingView chart library.';return}
 const requestId=++state.chartRequestId;state.liveChartCandle=null;
 if(range==='1s'){state.liveChartUnit='SOL/token';state.liveChartSeries.setData([]);if(status)status.textContent='Waiting for free confirmed Pump.fun / PumpSwap trade events over public Solana RPC. No synthetic ticks are generated.';return}
 const spec=CHART_RANGES[range];if(!spec){if(status)status.textContent='Unsupported chart timeframe.';return}
 state.liveChartUnit='USD';if(!t.pool){if(status)status.textContent='No indexed pool history is available for this token. Live 1-second candles require the metered trade stream.';return}
 const cacheKey=t.pool+':'+range,cached=state.chartCache.get(cacheKey);
 if(cached&&Date.now()-cached.time<60000){if(requestId!==state.chartRequestId||state.selected!==t.mint)return;if(drawChart($('#priceChart'),cached.rows)&&status)status.textContent='GeckoTerminal · '+spec.label+' USD history · cached for responsiveness. Live 1s trades are available in the 1s view.';return}
 try{const url=ENDPOINTS.gecko+'/networks/solana/pools/'+encodeURIComponent(t.pool)+'/ohlcv/'+spec.timeframe+'?aggregate='+spec.aggregate+'&limit=120&currency=usd&token=base';const r=await fetch(url,{headers:{accept:'application/json;version=20230203'},signal:AbortSignal.timeout(9000)});if(!r.ok)throw Error('Candle endpoint '+r.status);const j=await r.json(),rows=j.data?.attributes?.ohlcv_list||[];if(requestId!==state.chartRequestId||state.selected!==t.mint)return;if(!drawChart($('#priceChart'),rows))throw Error('No valid OHLC candles returned');state.chartCache.set(cacheKey,{time:Date.now(),rows});if(state.chartCache.size>30)state.chartCache.delete(state.chartCache.keys().next().value);if(status)status.textContent='GeckoTerminal · '+spec.label+' USD candles. Live 1-second trade candles are a separate view and require the metered stream.'}
 catch(e){if(requestId===state.chartRequestId&&status)status.textContent='Historical '+spec.label+' chart unavailable: '+e.message+'. Try another interval or retry later.'}
}
setInterval(()=>{for(const t of [...state.tokens.values()].filter(x=>x.uri&&!x.metadataLoaded&&!x.metadataBusy&&Date.now()>=(x.metadataRetryAt||0)).slice(0,5))loadMetadata(t);if(!state.selected||!document.body.classList.contains('drawer-open')||state.chartRange!=='1s')return;const s=$('#chartStatus'),c=state.liveChartCandle;if(c&&s)s.textContent='LIVE · 1-SECOND TRADE CANDLES · SOL/token · last event '+Math.max(0,Math.floor(Date.now()-c.time*1000))+'ms ago.'},1000);


/* v27 fast market-data pipeline: GeckoTerminal batched token lookups (up to 30 mints/request). */
state.dexBatchQueue=state.dexBatchQueue||new Map();
state.dexBatchTimer=state.dexBatchTimer||null;
state.dexBatchRunning=state.dexBatchRunning||false;
state.dexNextRequestAt=state.dexNextRequestAt||0;
state.dexBatchStats=state.dexBatchStats||{requests:0,tokens:0,lastMs:0};
function dexPairForMint(pairs,mint){return(pairs||[]).filter(p=>p?.chainId==='solana'&&(p.baseToken?.address===mint||p.quoteToken?.address===mint)).sort((a,b)=>(Number(b.liquidity?.usd)||0)-(Number(a.liquidity?.usd)||0))[0]||null}
function applyDexPair(t,p){
 if(!t||!p)return false;
 const tokenMeta=[p.baseToken,p.quoteToken].find(x=>x?.address===t.mint);
 if(tokenMeta){if(tokenMeta.name)t.name=tokenMeta.name;if(tokenMeta.symbol)t.symbol=tokenMeta.symbol}
 const numeric=(v)=>v==null||v===''||!Number.isFinite(Number(v))?null:Number(v);
 const price=numeric(p.priceUsd),fdv=numeric(p.fdv)??numeric(p.marketCap),liq=numeric(p.liquidity?.usd),v24=numeric(p.volume?.h24),v1=numeric(p.volume?.h1),buys=numeric(p.txns?.h1?.buys),sells=numeric(p.txns?.h1?.sells),change=numeric(p.priceChange?.h1);
 if(price!==null)t.price=price;if(fdv!==null)t.fdv=fdv;if(liq!==null)t.liquidity=liq;if(v24!==null)t.volume24=v24;if(v1!==null)t.volume1h=v1;if(buys!==null)t.buys1h=buys;if(sells!==null)t.sells1h=sells;if(change!==null)t.priceChange1h=change;
 const image=imageValue(p.info?.imageUrl)||imageValue(p.info?.header);if(image)t.image=image;
 t.twitter=t.twitter||p.info?.socials?.find(x=>x.type==='twitter')?.url||null;t.website=t.website||p.info?.websites?.[0]?.url||null;
 t.pool=p.pairAddress||t.pool;if(state.selected===t.mint&&window.POKOBOT_FREE_STREAM)window.POKOBOT_FREE_STREAM.start(t.mint,t.pool||null);t.dex=p.dexId||t.dex;const dexKey=String(p.dexId||'').toLowerCase().replace(/[^a-z0-9]/g,'');const launchpadMap=[['pumpfun','pumpfun','Pump.fun'],['pumpswap','pumpfun','Pump.fun'],['raydiumlaunchlab','raydium_launchlab','Raydium LaunchLab'],['meteoradbc','meteora_dbc','Meteora DBC'],['letsbonk','letsbonk','LetsBonk'],['moonshot','moonshot','Moonshot'],['boop','boop','Boop.fun'],['moonit','moonit','Moonit'],['wavebreak','orca_wavebreak','Orca Wavebreak'],['heaven','heaven','Heaven'],['virtuals','virtuals','Virtuals'],['bags','bags','Bags'],['believe','believe','Believe'],['juppad','juppad','Juppad'],['jupiterstudio','jupiter_studio','Jupiter Studio'],['tokenmill','token_mill','Token Mill']];const launchpadMatch=launchpadMap.find(([needle])=>dexKey.includes(needle));if(launchpadMatch){t.launchpadKey=launchpadMatch[1];t.launchpad=launchpadMatch[2]}t.url=p.url||t.url;
 const created=numeric(p.pairCreatedAt);if(created!==null)t.pairCreatedAt=created;
 t.liquiditySnapshots=t.liquiditySnapshots||[];if(liq!==null&&liq>0){const last=t.liquiditySnapshots[t.liquiditySnapshots.length-1];if(!last||Date.now()-last.time>=15000)t.liquiditySnapshots.push({time:Date.now(),value:liq});t.liquiditySnapshots=t.liquiditySnapshots.filter(x=>Date.now()-x.time<3600000).slice(-24)}
 t.dexChecked=true;t.dexUpdatedAt=Date.now();t.dexRetryAt=0;t.sources.add('GeckoTerminal');return true;
}
function scheduleDexBatch(){
 state.dexBatchQueue=state.dexBatchQueue||new Map();
 if(state.dexBatchTimer||state.dexBatchRunning||!state.dexBatchQueue.size)return;
 const wait=Math.max(120,state.dexNextRequestAt-Date.now());
 state.dexBatchTimer=setTimeout(()=>{state.dexBatchTimer=null;flushDexBatch()},wait);
}
function enrichDex(t,options={}){
 state.dexBatchQueue=state.dexBatchQueue||new Map();
 if(!t?.mint)return Promise.resolve(null);
 const ttl=state.selected===t.mint||state.watch.has(t.mint)?60000:120000;
 if(!options.force&&t.dexUpdatedAt&&Date.now()-t.dexUpdatedAt<ttl)return Promise.resolve(t);
 if(state.dexBusy.has(t.mint))return state.dexBatchQueue.get(t.mint)?.promise||Promise.resolve(t);
 let resolve;const promise=new Promise(r=>resolve=r);
 state.dexBusy.add(t.mint);state.dexBatchQueue.set(t.mint,{token:t,resolve,promise,queuedAt:Date.now()});
 scheduleDexBatch();return promise;
}
/* Legacy batch adapter retired. */

/* Race public metadata gateways instead of serially waiting on each timeout. */
async function loadMetadata(t){
 if(!t?.uri||t.metadataLoaded||t.metadataBusy||Date.now()<(t.metadataRetryAt||0))return;
 t.metadataBusy=true;
 try{
  const urls=imageCandidates(t.uri);const candidates=urls.length?urls:[fastAssetUrl(t.uri)].filter(Boolean);
  if(!candidates.length)throw Error('Unsupported metadata URI');
  const j=await Promise.any(candidates.map(async url=>{const r=await fetch(url,{signal:AbortSignal.timeout(4500)});if(!r.ok)throw Error('Metadata HTTP '+r.status);return r.json()}));
  t.name=t.name||j.name;t.symbol=t.symbol||j.symbol;t.description=j.description||j.descriptionText||t.description||'';
  const file=j.properties?.files?.find(x=>String(x.type||'').startsWith('image/'))?.uri;
  t.image=t.image||imageValue(j.image)||imageValue(j.imageUrl)||imageValue(j.logo)||imageValue(file)||imageValue(j.animation_url)||null;
  t.metadataLoaded=true;t.metadataRetryAt=0;t.theme=narrative(t);
  const observed=state.narrativeEvents?.find(x=>x.mint===t.mint);if(observed)observed.name=t.theme.name;
  render();
 }catch(e){t.metadataLoaded=false;t.metadataRetryAt=Date.now()+20000;t.metadataError=String(e.message||e)}
 finally{t.metadataBusy=false}
}

setInterval(()=>{const now=Date.now(),tokens=[...state.tokens.values()].filter(t=>!state.dexBusy.has(t.mint)&&(!t.dexUpdatedAt||now-t.dexUpdatedAt>=((state.selected===t.mint||state.watch.has(t.mint))?60000:120000)));tokens.sort((a,b)=>((b.mint===state.selected?1:0)+(state.watch.has(b.mint)?1:0))-((a.mint===state.selected?1:0)+(state.watch.has(a.mint)?1:0))||tokenSortCompare(a,b));tokens.slice(0,30).forEach(t=>enrichDex(t))},10000);

/* Coalesce profile fallback lookups into one batch; keep profile artwork even before a pool appears. */
/* Legacy token-profile fallback retired. */


// TradingView Lightweight Charts: minute OHLC history plus one-second
// OHLC bars built only from actual PumpPortal trade events (never synthetic prices).
state.liveChartTicks = state.liveChartTicks || new Map();
state.liveChartApi = null;
state.liveChartSeries = null;
state.liveChartMint = null;
state.liveChartHost = null;
state.liveChartUnit = null;
state.liveChartCandle = null;
function ensureLiveChart(){
  const host=$('#priceChart');
  const lib=window.LightweightCharts;
  if(!host||!lib?.createChart||!lib?.CandlestickSeries)return false;
  if(state.liveChartMint===state.selected&&state.liveChartHost===host&&state.liveChartApi)return true;
  try{state.liveChartApi?.remove()}catch{}
  state.liveChartApi=lib.createChart(host,{
    width:host.clientWidth||520,height:host.clientHeight||155,
    layout:{background:{type:'solid',color:'#0b1012'},textColor:'#93a19a',fontFamily:'DM Mono, monospace'},
    grid:{vertLines:{color:'#1c2628'},horzLines:{color:'#1c2628'}},
    rightPriceScale:{borderColor:'#344039'},timeScale:{borderColor:'#344039',timeVisible:true,secondsVisible:true},
    crosshair:{mode:0},handleScroll:{mouseWheel:true,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:true},handleScale:{mouseWheel:true,pinch:true,axisPressedMouseMove:true,axisDoubleClickReset:true},
    attributionLogo:true
  });
  state.liveChartSeries=state.liveChartApi.addSeries(lib.CandlestickSeries,{
    upColor:'#6ed69b',downColor:'#fa7777',borderUpColor:'#6ed69b',borderDownColor:'#fa7777',
    wickUpColor:'#6ed69b',wickDownColor:'#fa7777',priceLineVisible:true
  });
  state.liveChartMint=state.selected;state.liveChartHost=host;state.liveChartCandle=null;
  if(typeof ResizeObserver!=='undefined'){
    state.liveChartResize?.disconnect();
    state.liveChartResize=new ResizeObserver(entries=>{const e=entries[0];if(e&&state.liveChartApi)state.liveChartApi.applyOptions({width:Math.max(1,Math.floor(e.contentRect.width)),height:Math.max(1,Math.floor(e.contentRect.height))})});
    state.liveChartResize.observe(host);
  }
  return true;
}
function drawChart(host,rows){
  if(!ensureLiveChart())return false;
  const data=rows.map(r=>({time:Number(r[0]),open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4])}))
    .filter(x=>Number.isFinite(x.time)&&[x.open,x.high,x.low,x.close].every(Number.isFinite))
    .sort((x,y)=>x.time-y.time);
  if(!data.length)return false;
  state.liveChartSeries.setData(data);
  state.liveChartApi.timeScale().fitContent();
  state.liveChartUnit='USD';return true;
}
function pushLiveChartTick(d){
  if(!state.selected||(d.mint||d.tokenAddress)!==state.selected)return;
  const tokenAmount=Number(d.tokenAmount),solAmount=Number(d.solAmount);
  if(!(tokenAmount>0&&solAmount>0))return;
  const price=solAmount/tokenAmount;
  if(!Number.isFinite(price)||price<=0||!ensureLiveChart())return;
  if(state.liveChartUnit!=='SOL/token'){
    state.liveChartSeries.setData([]);
    state.liveChartUnit='SOL/token';state.liveChartCandle=null;
  }
  const second=Math.floor(Date.now()/1000),old=state.liveChartCandle;
  if(old&&second<old.time)return;
  const candle=old&&second===old.time
    ?{...old,high:Math.max(old.high,price),low:Math.min(old.low,price),close:price}
    :{time:second,open:price,high:price,low:price,close:price};
  state.liveChartCandle=candle;
  try{state.liveChartSeries.update(candle);state.liveChartApi.timeScale().scrollToRealTime()}catch{}
  const status=$('#chartStatus');
  if(status)status.textContent='LIVE · 1-SECOND TRADE CANDLES · SOL/token · updated from confirmed on-chain balance deltas via free public RPC. Historical USD candles are replaced when live ticks begin.';
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-chart-zoom]');if(!b||!state.liveChartApi)return;const scale=state.liveChartApi.timeScale(),range=scale.getVisibleLogicalRange();if(b.dataset.chartZoom==='fit'){scale.fitContent();return}if(b.dataset.chartZoom==='reset'){scale.fitContent();try{state.liveChartApi.priceScale('right').applyOptions({autoScale:true})}catch{}return}if(!range)return;const center=(range.from+range.to)/2,width=Math.max(5,range.to-range.from),factor=b.dataset.chartZoom==='in'?.72:1.38,next=width*factor;scale.setVisibleLogicalRange({from:center-next/2,to:center+next/2})});
state.chartRange=state.chartRange||'1m';
state.chartRequestId=state.chartRequestId||0;
state.chartCache=state.chartCache||new Map();
function setChartRange(range){if(range!=='1s'&&!CHART_RANGES[range])return;state.chartRange=range;document.querySelectorAll('[data-chart-range]').forEach(b=>{const active=b.dataset.chartRange===range;b.classList.toggle('active',active);b.setAttribute('aria-pressed',active?'true':'false')});const t=state.tokens.get(state.selected);if(t)loadChart(t,range)}
document.addEventListener('click',e=>{const b=e.target.closest('[data-chart-range]');if(b){e.preventDefault();setChartRange(b.dataset.chartRange)}});
function pushLiveChartTick(d){
 if(state.chartRange!=='1s'||!state.selected||(d.mint||d.tokenAddress)!==state.selected)return;
 const tokenAmount=Number(d.tokenAmount),solAmount=Number(d.solAmount);if(!(tokenAmount>0&&solAmount>0))return;
 const price=solAmount/tokenAmount;if(!Number.isFinite(price)||price<=0||!ensureLiveChart())return;
 if(state.liveChartUnit!=='SOL/token'){state.liveChartSeries.setData([]);state.liveChartUnit='SOL/token';state.liveChartCandle=null}
 const second=Math.floor(Date.now()/1000),old=state.liveChartCandle;if(old&&second<old.time)return;
 const candle=old&&second===old.time?{...old,high:Math.max(old.high,price),low:Math.min(old.low,price),close:price}:{time:second,open:price,high:price,low:price,close:price};
 state.liveChartCandle=candle;try{state.liveChartSeries.update(candle);state.liveChartApi.timeScale().scrollToRealTime()}catch{}
 const status=$('#chartStatus');if(status)status.textContent='LIVE · 1-SECOND TRADE CANDLES · SOL/token · sourced only from confirmed on-chain balance deltas via free public RPC.';
}
async function loadChart(t,range=state.chartRange||'1m'){
 const status=$('#chartStatus');if(!ensureLiveChart()){if(status)status.textContent='Chart library unavailable. Refresh the page to retry the TradingView chart library.';return}
 const requestId=++state.chartRequestId;state.liveChartCandle=null;
 if(range==='1s'){state.liveChartUnit='SOL/token';state.liveChartSeries.setData([]);if(status)status.textContent='Waiting for free confirmed Pump.fun / PumpSwap trade events over public Solana RPC. No synthetic ticks are generated.';return}
 const spec=CHART_RANGES[range];if(!spec){if(status)status.textContent='Unsupported chart timeframe.';return}
 state.liveChartUnit='USD';if(!t.pool){if(status)status.textContent='No indexed pool history is available for this token. Live 1-second candles require the metered trade stream.';return}
 const cacheKey=t.pool+':'+range,cached=state.chartCache.get(cacheKey);
 if(cached&&Date.now()-cached.time<60000){if(requestId!==state.chartRequestId||state.selected!==t.mint)return;if(drawChart($('#priceChart'),cached.rows)&&status)status.textContent='GeckoTerminal · '+spec.label+' USD history · cached for responsiveness. Live 1s trades are available in the 1s view.';return}
 try{const url=ENDPOINTS.gecko+'/networks/solana/pools/'+encodeURIComponent(t.pool)+'/ohlcv/'+spec.timeframe+'?aggregate='+spec.aggregate+'&limit=120&currency=usd&token=base';const r=await fetch(url,{headers:{accept:'application/json;version=20230203'},signal:AbortSignal.timeout(9000)});if(!r.ok)throw Error('Candle endpoint '+r.status);const j=await r.json(),rows=j.data?.attributes?.ohlcv_list||[];if(requestId!==state.chartRequestId||state.selected!==t.mint)return;if(!drawChart($('#priceChart'),rows))throw Error('No valid OHLC candles returned');state.chartCache.set(cacheKey,{time:Date.now(),rows});if(state.chartCache.size>30)state.chartCache.delete(state.chartCache.keys().next().value);if(status)status.textContent='GeckoTerminal · '+spec.label+' USD candles. Live 1-second trade candles are a separate view and require the metered stream.'}
 catch(e){if(requestId===state.chartRequestId&&status)status.textContent='Historical '+spec.label+' chart unavailable: '+e.message+'. Try another interval or retry later.'}
}
setInterval(()=>{for(const t of [...state.tokens.values()].filter(x=>x.uri&&!x.metadataLoaded&&!x.metadataBusy&&Date.now()>=(x.metadataRetryAt||0)).slice(0,5))loadMetadata(t);if(!state.selected||!document.body.classList.contains('drawer-open')||state.chartRange!=='1s')return;const s=$('#chartStatus'),c=state.liveChartCandle;if(c&&s)s.textContent='LIVE · 1-SECOND TRADE CANDLES · SOL/token · last event '+Math.max(0,Math.floor(Date.now()-c.time*1000))+'ms ago.'},1000);


/* v27 fast market-data pipeline: GeckoTerminal batched token lookups (up to 30 mints/request). */
state.dexBatchQueue=state.dexBatchQueue||new Map();
state.dexBatchTimer=state.dexBatchTimer||null;
state.dexBatchRunning=state.dexBatchRunning||false;
state.dexNextRequestAt=state.dexNextRequestAt||0;
state.dexBatchStats=state.dexBatchStats||{requests:0,tokens:0,lastMs:0};
function applyGeckoToken(t,token,included=[]){
 if(!t||!token)return false;
 const a=token.attributes||{},topIds=new Set(token.relationships?.top_pools?.data?.map(x=>x.id)||[]);
 const pool=(included||[]).filter(x=>x?.type==='pool'&&topIds.has(x.id)).sort((x,y)=>(Number(y.attributes?.reserve_in_usd)||0)-(Number(x.attributes?.reserve_in_usd)||0))[0]||null;
 const p=pool?.attributes||{},num=v=>v==null||v===''||!Number.isFinite(Number(v))?null:Number(v);
 const price=num(a.price_usd)??num(p.token_price_usd)??num(p.base_token_price_usd),fdv=num(a.fdv_usd)??num(p.fdv_usd),cap=num(a.market_cap_usd)??num(p.market_cap_usd),liq=num(p.reserve_in_usd)??num(a.total_reserve_in_usd),v24=num(p.volume_usd?.h24)??num(a.volume_usd?.h24),v1=num(p.volume_usd?.h1),buys=num(p.transactions?.h1?.buys),sells=num(p.transactions?.h1?.sells),change=num(p.price_change_percentage?.h1);
 if(a.name)t.name=a.name;if(a.symbol)t.symbol=a.symbol;
 if(price!==null)t.price=price;if(fdv!==null)t.fdv=fdv;if(cap!==null)t.marketCap=cap;if(liq!==null)t.liquidity=liq;if(v24!==null)t.volume24=v24;if(v1!==null)t.volume1h=v1;if(buys!==null)t.buys1h=buys;if(sells!==null)t.sells1h=sells;if(change!==null)t.priceChange1h=change;
 const image=imageValue(a.image_url);if(image&&!t.image)t.image=image;
 const poolAddress=p.address||pool?.id?.split('_').pop()||null;if(poolAddress){t.pool=poolAddress;if(state.selected===t.mint&&window.POKOBOT_FREE_STREAM)window.POKOBOT_FREE_STREAM.start(t.mint,t.pool)}
 if(p.name)t.poolName=p.name;
 const dexId=String(pool?.relationships?.dex?.data?.id||'').toLowerCase();if(dexId)t.dex=dexId;
 const dexKey=dexId.replace(/[^a-z0-9]/g,''),launchpadMap=[['pumpfun','pumpfun','Pump.fun'],['pumpswap','pumpfun','Pump.fun'],['raydiumlaunchlab','raydium_launchlab','Raydium LaunchLab'],['meteoradbc','meteora_dbc','Meteora DBC'],['letsbonk','letsbonk','LetsBonk'],['moonshot','moonshot','Moonshot'],['moonit','moonit','Moonit'],['boop','boop','Boop.fun'],['wavebreak','orca_wavebreak','Orca Wavebreak'],['heaven','heaven','Heaven'],['virtuals','virtuals','Virtuals'],['bags','bags','Bags'],['believe','believe','Believe'],['juppad','juppad','Juppad'],['jupiterstudio','jupiter_studio','Jupiter Studio'],['tokenmill','token_mill','Token Mill']],lp=launchpadMap.find(([needle])=>dexKey.includes(needle));
 if(lp&&(!t.launchpadKey||t.launchpadKey==='other'||(t.launchpadKey==='meteora_dbc'&&lp[1]!=='meteora_dbc'))){t.launchpadKey=lp[1];t.launchpad=lp[2]}
 const created=Date.parse(p.pool_created_at||'');if(Number.isFinite(created)&&created>0)t.pairCreatedAt=created;
 if(liq!==null&&liq>0){t.liquiditySnapshots=t.liquiditySnapshots||[];const last=t.liquiditySnapshots[t.liquiditySnapshots.length-1];if(!last||Date.now()-last.time>=15000)t.liquiditySnapshots.push({time:Date.now(),value:liq});t.liquiditySnapshots=t.liquiditySnapshots.filter(x=>Date.now()-x.time<3600000).slice(-24)}
 if(poolAddress)t.url='https://www.geckoterminal.com/solana/pools/'+poolAddress;
 t.dexChecked=true;t.dexUpdatedAt=Date.now();t.dexRetryAt=0;t.sources.add('GeckoTerminal');return true;
}
function scheduleDexBatch(){
 state.dexBatchQueue=state.dexBatchQueue||new Map();
 if(state.dexBatchTimer||state.dexBatchRunning||!state.dexBatchQueue.size)return;
 const wait=Math.max(120,state.dexNextRequestAt-Date.now());
 state.dexBatchTimer=setTimeout(()=>{state.dexBatchTimer=null;flushDexBatch()},wait);
}
async function flushDexBatch(){
 if(state.dexBatchRunning||!state.dexBatchQueue.size)return;
 if(Date.now()<state.dexNextRequestAt){scheduleDexBatch();return}
 state.dexBatchRunning=true;const batch=[...state.dexBatchQueue.entries()].slice(0,30);
 for(const [mint] of batch)state.dexBatchQueue.delete(mint);
 const started=performance.now();
 try{
  const mints=batch.map(([mint])=>mint),url=ENDPOINTS.gecko+'/networks/solana/tokens/multi/'+mints.map(encodeURIComponent).join(',')+'?include=top_pools';
  const response=await fetch(url,{signal:AbortSignal.timeout(10000),headers:{accept:'application/json;version=20230203'}});
  if(!response.ok)throw Error('GeckoTerminal multi-token '+response.status);
  const payload=await response.json();if(!Array.isArray(payload.data))throw Error('Unexpected GeckoTerminal multi-token response');
  const byMint=new Map(payload.data.map(item=>[item.attributes?.address||String(item.id||'').replace(/^solana_/,'').toLowerCase(),item])),included=payload.included||[];let updated=0;
  for(const [mint,item] of batch){const token=byMint.get(mint)||byMint.get(mint.toLowerCase());if(token&&applyGeckoToken(item.token,token,included))updated++;else{item.token.dexRetryAt=Date.now()+60000;item.token.dexChecked=false}state.dexBusy.delete(mint);item.resolve(token?item.token:null)}
  state.dexBatchStats.requests++;state.dexBatchStats.tokens+=batch.length;state.dexBatchStats.lastMs=Math.round(performance.now()-started);
  setSource('dexStatus','GeckoTerminal · batched '+updated+'/'+batch.length+' tokens · '+state.dexBatchStats.lastMs+'ms','good');if(updated)render();
 }catch(error){for(const [mint,item] of batch){item.token.dexRetryAt=Date.now()+60000;state.dexBusy.delete(mint);item.resolve(null)}setSource('dexStatus','GeckoTerminal · batch retry scheduled','wait')}
 finally{state.dexBatchRunning=false;state.dexNextRequestAt=Date.now()+8000;if(state.dexBatchQueue.size)scheduleDexBatch()}
}
function enrichDex(t,options={}){
 state.dexBatchQueue=state.dexBatchQueue||new Map();
 if(!t?.mint)return Promise.resolve(null);
 const ttl=state.selected===t.mint||state.watch.has(t.mint)?60000:120000;
 if(!options.force&&t.dexUpdatedAt&&Date.now()-t.dexUpdatedAt<ttl)return Promise.resolve(t);
 if(state.dexBusy.has(t.mint))return state.dexBatchQueue.get(t.mint)?.promise||Promise.resolve(t);
 let resolve;const promise=new Promise(r=>resolve=r);
 state.dexBusy.add(t.mint);state.dexBatchQueue.set(t.mint,{token:t,resolve,promise,queuedAt:Date.now()});
 scheduleDexBatch();return promise;
}
/* Legacy batch adapter retired. */

/* Race public metadata gateways instead of serially waiting on each timeout. */
async function loadMetadata(t){
 if(!t?.uri||t.metadataLoaded||t.metadataBusy||Date.now()<(t.metadataRetryAt||0))return;
 t.metadataBusy=true;
 try{
  const urls=imageCandidates(t.uri);const candidates=urls.length?urls:[fastAssetUrl(t.uri)].filter(Boolean);
  if(!candidates.length)throw Error('Unsupported metadata URI');
  const j=await Promise.any(candidates.map(async url=>{const r=await fetch(url,{signal:AbortSignal.timeout(4500)});if(!r.ok)throw Error('Metadata HTTP '+r.status);return r.json()}));
  t.name=t.name||j.name;t.symbol=t.symbol||j.symbol;t.description=j.description||j.descriptionText||t.description||'';
  const file=j.properties?.files?.find(x=>String(x.type||'').startsWith('image/'))?.uri;
  t.image=t.image||imageValue(j.image)||imageValue(j.imageUrl)||imageValue(j.logo)||imageValue(file)||imageValue(j.animation_url)||null;
  t.metadataLoaded=true;t.metadataRetryAt=0;t.theme=narrative(t);
  const observed=state.narrativeEvents?.find(x=>x.mint===t.mint);if(observed)observed.name=t.theme.name;
  render();
 }catch(e){t.metadataLoaded=false;t.metadataRetryAt=Date.now()+20000;t.metadataError=String(e.message||e)}
 finally{t.metadataBusy=false}
}

setInterval(()=>{const now=Date.now(),tokens=[...state.tokens.values()].filter(t=>!state.dexBusy.has(t.mint)&&(!t.dexUpdatedAt||now-t.dexUpdatedAt>=((state.selected===t.mint||state.watch.has(t.mint))?60000:120000)));tokens.sort((a,b)=>((b.mint===state.selected?1:0)+(state.watch.has(b.mint)?1:0))-((a.mint===state.selected?1:0)+(state.watch.has(a.mint)?1:0))||tokenSortCompare(a,b));tokens.slice(0,30).forEach(t=>enrichDex(t))},10000);

/* Coalesce profile fallback lookups into one batch; keep profile artwork even before a pool appears. */
async function pollGeckoNewPoolsFallback(){
 if(Date.now()-(state.lastGeckoFallbackPoll||0)<60000)return;
 state.lastGeckoFallbackPoll=Date.now();
 try{
  const response=await fetch(ENDPOINTS.gecko+'/networks/solana/new_pools?include=base_token,quote_token,dex&page=2',{signal:AbortSignal.timeout(9000),headers:{accept:'application/json;version=20230203'}});
  if(!response.ok)throw Error('GeckoTerminal new-pools page 2 '+response.status);
  const payload=await response.json(),included=new Map((payload.included||[]).map(x=>[x.id,x]));let added=0;
  for(const pool of payload.data||[]){
   const rel=pool.relationships||{},baseRef=rel.base_token?.data,base=included.get(baseRef?.id)?.attributes||{},mint=base.address||String(baseRef?.id||'').replace(/^solana_/,'');
   if(!mint||['So11111111111111111111111111111111111111112','EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v','Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'].includes(mint))continue;
   const t=state.tokens.get(mint)||mergeToken({mint,name:base.name||'Indexing token…',symbol:base.symbol||'—',source:'GeckoTerminal',sources:['GeckoTerminal']});
   const synthetic={id:'solana_'+mint,type:'token',attributes:{...base,price_usd:pool.attributes?.base_token_price_usd,fdv_usd:pool.attributes?.fdv_usd,total_reserve_in_usd:pool.attributes?.reserve_in_usd,volume_usd:pool.attributes?.volume_usd},relationships:{top_pools:{data:[{id:pool.id}]}}};
   if(applyGeckoToken(t,synthetic,[pool])){added++;if(!t.metadataLoaded&&t.uri)loadMetadata(t)}
  }
  if(added){setSource('dexStatus','GeckoTerminal · fallback page indexed '+added+' pool tokens','good');render()}
 }catch(error){setSource('dexStatus','GeckoTerminal · recent-pool fallback unavailable','wait')}
}


// SOL SCOUT CORE bridge: existing first-party scanners publish into one shared local intelligence store.
(function(){
 window.POKOBOT_STATE=state;
 const core=window.SOL_SCOUT_CORE;
 if(!core||window.__SOL_SCOUT_CORE_BRIDGED)return;
 window.__SOL_SCOUT_CORE_BRIDGED=true;
 core.registerModule('token-index',async()=>{
  const rows=[...state.tokens.values()].slice(0,250);
  await Promise.all(rows.map(t=>core.putEntity('token',t.mint,{
   mint:t.mint,name:t.name||null,symbol:t.symbol||null,price:t.price??null,
   liquidity:t.liquidity??null,fdv:t.fdv??null,volume24:t.volume24??null,
   theme:t.theme?.name||null,source:t.source||null,observedAt:Date.now()
  },Array.from(t.sources||[t.source||'browser-observation']).map(source=>({source,verified:false,classification:'SOURCE-OBSERVED'})))));
  return {indexed:rows.length,total:state.tokens.size};
 },{intervalMs:10000,priority:10});
 core.registerModule('wallet-memory',async()=>{
  const entries=Object.entries(state.walletStats||{}).slice(0,500);
  await Promise.all(entries.map(([wallet,stats])=>core.putEntity('wallet',wallet,{
   wallet,buys:Number(stats.buys)||0,sells:Number(stats.sells)||0,
   tokenCount:Object.keys(stats.tokens||{}).length,tokenMints:Object.keys(stats.tokens||{}).slice(0,100),lastSeen:Number(stats.lastSeen)||null,
   themes:stats.themes||{},firstSeen:Number(stats.firstSeen)||null
  },[{source:'first-party observed trade stream',verified:false}])));
  return {wallets:entries.length};
 },{intervalMs:30000,priority:5});
 core.registerModule('narrative-memory',async()=>{
  const events=(state.narrativeEvents||[]).slice(-1000);
  await core.snapshot('narratives',events,{source:'first-party token metadata classification',verified:false});
  return {events:events.length};
 },{intervalMs:30000,priority:4});
 core.registerModule('risk-index',async()=>{
  const rows=[...state.tokens.values()].slice(0,150),now=Date.now();
  for(const t of rows){
   if(Number.isFinite(Number(t.liquidity))&&Number(t.liquidity)>0){t.liquiditySnapshots=Array.isArray(t.liquiditySnapshots)?t.liquiditySnapshots:[];const last=t.liquiditySnapshots.at(-1);if(!last||now-last.time>=30000){t.liquiditySnapshots.push({time:now,value:Number(t.liquidity)});t.liquiditySnapshots=t.liquiditySnapshots.slice(-120)}}
   const signals={};
   if(t.liquidity!=null&&t.liquidity!==''&&Number.isFinite(Number(t.liquidity)))signals.liquidityFragility=Number(t.liquidity)<10000?1:Number(t.liquidity)<25000?.65:Number(t.liquidity)<50000?.35:0;
   if(Number.isFinite(Number(t.sells1h))&&Number.isFinite(Number(t.buys1h))&&Number(t.sells1h)+Number(t.buys1h)>0)signals.sellPressure=Number(t.sells1h)/(Number(t.sells1h)+Number(t.buys1h));
   if(t.metadataError)signals.metadataRisk=.5;
   const risk=core.scoreRisk(signals);
   await core.putEntity('risk',t.mint,{mint:t.mint,...risk,signals,assessedAt:Date.now()},
    [{source:'first-party observed market data',verified:false}]);
  }
  return {assessed:rows.length};
 },{intervalMs:15000,priority:9});

 core.registerModule('wallet-cohort-graph',async()=>{
  const cutoff=Date.now()-600000,groups=new Map(),wallets=new Map();
  for(const trade of (state.trades||[])){if(trade.type!=='buy'||trade.time<cutoff||!trade.wallet||!trade.mint)continue;
   if(!groups.has(trade.mint))groups.set(trade.mint,new Map());
   const group=groups.get(trade.mint);group.set(trade.wallet,(group.get(trade.wallet)||0)+1);
   if(!wallets.has(trade.wallet))wallets.set(trade.wallet,{mints:new Set(),buys:0,lastSeen:0});
   const profile=wallets.get(trade.wallet);profile.mints.add(trade.mint);profile.buys++;profile.lastSeen=Math.max(profile.lastSeen,trade.time||0);
  }
  const edges=new Map();for(const [mint,participants] of groups){const list=[...participants.keys()];for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){const key=[list[i],list[j]].sort().join('|');if(!edges.has(key))edges.set(key,{wallets:[list[i],list[j]],mints:new Set(),coBuys:0});const edge=edges.get(key);edge.mints.add(mint);edge.coBuys+=Math.min(participants.get(list[i]),participants.get(list[j]));}}
  const saved=[];for(const [wallet,p] of wallets){const data={wallet,observedMints:[...p.mints],observedMintCount:p.mints.size,buysInWindow:p.buys,lastObservedAt:p.lastSeen,windowMs:600000,scope:'current browser-observed trade sample'};const signature=JSON.stringify(data);if(state.__walletGraphFingerprints?.get(wallet)===signature)continue;state.__walletGraphFingerprints=state.__walletGraphFingerprints||new Map();state.__walletGraphFingerprints.set(wallet,signature);await core.putEntity('wallet-cohort',wallet,data,[{source:'PumpPortal trade events observed in this browser',verified:false}]);saved.push(wallet)}
  const clusters=[];for(const edge of edges.values()){if(edge.mints.size<2)continue;const data={wallets:edge.wallets,sharedMints:[...edge.mints],sharedMintCount:edge.mints.size,coBuyEvents:edge.coBuys,windowMs:600000,classification:'REPEATED CO-BUY CORRELATION',warning:'Correlation only; does not establish common ownership or coordination.'};const key=edge.wallets.join(':');await core.putEntity('wallet-cohort-edge',key,data,[{source:'PumpPortal trade events observed in this browser',verified:false}]);clusters.push(data)}
  return {walletProfiles:saved.length,coBuyEdges:clusters.length,scope:'rolling 10 minute observed sample'};
 },{intervalMs:12000,priority:8,timeoutMs:10000});
 core.registerModule('watchtower',async()=>{
  const rows=[...state.tokens.values()].filter(t=>state.watch.has(t.mint)||state.selected===t.mint).slice(0,100),now=Date.now(),alerts=[];
  state.__watchtowerFingerprints=state.__watchtowerFingerprints||new Map();
  for(const t of rows){const liq=Number(t.liquidity),vol=Number(t.volume1h),sells=Number(t.sells1h),buys=Number(t.buys1h),signals=[];
   if(Number.isFinite(liq)&&liq>0&&t.liquiditySnapshots?.length>=2){const a=t.liquiditySnapshots[0],b=t.liquiditySnapshots.at(-1);if(a.value>0&&(a.value-b.value)/a.value>=.2)signals.push({code:'WATCH_LIQUIDITY_DROP',level:'HIGH',detail:'Observed liquidity down '+(((a.value-b.value)/a.value)*100).toFixed(1)+'% since earliest retained snapshot.'})}
   if(Number.isFinite(sells)&&Number.isFinite(buys)&&sells+buys>=10&&sells/(sells+buys)>=.7)signals.push({code:'WATCH_SELL_PRESSURE',level:'HIGH',detail:'Provider-reported 1h sells are '+(sells/(sells+buys)*100).toFixed(1)+'% of buy/sell count.'});
   if(Number.isFinite(vol)&&Number.isFinite(liq)&&liq>0&&vol/liq>=3)signals.push({code:'WATCH_TURNOVER',level:'REVIEW',detail:'Reported 1h volume is '+(vol/liq).toFixed(1)+'x indexed liquidity.'});
   const fingerprint=JSON.stringify(signals.map(x=>x.code));if(signals.length&&state.__watchtowerFingerprints.get(t.mint)!==fingerprint){state.__watchtowerFingerprints.set(t.mint,fingerprint);for(const signal of signals){const alert={mint:t.mint,name:t.name||t.symbol||t.mint,at:now,...signal};await core.putEntity('watch-alert',t.mint+':'+signal.code,alert,[{source:'POKOBOT watchtower; observed browser/provider data',verified:false}]);core.emit('watchtower:alert',alert);alerts.push(alert)}}
  }
  return {monitored:rows.length,newAlerts:alerts.length};
 },{intervalMs:10000,priority:10,timeoutMs:10000});

 core.on('core:error',event=>{const el=document.getElementById('coreRuntimeStatus');if(el)el.textContent='CORE DEGRADED · '+event.payload.source});
 core.on('core:cycle',event=>{const el=document.getElementById('coreRuntimeStatus');if(el)el.textContent='CORE ONLINE · '+event.payload.modules+' modules · '+event.payload.completed+' completed'});
 core.start();
})();
+state.tokens.get(mint).symbol : '',state.tokens.get(mint)?.name || ''].filter(Boolean).join(' OR '));xSearch.target='_blank';xSearch.rel='noopener';xSearch.className='pf-x-search-link';xSearch.textContent='OPEN X SEARCH ↗';brief.querySelector('.pf-social-brief')?.append(xSearch);const aiRefresh=document.createElement('button');aiRefresh.type='button';aiRefresh.id='coinAiRefresh';aiRefresh.textContent='REFRESH AI';aiRefresh.className='pf-ai-refresh';brief.querySelector('.pf-ai-brief')?.append(aiRefresh);aiRefresh.addEventListener('click',()=>runCoinAI(mint,true));main.append(chart);const zoom=document.createElement('div');zoom.className='chart-zoom-tools';zoom.innerHTML='<span>CHART ZOOM</span><button type="button" data-chart-zoom="out" aria-label="Zoom out">−</button><button type="button" data-chart-zoom="in" aria-label="Zoom in">+</button><button type="button" data-chart-zoom="fit">FIT</button><button type="button" data-chart-zoom="reset">RESET</button>';chart.querySelector('.chart-heading')?.after(zoom);side.append(trade);market.append(main,side);const groups=[['Trades',flow],['Holders',holder],['About',narrative,source],['Intel',creator,callouts,risk,rug,exit]];groups.forEach((g,index)=>{const b=document.createElement('button');b.type='button';b.textContent=g[0];b.className=index===0?'active':'';b.dataset.pfTab=g[0];tabs.append(b);const panel=document.createElement('div');panel.className='pf-tab-panel'+(index===0?' active':'');panel.dataset.pfPanel=g[0];g.slice(1).filter(Boolean).forEach(node=>panel.append(node));panels.append(panel)});tabs.addEventListener('click',e=>{const b=e.target.closest('[data-pf-tab]');if(!b)return;tabs.querySelectorAll('button').forEach(x=>x.classList.toggle('active',x===b));panels.querySelectorAll('.pf-tab-panel').forEach(x=>x.classList.toggle('active',x.dataset.pfPanel===b.dataset.pfTab))});lower.append(tabs,panels);page.append(head,market,lower);content.replaceChildren(page);renderCoinBrief(state.tokens.get(mint))}$('#tokenDrawer').querySelector('.mobile-detail-cta')?.remove();$('#cmdExitPrefill')?.addEventListener('click',restoreTradeCard);$('#coinXScan')?.addEventListener('click',()=>{if(workerBase()){scanXIntel(mint)}else{const social=$('#coinSocialBrief');if(social)social.textContent='No X API Worker connected. Open the public X search link below; automatic tweet retrieval requires an X API connection.';const box=$('#xIntelResult');if(box)box.innerHTML='<a target="_blank" rel="noopener" href="https://x.com/search?q='+encodeURIComponent(mint)+'">SEARCH THIS MINT ON X ↗</a>'}});runCoinAI(mint);const social=$('#coinSocialBrief');if(social)social.textContent=workerBase()?'X search is separate and manual. Scanning posts uses your configured X API credentials and may incur provider charges.':'Free mode: live token/market/on-chain synthesis is active. Open the public X search for this mint; automated tweet retrieval is not a free public API.'};$('#closeDrawer').addEventListener('click',restoreTradeCard);$('#drawerBackdrop').addEventListener('click',restoreTradeCard);
$('#walletConnectBtn').addEventListener('click',connectPhantom);$('#walletDisconnectBtn').addEventListener('click',disconnectPhantom);$('#saveJupKey').addEventListener('click',()=>{const k=$('#jupApiKey').value.trim();if(!k){$('#jupKeyStatus').textContent='Paste a Jupiter API key first.';return}state.jupApiKey=k;sessionStorage.setItem('ss_jup_api_key',k);$('#jupKeyStatus').textContent='Saved for this browser session.';toast('Jupiter key saved for this session')});
$('#jupApiKey').value=state.jupApiKey;$('#jupKeyStatus').textContent=state.jupApiKey?'Session key loaded.':'Required only for Jupiter route.';$('#tradeRoute').addEventListener('change',()=>{state.tradeQuote=null;syncTradeRoute();$('#executeSwapBtn').disabled=!state.walletAddress||!state.selected});$('#tradeAmount').addEventListener('input',()=>{state.tradeQuote=null;syncTradeRoute()});$('#tradeSlippage').addEventListener('input',()=>{state.tradeQuote=null;syncTradeRoute()});$('#tradePriorityFee').addEventListener('input',()=>{state.tradeQuote=null;syncTradeRoute()});syncTradeRoute();
$$('[data-trade-side]').forEach(x=>x.addEventListener('click',()=>setTradeSide(x.dataset.tradeSide)));
$$('[data-buy-amount]').forEach(x=>x.addEventListener('click',()=>{$('#tradeAmount').value=x.dataset.buyAmount;setTradeSide('buy')}));
$$('[data-sell-percent]').forEach(x=>x.addEventListener('click',async()=>{try{if(!state.walletAddress||!state.selected)throw Error('Connect Phantom and select a token first.');const d=await getSellBalance(state.selected),v=Number(d.raw)*Number(x.dataset.sellPercent)/100/10**d.decimals;$('#tradeAmount').value=Number(v.toFixed(Math.min(8,d.decimals)));setTradeSide('sell')}catch(e){toast(e.message)}}));
$('#getTradeQuoteBtn').addEventListener('click',getTradeQuote);$('#executeSwapBtn').addEventListener('click',()=>{if(!state.walletAddress){connectPhantom();return}if(!state.tradeQuote){getTradeQuote();return}if($('#tradeRoute').value==='jupiter')executeJupiterSwap();else executePumpPortalSwap()});

render();connectPump();pollPools();setInterval(pollPools,60000);setInterval(()=>{if(state.tokens.size)render()},30000);setInterval(()=>{for(const t of state.tokens.values())if(state.selected===t.mint||state.watch.has(t.mint))enrichDex(t)},60000);
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));


// TradingView Lightweight Charts: minute OHLC history plus one-second
// OHLC bars built only from actual PumpPortal trade events (never synthetic prices).
state.liveChartTicks = state.liveChartTicks || new Map();
state.liveChartApi = null;
state.liveChartSeries = null;
state.liveChartMint = null;
state.liveChartHost = null;
state.liveChartUnit = null;
state.liveChartCandle = null;
function ensureLiveChart(){
  const host=$('#priceChart');
  const lib=window.LightweightCharts;
  if(!host||!lib?.createChart||!lib?.CandlestickSeries)return false;
  if(state.liveChartMint===state.selected&&state.liveChartHost===host&&state.liveChartApi)return true;
  try{state.liveChartApi?.remove()}catch{}
  state.liveChartApi=lib.createChart(host,{
    width:host.clientWidth||520,height:host.clientHeight||155,
    layout:{background:{type:'solid',color:'#0b1012'},textColor:'#93a19a',fontFamily:'DM Mono, monospace'},
    grid:{vertLines:{color:'#1c2628'},horzLines:{color:'#1c2628'}},
    rightPriceScale:{borderColor:'#344039'},timeScale:{borderColor:'#344039',timeVisible:true,secondsVisible:true},
    crosshair:{mode:0},handleScroll:{mouseWheel:true,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:true},handleScale:{mouseWheel:true,pinch:true,axisPressedMouseMove:true,axisDoubleClickReset:true},
    attributionLogo:true
  });
  state.liveChartSeries=state.liveChartApi.addSeries(lib.CandlestickSeries,{
    upColor:'#6ed69b',downColor:'#fa7777',borderUpColor:'#6ed69b',borderDownColor:'#fa7777',
    wickUpColor:'#6ed69b',wickDownColor:'#fa7777',priceLineVisible:true
  });
  state.liveChartMint=state.selected;state.liveChartHost=host;state.liveChartCandle=null;
  if(typeof ResizeObserver!=='undefined'){
    state.liveChartResize?.disconnect();
    state.liveChartResize=new ResizeObserver(entries=>{const e=entries[0];if(e&&state.liveChartApi)state.liveChartApi.applyOptions({width:Math.max(1,Math.floor(e.contentRect.width)),height:Math.max(1,Math.floor(e.contentRect.height))})});
    state.liveChartResize.observe(host);
  }
  return true;
}
function drawChart(host,rows){
  if(!ensureLiveChart())return false;
  const data=rows.map(r=>({time:Number(r[0]),open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4])}))
    .filter(x=>Number.isFinite(x.time)&&[x.open,x.high,x.low,x.close].every(Number.isFinite))
    .sort((x,y)=>x.time-y.time);
  if(!data.length)return false;
  state.liveChartSeries.setData(data);
  state.liveChartApi.timeScale().fitContent();
  state.liveChartUnit='USD';return true;
}
function pushLiveChartTick(d){
  if(!state.selected||(d.mint||d.tokenAddress)!==state.selected)return;
  const tokenAmount=Number(d.tokenAmount),solAmount=Number(d.solAmount);
  if(!(tokenAmount>0&&solAmount>0))return;
  const price=solAmount/tokenAmount;
  if(!Number.isFinite(price)||price<=0||!ensureLiveChart())return;
  if(state.liveChartUnit!=='SOL/token'){
    state.liveChartSeries.setData([]);
    state.liveChartUnit='SOL/token';state.liveChartCandle=null;
  }
  const second=Math.floor(Date.now()/1000),old=state.liveChartCandle;
  if(old&&second<old.time)return;
  const candle=old&&second===old.time
    ?{...old,high:Math.max(old.high,price),low:Math.min(old.low,price),close:price}
    :{time:second,open:price,high:price,low:price,close:price};
  state.liveChartCandle=candle;
  try{state.liveChartSeries.update(candle);state.liveChartApi.timeScale().scrollToRealTime()}catch{}
  const status=$('#chartStatus');
  if(status)status.textContent='LIVE · 1-SECOND TRADE CANDLES · SOL/token · updated from confirmed on-chain balance deltas via free public RPC. Historical USD candles are replaced when live ticks begin.';
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-chart-zoom]');if(!b||!state.liveChartApi)return;const scale=state.liveChartApi.timeScale(),range=scale.getVisibleLogicalRange();if(b.dataset.chartZoom==='fit'){scale.fitContent();return}if(b.dataset.chartZoom==='reset'){scale.fitContent();try{state.liveChartApi.priceScale('right').applyOptions({autoScale:true})}catch{}return}if(!range)return;const center=(range.from+range.to)/2,width=Math.max(5,range.to-range.from),factor=b.dataset.chartZoom==='in'?.72:1.38,next=width*factor;scale.setVisibleLogicalRange({from:center-next/2,to:center+next/2})});
state.chartRange=state.chartRange||'1m';
state.chartRequestId=state.chartRequestId||0;
state.chartCache=state.chartCache||new Map();
const CHART_RANGES={'1m':{timeframe:'minute',aggregate:1,label:'1-minute'},'5m':{timeframe:'minute',aggregate:5,label:'5-minute'},'15m':{timeframe:'minute',aggregate:15,label:'15-minute'},'1h':{timeframe:'hour',aggregate:1,label:'1-hour'},'4h':{timeframe:'hour',aggregate:4,label:'4-hour'},'1d':{timeframe:'day',aggregate:1,label:'daily'}};
function setChartRange(range){if(range!=='1s'&&!CHART_RANGES[range])return;state.chartRange=range;document.querySelectorAll('[data-chart-range]').forEach(b=>{const active=b.dataset.chartRange===range;b.classList.toggle('active',active);b.setAttribute('aria-pressed',active?'true':'false')});const t=state.tokens.get(state.selected);if(t)loadChart(t,range)}
document.addEventListener('click',e=>{const b=e.target.closest('[data-chart-range]');if(b){e.preventDefault();setChartRange(b.dataset.chartRange)}});
function pushLiveChartTick(d){
 if(state.chartRange!=='1s'||!state.selected||(d.mint||d.tokenAddress)!==state.selected)return;
 const tokenAmount=Number(d.tokenAmount),solAmount=Number(d.solAmount);if(!(tokenAmount>0&&solAmount>0))return;
 const price=solAmount/tokenAmount;if(!Number.isFinite(price)||price<=0||!ensureLiveChart())return;
 if(state.liveChartUnit!=='SOL/token'){state.liveChartSeries.setData([]);state.liveChartUnit='SOL/token';state.liveChartCandle=null}
 const second=Math.floor(Date.now()/1000),old=state.liveChartCandle;if(old&&second<old.time)return;
 const candle=old&&second===old.time?{...old,high:Math.max(old.high,price),low:Math.min(old.low,price),close:price}:{time:second,open:price,high:price,low:price,close:price};
 state.liveChartCandle=candle;try{state.liveChartSeries.update(candle);state.liveChartApi.timeScale().scrollToRealTime()}catch{}
 const status=$('#chartStatus');if(status)status.textContent='LIVE · 1-SECOND TRADE CANDLES · SOL/token · sourced only from confirmed on-chain balance deltas via free public RPC.';
}
async function loadChart(t,range=state.chartRange||'1m'){
 const status=$('#chartStatus');if(!ensureLiveChart()){if(status)status.textContent='Chart library unavailable. Refresh the page to retry the TradingView chart library.';return}
 const requestId=++state.chartRequestId;state.liveChartCandle=null;
 if(range==='1s'){state.liveChartUnit='SOL/token';state.liveChartSeries.setData([]);if(status)status.textContent='Waiting for free confirmed Pump.fun / PumpSwap trade events over public Solana RPC. No synthetic ticks are generated.';return}
 const spec=CHART_RANGES[range];if(!spec){if(status)status.textContent='Unsupported chart timeframe.';return}
 state.liveChartUnit='USD';if(!t.pool){if(status)status.textContent='No indexed pool history is available for this token. Live 1-second candles require the metered trade stream.';return}
 const cacheKey=t.pool+':'+range,cached=state.chartCache.get(cacheKey);
 if(cached&&Date.now()-cached.time<60000){if(requestId!==state.chartRequestId||state.selected!==t.mint)return;if(drawChart($('#priceChart'),cached.rows)&&status)status.textContent='GeckoTerminal · '+spec.label+' USD history · cached for responsiveness. Live 1s trades are available in the 1s view.';return}
 try{const url=ENDPOINTS.gecko+'/networks/solana/pools/'+encodeURIComponent(t.pool)+'/ohlcv/'+spec.timeframe+'?aggregate='+spec.aggregate+'&limit=120&currency=usd&token=base';const r=await fetch(url,{headers:{accept:'application/json;version=20230203'},signal:AbortSignal.timeout(9000)});if(!r.ok)throw Error('Candle endpoint '+r.status);const j=await r.json(),rows=j.data?.attributes?.ohlcv_list||[];if(requestId!==state.chartRequestId||state.selected!==t.mint)return;if(!drawChart($('#priceChart'),rows))throw Error('No valid OHLC candles returned');state.chartCache.set(cacheKey,{time:Date.now(),rows});if(state.chartCache.size>30)state.chartCache.delete(state.chartCache.keys().next().value);if(status)status.textContent='GeckoTerminal · '+spec.label+' USD candles. Live 1-second trade candles are a separate view and require the metered stream.'}
 catch(e){if(requestId===state.chartRequestId&&status)status.textContent='Historical '+spec.label+' chart unavailable: '+e.message+'. Try another interval or retry later.'}
}
setInterval(()=>{for(const t of [...state.tokens.values()].filter(x=>x.uri&&!x.metadataLoaded&&!x.metadataBusy&&Date.now()>=(x.metadataRetryAt||0)).slice(0,5))loadMetadata(t);if(!state.selected||!document.body.classList.contains('drawer-open')||state.chartRange!=='1s')return;const s=$('#chartStatus'),c=state.liveChartCandle;if(c&&s)s.textContent='LIVE · 1-SECOND TRADE CANDLES · SOL/token · last event '+Math.max(0,Math.floor(Date.now()-c.time*1000))+'ms ago.'},1000);


/* v27 fast market-data pipeline: GeckoTerminal batched token lookups (up to 30 mints/request). */
state.dexBatchQueue=state.dexBatchQueue||new Map();
state.dexBatchTimer=state.dexBatchTimer||null;
state.dexBatchRunning=state.dexBatchRunning||false;
state.dexNextRequestAt=state.dexNextRequestAt||0;
state.dexBatchStats=state.dexBatchStats||{requests:0,tokens:0,lastMs:0};
function dexPairForMint(pairs,mint){return(pairs||[]).filter(p=>p?.chainId==='solana'&&(p.baseToken?.address===mint||p.quoteToken?.address===mint)).sort((a,b)=>(Number(b.liquidity?.usd)||0)-(Number(a.liquidity?.usd)||0))[0]||null}
function applyDexPair(t,p){
 if(!t||!p)return false;
 const tokenMeta=[p.baseToken,p.quoteToken].find(x=>x?.address===t.mint);
 if(tokenMeta){if(tokenMeta.name)t.name=tokenMeta.name;if(tokenMeta.symbol)t.symbol=tokenMeta.symbol}
 const numeric=(v)=>v==null||v===''||!Number.isFinite(Number(v))?null:Number(v);
 const price=numeric(p.priceUsd),fdv=numeric(p.fdv)??numeric(p.marketCap),liq=numeric(p.liquidity?.usd),v24=numeric(p.volume?.h24),v1=numeric(p.volume?.h1),buys=numeric(p.txns?.h1?.buys),sells=numeric(p.txns?.h1?.sells),change=numeric(p.priceChange?.h1);
 if(price!==null)t.price=price;if(fdv!==null)t.fdv=fdv;if(liq!==null)t.liquidity=liq;if(v24!==null)t.volume24=v24;if(v1!==null)t.volume1h=v1;if(buys!==null)t.buys1h=buys;if(sells!==null)t.sells1h=sells;if(change!==null)t.priceChange1h=change;
 const image=imageValue(p.info?.imageUrl)||imageValue(p.info?.header);if(image)t.image=image;
 t.twitter=t.twitter||p.info?.socials?.find(x=>x.type==='twitter')?.url||null;t.website=t.website||p.info?.websites?.[0]?.url||null;
 t.pool=p.pairAddress||t.pool;if(state.selected===t.mint&&window.POKOBOT_FREE_STREAM)window.POKOBOT_FREE_STREAM.start(t.mint,t.pool||null);t.dex=p.dexId||t.dex;const dexKey=String(p.dexId||'').toLowerCase().replace(/[^a-z0-9]/g,'');const launchpadMap=[['pumpfun','pumpfun','Pump.fun'],['pumpswap','pumpfun','Pump.fun'],['raydiumlaunchlab','raydium_launchlab','Raydium LaunchLab'],['meteoradbc','meteora_dbc','Meteora DBC'],['letsbonk','letsbonk','LetsBonk'],['moonshot','moonshot','Moonshot'],['boop','boop','Boop.fun'],['moonit','moonit','Moonit'],['wavebreak','orca_wavebreak','Orca Wavebreak'],['heaven','heaven','Heaven'],['virtuals','virtuals','Virtuals'],['bags','bags','Bags'],['believe','believe','Believe'],['juppad','juppad','Juppad'],['jupiterstudio','jupiter_studio','Jupiter Studio'],['tokenmill','token_mill','Token Mill']];const launchpadMatch=launchpadMap.find(([needle])=>dexKey.includes(needle));if(launchpadMatch){t.launchpadKey=launchpadMatch[1];t.launchpad=launchpadMatch[2]}t.url=p.url||t.url;
 const created=numeric(p.pairCreatedAt);if(created!==null)t.pairCreatedAt=created;
 t.liquiditySnapshots=t.liquiditySnapshots||[];if(liq!==null&&liq>0){const last=t.liquiditySnapshots[t.liquiditySnapshots.length-1];if(!last||Date.now()-last.time>=15000)t.liquiditySnapshots.push({time:Date.now(),value:liq});t.liquiditySnapshots=t.liquiditySnapshots.filter(x=>Date.now()-x.time<3600000).slice(-24)}
 t.dexChecked=true;t.dexUpdatedAt=Date.now();t.dexRetryAt=0;t.sources.add('GeckoTerminal');return true;
}
function scheduleDexBatch(){
 state.dexBatchQueue=state.dexBatchQueue||new Map();
 if(state.dexBatchTimer||state.dexBatchRunning||!state.dexBatchQueue.size)return;
 const wait=Math.max(120,state.dexNextRequestAt-Date.now());
 state.dexBatchTimer=setTimeout(()=>{state.dexBatchTimer=null;flushDexBatch()},wait);
}
function enrichDex(t,options={}){
 state.dexBatchQueue=state.dexBatchQueue||new Map();
 if(!t?.mint)return Promise.resolve(null);
 const ttl=state.selected===t.mint||state.watch.has(t.mint)?60000:120000;
 if(!options.force&&t.dexUpdatedAt&&Date.now()-t.dexUpdatedAt<ttl)return Promise.resolve(t);
 if(state.dexBusy.has(t.mint))return state.dexBatchQueue.get(t.mint)?.promise||Promise.resolve(t);
 let resolve;const promise=new Promise(r=>resolve=r);
 state.dexBusy.add(t.mint);state.dexBatchQueue.set(t.mint,{token:t,resolve,promise,queuedAt:Date.now()});
 scheduleDexBatch();return promise;
}
/* Legacy batch adapter retired. */

/* Race public metadata gateways instead of serially waiting on each timeout. */
async function loadMetadata(t){
 if(!t?.uri||t.metadataLoaded||t.metadataBusy||Date.now()<(t.metadataRetryAt||0))return;
 t.metadataBusy=true;
 try{
  const urls=imageCandidates(t.uri);const candidates=urls.length?urls:[fastAssetUrl(t.uri)].filter(Boolean);
  if(!candidates.length)throw Error('Unsupported metadata URI');
  const j=await Promise.any(candidates.map(async url=>{const r=await fetch(url,{signal:AbortSignal.timeout(4500)});if(!r.ok)throw Error('Metadata HTTP '+r.status);return r.json()}));
  t.name=t.name||j.name;t.symbol=t.symbol||j.symbol;t.description=j.description||j.descriptionText||t.description||'';
  const file=j.properties?.files?.find(x=>String(x.type||'').startsWith('image/'))?.uri;
  t.image=t.image||imageValue(j.image)||imageValue(j.imageUrl)||imageValue(j.logo)||imageValue(file)||imageValue(j.animation_url)||null;
  t.metadataLoaded=true;t.metadataRetryAt=0;t.theme=narrative(t);
  const observed=state.narrativeEvents?.find(x=>x.mint===t.mint);if(observed)observed.name=t.theme.name;
  render();
 }catch(e){t.metadataLoaded=false;t.metadataRetryAt=Date.now()+20000;t.metadataError=String(e.message||e)}
 finally{t.metadataBusy=false}
}

setInterval(()=>{const now=Date.now(),tokens=[...state.tokens.values()].filter(t=>!state.dexBusy.has(t.mint)&&(!t.dexUpdatedAt||now-t.dexUpdatedAt>=((state.selected===t.mint||state.watch.has(t.mint))?60000:120000)));tokens.sort((a,b)=>((b.mint===state.selected?1:0)+(state.watch.has(b.mint)?1:0))-((a.mint===state.selected?1:0)+(state.watch.has(a.mint)?1:0))||tokenSortCompare(a,b));tokens.slice(0,30).forEach(t=>enrichDex(t))},10000);

/* Coalesce profile fallback lookups into one batch; keep profile artwork even before a pool appears. */
/* Legacy token-profile fallback retired. */


// TradingView Lightweight Charts: minute OHLC history plus one-second
// OHLC bars built only from actual PumpPortal trade events (never synthetic prices).
state.liveChartTicks = state.liveChartTicks || new Map();
state.liveChartApi = null;
state.liveChartSeries = null;
state.liveChartMint = null;
state.liveChartHost = null;
state.liveChartUnit = null;
state.liveChartCandle = null;
function ensureLiveChart(){
  const host=$('#priceChart');
  const lib=window.LightweightCharts;
  if(!host||!lib?.createChart||!lib?.CandlestickSeries)return false;
  if(state.liveChartMint===state.selected&&state.liveChartHost===host&&state.liveChartApi)return true;
  try{state.liveChartApi?.remove()}catch{}
  state.liveChartApi=lib.createChart(host,{
    width:host.clientWidth||520,height:host.clientHeight||155,
    layout:{background:{type:'solid',color:'#0b1012'},textColor:'#93a19a',fontFamily:'DM Mono, monospace'},
    grid:{vertLines:{color:'#1c2628'},horzLines:{color:'#1c2628'}},
    rightPriceScale:{borderColor:'#344039'},timeScale:{borderColor:'#344039',timeVisible:true,secondsVisible:true},
    crosshair:{mode:0},handleScroll:{mouseWheel:true,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:true},handleScale:{mouseWheel:true,pinch:true,axisPressedMouseMove:true,axisDoubleClickReset:true},
    attributionLogo:true
  });
  state.liveChartSeries=state.liveChartApi.addSeries(lib.CandlestickSeries,{
    upColor:'#6ed69b',downColor:'#fa7777',borderUpColor:'#6ed69b',borderDownColor:'#fa7777',
    wickUpColor:'#6ed69b',wickDownColor:'#fa7777',priceLineVisible:true
  });
  state.liveChartMint=state.selected;state.liveChartHost=host;state.liveChartCandle=null;
  if(typeof ResizeObserver!=='undefined'){
    state.liveChartResize?.disconnect();
    state.liveChartResize=new ResizeObserver(entries=>{const e=entries[0];if(e&&state.liveChartApi)state.liveChartApi.applyOptions({width:Math.max(1,Math.floor(e.contentRect.width)),height:Math.max(1,Math.floor(e.contentRect.height))})});
    state.liveChartResize.observe(host);
  }
  return true;
}
function drawChart(host,rows){
  if(!ensureLiveChart())return false;
  const data=rows.map(r=>({time:Number(r[0]),open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4])}))
    .filter(x=>Number.isFinite(x.time)&&[x.open,x.high,x.low,x.close].every(Number.isFinite))
    .sort((x,y)=>x.time-y.time);
  if(!data.length)return false;
  state.liveChartSeries.setData(data);
  state.liveChartApi.timeScale().fitContent();
  state.liveChartUnit='USD';return true;
}
function pushLiveChartTick(d){
  if(!state.selected||(d.mint||d.tokenAddress)!==state.selected)return;
  const tokenAmount=Number(d.tokenAmount),solAmount=Number(d.solAmount);
  if(!(tokenAmount>0&&solAmount>0))return;
  const price=solAmount/tokenAmount;
  if(!Number.isFinite(price)||price<=0||!ensureLiveChart())return;
  if(state.liveChartUnit!=='SOL/token'){
    state.liveChartSeries.setData([]);
    state.liveChartUnit='SOL/token';state.liveChartCandle=null;
  }
  const second=Math.floor(Date.now()/1000),old=state.liveChartCandle;
  if(old&&second<old.time)return;
  const candle=old&&second===old.time
    ?{...old,high:Math.max(old.high,price),low:Math.min(old.low,price),close:price}
    :{time:second,open:price,high:price,low:price,close:price};
  state.liveChartCandle=candle;
  try{state.liveChartSeries.update(candle);state.liveChartApi.timeScale().scrollToRealTime()}catch{}
  const status=$('#chartStatus');
  if(status)status.textContent='LIVE · 1-SECOND TRADE CANDLES · SOL/token · updated from confirmed on-chain balance deltas via free public RPC. Historical USD candles are replaced when live ticks begin.';
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-chart-zoom]');if(!b||!state.liveChartApi)return;const scale=state.liveChartApi.timeScale(),range=scale.getVisibleLogicalRange();if(b.dataset.chartZoom==='fit'){scale.fitContent();return}if(b.dataset.chartZoom==='reset'){scale.fitContent();try{state.liveChartApi.priceScale('right').applyOptions({autoScale:true})}catch{}return}if(!range)return;const center=(range.from+range.to)/2,width=Math.max(5,range.to-range.from),factor=b.dataset.chartZoom==='in'?.72:1.38,next=width*factor;scale.setVisibleLogicalRange({from:center-next/2,to:center+next/2})});
state.chartRange=state.chartRange||'1m';
state.chartRequestId=state.chartRequestId||0;
state.chartCache=state.chartCache||new Map();
function setChartRange(range){if(range!=='1s'&&!CHART_RANGES[range])return;state.chartRange=range;document.querySelectorAll('[data-chart-range]').forEach(b=>{const active=b.dataset.chartRange===range;b.classList.toggle('active',active);b.setAttribute('aria-pressed',active?'true':'false')});const t=state.tokens.get(state.selected);if(t)loadChart(t,range)}
document.addEventListener('click',e=>{const b=e.target.closest('[data-chart-range]');if(b){e.preventDefault();setChartRange(b.dataset.chartRange)}});
function pushLiveChartTick(d){
 if(state.chartRange!=='1s'||!state.selected||(d.mint||d.tokenAddress)!==state.selected)return;
 const tokenAmount=Number(d.tokenAmount),solAmount=Number(d.solAmount);if(!(tokenAmount>0&&solAmount>0))return;
 const price=solAmount/tokenAmount;if(!Number.isFinite(price)||price<=0||!ensureLiveChart())return;
 if(state.liveChartUnit!=='SOL/token'){state.liveChartSeries.setData([]);state.liveChartUnit='SOL/token';state.liveChartCandle=null}
 const second=Math.floor(Date.now()/1000),old=state.liveChartCandle;if(old&&second<old.time)return;
 const candle=old&&second===old.time?{...old,high:Math.max(old.high,price),low:Math.min(old.low,price),close:price}:{time:second,open:price,high:price,low:price,close:price};
 state.liveChartCandle=candle;try{state.liveChartSeries.update(candle);state.liveChartApi.timeScale().scrollToRealTime()}catch{}
 const status=$('#chartStatus');if(status)status.textContent='LIVE · 1-SECOND TRADE CANDLES · SOL/token · sourced only from confirmed on-chain balance deltas via free public RPC.';
}
async function loadChart(t,range=state.chartRange||'1m'){
 const status=$('#chartStatus');if(!ensureLiveChart()){if(status)status.textContent='Chart library unavailable. Refresh the page to retry the TradingView chart library.';return}
 const requestId=++state.chartRequestId;state.liveChartCandle=null;
 if(range==='1s'){state.liveChartUnit='SOL/token';state.liveChartSeries.setData([]);if(status)status.textContent='Waiting for free confirmed Pump.fun / PumpSwap trade events over public Solana RPC. No synthetic ticks are generated.';return}
 const spec=CHART_RANGES[range];if(!spec){if(status)status.textContent='Unsupported chart timeframe.';return}
 state.liveChartUnit='USD';if(!t.pool){if(status)status.textContent='No indexed pool history is available for this token. Live 1-second candles require the metered trade stream.';return}
 const cacheKey=t.pool+':'+range,cached=state.chartCache.get(cacheKey);
 if(cached&&Date.now()-cached.time<60000){if(requestId!==state.chartRequestId||state.selected!==t.mint)return;if(drawChart($('#priceChart'),cached.rows)&&status)status.textContent='GeckoTerminal · '+spec.label+' USD history · cached for responsiveness. Live 1s trades are available in the 1s view.';return}
 try{const url=ENDPOINTS.gecko+'/networks/solana/pools/'+encodeURIComponent(t.pool)+'/ohlcv/'+spec.timeframe+'?aggregate='+spec.aggregate+'&limit=120&currency=usd&token=base';const r=await fetch(url,{headers:{accept:'application/json;version=20230203'},signal:AbortSignal.timeout(9000)});if(!r.ok)throw Error('Candle endpoint '+r.status);const j=await r.json(),rows=j.data?.attributes?.ohlcv_list||[];if(requestId!==state.chartRequestId||state.selected!==t.mint)return;if(!drawChart($('#priceChart'),rows))throw Error('No valid OHLC candles returned');state.chartCache.set(cacheKey,{time:Date.now(),rows});if(state.chartCache.size>30)state.chartCache.delete(state.chartCache.keys().next().value);if(status)status.textContent='GeckoTerminal · '+spec.label+' USD candles. Live 1-second trade candles are a separate view and require the metered stream.'}
 catch(e){if(requestId===state.chartRequestId&&status)status.textContent='Historical '+spec.label+' chart unavailable: '+e.message+'. Try another interval or retry later.'}
}
setInterval(()=>{for(const t of [...state.tokens.values()].filter(x=>x.uri&&!x.metadataLoaded&&!x.metadataBusy&&Date.now()>=(x.metadataRetryAt||0)).slice(0,5))loadMetadata(t);if(!state.selected||!document.body.classList.contains('drawer-open')||state.chartRange!=='1s')return;const s=$('#chartStatus'),c=state.liveChartCandle;if(c&&s)s.textContent='LIVE · 1-SECOND TRADE CANDLES · SOL/token · last event '+Math.max(0,Math.floor(Date.now()-c.time*1000))+'ms ago.'},1000);


/* v27 fast market-data pipeline: GeckoTerminal batched token lookups (up to 30 mints/request). */
state.dexBatchQueue=state.dexBatchQueue||new Map();
state.dexBatchTimer=state.dexBatchTimer||null;
state.dexBatchRunning=state.dexBatchRunning||false;
state.dexNextRequestAt=state.dexNextRequestAt||0;
state.dexBatchStats=state.dexBatchStats||{requests:0,tokens:0,lastMs:0};
function applyGeckoToken(t,token,included=[]){
 if(!t||!token)return false;
 const a=token.attributes||{},topIds=new Set(token.relationships?.top_pools?.data?.map(x=>x.id)||[]);
 const pool=(included||[]).filter(x=>x?.type==='pool'&&topIds.has(x.id)).sort((x,y)=>(Number(y.attributes?.reserve_in_usd)||0)-(Number(x.attributes?.reserve_in_usd)||0))[0]||null;
 const p=pool?.attributes||{},num=v=>v==null||v===''||!Number.isFinite(Number(v))?null:Number(v);
 const price=num(a.price_usd)??num(p.token_price_usd)??num(p.base_token_price_usd),fdv=num(a.fdv_usd)??num(p.fdv_usd),cap=num(a.market_cap_usd)??num(p.market_cap_usd),liq=num(p.reserve_in_usd)??num(a.total_reserve_in_usd),v24=num(p.volume_usd?.h24)??num(a.volume_usd?.h24),v1=num(p.volume_usd?.h1),buys=num(p.transactions?.h1?.buys),sells=num(p.transactions?.h1?.sells),change=num(p.price_change_percentage?.h1);
 if(a.name)t.name=a.name;if(a.symbol)t.symbol=a.symbol;
 if(price!==null)t.price=price;if(fdv!==null)t.fdv=fdv;if(cap!==null)t.marketCap=cap;if(liq!==null)t.liquidity=liq;if(v24!==null)t.volume24=v24;if(v1!==null)t.volume1h=v1;if(buys!==null)t.buys1h=buys;if(sells!==null)t.sells1h=sells;if(change!==null)t.priceChange1h=change;
 const image=imageValue(a.image_url);if(image&&!t.image)t.image=image;
 const poolAddress=p.address||pool?.id?.split('_').pop()||null;if(poolAddress){t.pool=poolAddress;if(state.selected===t.mint&&window.POKOBOT_FREE_STREAM)window.POKOBOT_FREE_STREAM.start(t.mint,t.pool)}
 if(p.name)t.poolName=p.name;
 const dexId=String(pool?.relationships?.dex?.data?.id||'').toLowerCase();if(dexId)t.dex=dexId;
 const dexKey=dexId.replace(/[^a-z0-9]/g,''),launchpadMap=[['pumpfun','pumpfun','Pump.fun'],['pumpswap','pumpfun','Pump.fun'],['raydiumlaunchlab','raydium_launchlab','Raydium LaunchLab'],['meteoradbc','meteora_dbc','Meteora DBC'],['letsbonk','letsbonk','LetsBonk'],['moonshot','moonshot','Moonshot'],['moonit','moonit','Moonit'],['boop','boop','Boop.fun'],['wavebreak','orca_wavebreak','Orca Wavebreak'],['heaven','heaven','Heaven'],['virtuals','virtuals','Virtuals'],['bags','bags','Bags'],['believe','believe','Believe'],['juppad','juppad','Juppad'],['jupiterstudio','jupiter_studio','Jupiter Studio'],['tokenmill','token_mill','Token Mill']],lp=launchpadMap.find(([needle])=>dexKey.includes(needle));
 if(lp&&(!t.launchpadKey||t.launchpadKey==='other'||(t.launchpadKey==='meteora_dbc'&&lp[1]!=='meteora_dbc'))){t.launchpadKey=lp[1];t.launchpad=lp[2]}
 const created=Date.parse(p.pool_created_at||'');if(Number.isFinite(created)&&created>0)t.pairCreatedAt=created;
 if(liq!==null&&liq>0){t.liquiditySnapshots=t.liquiditySnapshots||[];const last=t.liquiditySnapshots[t.liquiditySnapshots.length-1];if(!last||Date.now()-last.time>=15000)t.liquiditySnapshots.push({time:Date.now(),value:liq});t.liquiditySnapshots=t.liquiditySnapshots.filter(x=>Date.now()-x.time<3600000).slice(-24)}
 if(poolAddress)t.url='https://www.geckoterminal.com/solana/pools/'+poolAddress;
 t.dexChecked=true;t.dexUpdatedAt=Date.now();t.dexRetryAt=0;t.sources.add('GeckoTerminal');return true;
}
function scheduleDexBatch(){
 state.dexBatchQueue=state.dexBatchQueue||new Map();
 if(state.dexBatchTimer||state.dexBatchRunning||!state.dexBatchQueue.size)return;
 const wait=Math.max(120,state.dexNextRequestAt-Date.now());
 state.dexBatchTimer=setTimeout(()=>{state.dexBatchTimer=null;flushDexBatch()},wait);
}
async function flushDexBatch(){
 if(state.dexBatchRunning||!state.dexBatchQueue.size)return;
 if(Date.now()<state.dexNextRequestAt){scheduleDexBatch();return}
 state.dexBatchRunning=true;const batch=[...state.dexBatchQueue.entries()].slice(0,30);
 for(const [mint] of batch)state.dexBatchQueue.delete(mint);
 const started=performance.now();
 try{
  const mints=batch.map(([mint])=>mint),url=ENDPOINTS.gecko+'/networks/solana/tokens/multi/'+mints.map(encodeURIComponent).join(',')+'?include=top_pools';
  const response=await fetch(url,{signal:AbortSignal.timeout(10000),headers:{accept:'application/json;version=20230203'}});
  if(!response.ok)throw Error('GeckoTerminal multi-token '+response.status);
  const payload=await response.json();if(!Array.isArray(payload.data))throw Error('Unexpected GeckoTerminal multi-token response');
  const byMint=new Map(payload.data.map(item=>[item.attributes?.address||String(item.id||'').replace(/^solana_/,'').toLowerCase(),item])),included=payload.included||[];let updated=0;
  for(const [mint,item] of batch){const token=byMint.get(mint)||byMint.get(mint.toLowerCase());if(token&&applyGeckoToken(item.token,token,included))updated++;else{item.token.dexRetryAt=Date.now()+60000;item.token.dexChecked=false}state.dexBusy.delete(mint);item.resolve(token?item.token:null)}
  state.dexBatchStats.requests++;state.dexBatchStats.tokens+=batch.length;state.dexBatchStats.lastMs=Math.round(performance.now()-started);
  setSource('dexStatus','GeckoTerminal · batched '+updated+'/'+batch.length+' tokens · '+state.dexBatchStats.lastMs+'ms','good');if(updated)render();
 }catch(error){for(const [mint,item] of batch){item.token.dexRetryAt=Date.now()+60000;state.dexBusy.delete(mint);item.resolve(null)}setSource('dexStatus','GeckoTerminal · batch retry scheduled','wait')}
 finally{state.dexBatchRunning=false;state.dexNextRequestAt=Date.now()+8000;if(state.dexBatchQueue.size)scheduleDexBatch()}
}
function enrichDex(t,options={}){
 state.dexBatchQueue=state.dexBatchQueue||new Map();
 if(!t?.mint)return Promise.resolve(null);
 const ttl=state.selected===t.mint||state.watch.has(t.mint)?60000:120000;
 if(!options.force&&t.dexUpdatedAt&&Date.now()-t.dexUpdatedAt<ttl)return Promise.resolve(t);
 if(state.dexBusy.has(t.mint))return state.dexBatchQueue.get(t.mint)?.promise||Promise.resolve(t);
 let resolve;const promise=new Promise(r=>resolve=r);
 state.dexBusy.add(t.mint);state.dexBatchQueue.set(t.mint,{token:t,resolve,promise,queuedAt:Date.now()});
 scheduleDexBatch();return promise;
}
/* Legacy batch adapter retired. */

/* Race public metadata gateways instead of serially waiting on each timeout. */
async function loadMetadata(t){
 if(!t?.uri||t.metadataLoaded||t.metadataBusy||Date.now()<(t.metadataRetryAt||0))return;
 t.metadataBusy=true;
 try{
  const urls=imageCandidates(t.uri);const candidates=urls.length?urls:[fastAssetUrl(t.uri)].filter(Boolean);
  if(!candidates.length)throw Error('Unsupported metadata URI');
  const j=await Promise.any(candidates.map(async url=>{const r=await fetch(url,{signal:AbortSignal.timeout(4500)});if(!r.ok)throw Error('Metadata HTTP '+r.status);return r.json()}));
  t.name=t.name||j.name;t.symbol=t.symbol||j.symbol;t.description=j.description||j.descriptionText||t.description||'';
  const file=j.properties?.files?.find(x=>String(x.type||'').startsWith('image/'))?.uri;
  t.image=t.image||imageValue(j.image)||imageValue(j.imageUrl)||imageValue(j.logo)||imageValue(file)||imageValue(j.animation_url)||null;
  t.metadataLoaded=true;t.metadataRetryAt=0;t.theme=narrative(t);
  const observed=state.narrativeEvents?.find(x=>x.mint===t.mint);if(observed)observed.name=t.theme.name;
  render();
 }catch(e){t.metadataLoaded=false;t.metadataRetryAt=Date.now()+20000;t.metadataError=String(e.message||e)}
 finally{t.metadataBusy=false}
}

setInterval(()=>{const now=Date.now(),tokens=[...state.tokens.values()].filter(t=>!state.dexBusy.has(t.mint)&&(!t.dexUpdatedAt||now-t.dexUpdatedAt>=((state.selected===t.mint||state.watch.has(t.mint))?60000:120000)));tokens.sort((a,b)=>((b.mint===state.selected?1:0)+(state.watch.has(b.mint)?1:0))-((a.mint===state.selected?1:0)+(state.watch.has(a.mint)?1:0))||tokenSortCompare(a,b));tokens.slice(0,30).forEach(t=>enrichDex(t))},10000);

/* Coalesce profile fallback lookups into one batch; keep profile artwork even before a pool appears. */
async function pollGeckoNewPoolsFallback(){
 if(Date.now()-(state.lastGeckoFallbackPoll||0)<60000)return;
 state.lastGeckoFallbackPoll=Date.now();
 try{
  const response=await fetch(ENDPOINTS.gecko+'/networks/solana/new_pools?include=base_token,quote_token,dex&page=2',{signal:AbortSignal.timeout(9000),headers:{accept:'application/json;version=20230203'}});
  if(!response.ok)throw Error('GeckoTerminal new-pools page 2 '+response.status);
  const payload=await response.json(),included=new Map((payload.included||[]).map(x=>[x.id,x]));let added=0;
  for(const pool of payload.data||[]){
   const rel=pool.relationships||{},baseRef=rel.base_token?.data,base=included.get(baseRef?.id)?.attributes||{},mint=base.address||String(baseRef?.id||'').replace(/^solana_/,'');
   if(!mint||['So11111111111111111111111111111111111111112','EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v','Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'].includes(mint))continue;
   const t=state.tokens.get(mint)||mergeToken({mint,name:base.name||'Indexing token…',symbol:base.symbol||'—',source:'GeckoTerminal',sources:['GeckoTerminal']});
   const synthetic={id:'solana_'+mint,type:'token',attributes:{...base,price_usd:pool.attributes?.base_token_price_usd,fdv_usd:pool.attributes?.fdv_usd,total_reserve_in_usd:pool.attributes?.reserve_in_usd,volume_usd:pool.attributes?.volume_usd},relationships:{top_pools:{data:[{id:pool.id}]}}};
   if(applyGeckoToken(t,synthetic,[pool])){added++;if(!t.metadataLoaded&&t.uri)loadMetadata(t)}
  }
  if(added){setSource('dexStatus','GeckoTerminal · fallback page indexed '+added+' pool tokens','good');render()}
 }catch(error){setSource('dexStatus','GeckoTerminal · recent-pool fallback unavailable','wait')}
}


// SOL SCOUT CORE bridge: existing first-party scanners publish into one shared local intelligence store.
(function(){
 window.POKOBOT_STATE=state;
 const core=window.SOL_SCOUT_CORE;
 if(!core||window.__SOL_SCOUT_CORE_BRIDGED)return;
 window.__SOL_SCOUT_CORE_BRIDGED=true;
 core.registerModule('token-index',async()=>{
  const rows=[...state.tokens.values()].slice(0,250);
  await Promise.all(rows.map(t=>core.putEntity('token',t.mint,{
   mint:t.mint,name:t.name||null,symbol:t.symbol||null,price:t.price??null,
   liquidity:t.liquidity??null,fdv:t.fdv??null,volume24:t.volume24??null,
   theme:t.theme?.name||null,source:t.source||null,observedAt:Date.now()
  },Array.from(t.sources||[t.source||'browser-observation']).map(source=>({source,verified:false,classification:'SOURCE-OBSERVED'})))));
  return {indexed:rows.length,total:state.tokens.size};
 },{intervalMs:10000,priority:10});
 core.registerModule('wallet-memory',async()=>{
  const entries=Object.entries(state.walletStats||{}).slice(0,500);
  await Promise.all(entries.map(([wallet,stats])=>core.putEntity('wallet',wallet,{
   wallet,buys:Number(stats.buys)||0,sells:Number(stats.sells)||0,
   tokenCount:Object.keys(stats.tokens||{}).length,tokenMints:Object.keys(stats.tokens||{}).slice(0,100),lastSeen:Number(stats.lastSeen)||null,
   themes:stats.themes||{},firstSeen:Number(stats.firstSeen)||null
  },[{source:'first-party observed trade stream',verified:false}])));
  return {wallets:entries.length};
 },{intervalMs:30000,priority:5});
 core.registerModule('narrative-memory',async()=>{
  const events=(state.narrativeEvents||[]).slice(-1000);
  await core.snapshot('narratives',events,{source:'first-party token metadata classification',verified:false});
  return {events:events.length};
 },{intervalMs:30000,priority:4});
 core.registerModule('risk-index',async()=>{
  const rows=[...state.tokens.values()].slice(0,150),now=Date.now();
  for(const t of rows){
   if(Number.isFinite(Number(t.liquidity))&&Number(t.liquidity)>0){t.liquiditySnapshots=Array.isArray(t.liquiditySnapshots)?t.liquiditySnapshots:[];const last=t.liquiditySnapshots.at(-1);if(!last||now-last.time>=30000){t.liquiditySnapshots.push({time:now,value:Number(t.liquidity)});t.liquiditySnapshots=t.liquiditySnapshots.slice(-120)}}
   const signals={};
   if(t.liquidity!=null&&t.liquidity!==''&&Number.isFinite(Number(t.liquidity)))signals.liquidityFragility=Number(t.liquidity)<10000?1:Number(t.liquidity)<25000?.65:Number(t.liquidity)<50000?.35:0;
   if(Number.isFinite(Number(t.sells1h))&&Number.isFinite(Number(t.buys1h))&&Number(t.sells1h)+Number(t.buys1h)>0)signals.sellPressure=Number(t.sells1h)/(Number(t.sells1h)+Number(t.buys1h));
   if(t.metadataError)signals.metadataRisk=.5;
   const risk=core.scoreRisk(signals);
   await core.putEntity('risk',t.mint,{mint:t.mint,...risk,signals,assessedAt:Date.now()},
    [{source:'first-party observed market data',verified:false}]);
  }
  return {assessed:rows.length};
 },{intervalMs:15000,priority:9});

 core.registerModule('wallet-cohort-graph',async()=>{
  const cutoff=Date.now()-600000,groups=new Map(),wallets=new Map();
  for(const trade of (state.trades||[])){if(trade.type!=='buy'||trade.time<cutoff||!trade.wallet||!trade.mint)continue;
   if(!groups.has(trade.mint))groups.set(trade.mint,new Map());
   const group=groups.get(trade.mint);group.set(trade.wallet,(group.get(trade.wallet)||0)+1);
   if(!wallets.has(trade.wallet))wallets.set(trade.wallet,{mints:new Set(),buys:0,lastSeen:0});
   const profile=wallets.get(trade.wallet);profile.mints.add(trade.mint);profile.buys++;profile.lastSeen=Math.max(profile.lastSeen,trade.time||0);
  }
  const edges=new Map();for(const [mint,participants] of groups){const list=[...participants.keys()];for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){const key=[list[i],list[j]].sort().join('|');if(!edges.has(key))edges.set(key,{wallets:[list[i],list[j]],mints:new Set(),coBuys:0});const edge=edges.get(key);edge.mints.add(mint);edge.coBuys+=Math.min(participants.get(list[i]),participants.get(list[j]));}}
  const saved=[];for(const [wallet,p] of wallets){const data={wallet,observedMints:[...p.mints],observedMintCount:p.mints.size,buysInWindow:p.buys,lastObservedAt:p.lastSeen,windowMs:600000,scope:'current browser-observed trade sample'};const signature=JSON.stringify(data);if(state.__walletGraphFingerprints?.get(wallet)===signature)continue;state.__walletGraphFingerprints=state.__walletGraphFingerprints||new Map();state.__walletGraphFingerprints.set(wallet,signature);await core.putEntity('wallet-cohort',wallet,data,[{source:'PumpPortal trade events observed in this browser',verified:false}]);saved.push(wallet)}
  const clusters=[];for(const edge of edges.values()){if(edge.mints.size<2)continue;const data={wallets:edge.wallets,sharedMints:[...edge.mints],sharedMintCount:edge.mints.size,coBuyEvents:edge.coBuys,windowMs:600000,classification:'REPEATED CO-BUY CORRELATION',warning:'Correlation only; does not establish common ownership or coordination.'};const key=edge.wallets.join(':');await core.putEntity('wallet-cohort-edge',key,data,[{source:'PumpPortal trade events observed in this browser',verified:false}]);clusters.push(data)}
  return {walletProfiles:saved.length,coBuyEdges:clusters.length,scope:'rolling 10 minute observed sample'};
 },{intervalMs:12000,priority:8,timeoutMs:10000});
 core.registerModule('watchtower',async()=>{
  const rows=[...state.tokens.values()].filter(t=>state.watch.has(t.mint)||state.selected===t.mint).slice(0,100),now=Date.now(),alerts=[];
  state.__watchtowerFingerprints=state.__watchtowerFingerprints||new Map();
  for(const t of rows){const liq=Number(t.liquidity),vol=Number(t.volume1h),sells=Number(t.sells1h),buys=Number(t.buys1h),signals=[];
   if(Number.isFinite(liq)&&liq>0&&t.liquiditySnapshots?.length>=2){const a=t.liquiditySnapshots[0],b=t.liquiditySnapshots.at(-1);if(a.value>0&&(a.value-b.value)/a.value>=.2)signals.push({code:'WATCH_LIQUIDITY_DROP',level:'HIGH',detail:'Observed liquidity down '+(((a.value-b.value)/a.value)*100).toFixed(1)+'% since earliest retained snapshot.'})}
   if(Number.isFinite(sells)&&Number.isFinite(buys)&&sells+buys>=10&&sells/(sells+buys)>=.7)signals.push({code:'WATCH_SELL_PRESSURE',level:'HIGH',detail:'Provider-reported 1h sells are '+(sells/(sells+buys)*100).toFixed(1)+'% of buy/sell count.'});
   if(Number.isFinite(vol)&&Number.isFinite(liq)&&liq>0&&vol/liq>=3)signals.push({code:'WATCH_TURNOVER',level:'REVIEW',detail:'Reported 1h volume is '+(vol/liq).toFixed(1)+'x indexed liquidity.'});
   const fingerprint=JSON.stringify(signals.map(x=>x.code));if(signals.length&&state.__watchtowerFingerprints.get(t.mint)!==fingerprint){state.__watchtowerFingerprints.set(t.mint,fingerprint);for(const signal of signals){const alert={mint:t.mint,name:t.name||t.symbol||t.mint,at:now,...signal};await core.putEntity('watch-alert',t.mint+':'+signal.code,alert,[{source:'POKOBOT watchtower; observed browser/provider data',verified:false}]);core.emit('watchtower:alert',alert);alerts.push(alert)}}
  }
  return {monitored:rows.length,newAlerts:alerts.length};
 },{intervalMs:10000,priority:10,timeoutMs:10000});

 core.on('core:error',event=>{const el=document.getElementById('coreRuntimeStatus');if(el)el.textContent='CORE DEGRADED · '+event.payload.source});
 core.on('core:cycle',event=>{const el=document.getElementById('coreRuntimeStatus');if(el)el.textContent='CORE ONLINE · '+event.payload.modules+' modules · '+event.payload.completed+' completed'});
 core.start();
})();
