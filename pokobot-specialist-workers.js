/* POKOBOT browser agent coordinator.
 * Ten persistent Web Workers analyse one in-memory snapshot in parallel.
 * No fetch/XHR/WebSocket/AI/server requests. Existing PumpPortal + selected-token
 * confirmed RPC streams remain the only live inputs.
 */
(()=>{'use strict';
const roles=['market','wallet','narrative','risk','crypto','chart','new-pairs','market-replica','risk-replica','data-quality'];
const labels={market:'MARKET RADAR',wallet:'WALLET RADAR',narrative:'NARRATIVE RADAR',risk:'RISK SENTINEL',crypto:'CRYPTO INTELLIGENCE',chart:'CHART INTELLIGENCE', 'new-pairs':'NEW-PAIR INTELLIGENCE','market-replica':'MARKET REPLICA','risk-replica':'RISK REPLICA','data-quality':'DATA QUALITY SENTINEL'};
const $=id=>document.getElementById(id),set=(id,v)=>{const el=$(id);if(el)el.textContent=String(v)};
const short=(v,max=26)=>String(v||'—').slice(0,max);
const workers=new Map();let runId=0,completed=0,lastRun=0,timer=null,running=false;
function workerFor(role){if(workers.has(role))return workers.get(role);if(typeof Worker==='undefined')return null;const w=new Worker('./workers/browser/'+role+'.js');w.onmessage=e=>receive(role,e.data||{});w.onerror=()=>{set('specialistWorkerStatus','LOCAL WORKER ERROR');set('specialistWorkerUpdated',labels[role]+' failed to start; other roles continue')};workers.set(role,w);return w}
function receive(role,message){if(message.runId!==runId)return;const r=message.result||{};completed++;const lead=r.leaders?.[0];switch(role){
case'market':set('specialistMarketCount',(r.scanned||0)+' scanned');set('specialistMarketLead',lead?short(lead.name)+' · score '+lead.score:'No live token observations');break;
case'wallet':set('specialistWalletCount',(r.uniqueWallets||0)+' wallets');set('specialistWalletLead',(r.repeatBuyers||0)+' repeat buyers · '+(r.eventsScanned||0)+' recent events');break;
case'narrative':set('specialistNarrativeCount',(r.trackedNarratives||0)+' themes');set('specialistNarrativeLead',lead?short(lead.name)+' · '+Math.round(lead.volume1h||0)+' 1h volume':'No classified live themes');break;
case'risk':set('specialistRiskCount',(r.flaggedCount||0)+' flagged');set('specialistRiskLead',(r.critical||0)+' critical · '+(r.scanned||0)+' tokens checked');break;
case'crypto':set('specialistCryptoCount',(r.scanned||0)+' assets · '+(r.flagged||0)+' flagged');set('specialistCryptoLead',lead?short(lead.name)+' · score '+lead.score+' · '+(lead.flags?.length||0)+' flags':'No ranked live assets');break;
case'chart':set('specialistChartCount',(r.candles||0)+' candles');set('specialistChartLead',r.mint?short(r.mint,18)+' · '+r.trend+' · '+(r.momentum==null?'change unknown':r.momentum+'%'):'Open a token to analyse its live chart');break;
case'new-pairs':set('specialistPairCount',(r.newWithin24h||0)+' first seen <24h');set('specialistPairLead',lead?short(lead.name)+' · '+(lead.ageMinutes??'?')+'m · '+lead.launchpad:'No recent observed launches');break;
case'market-replica':set('specialistMarketReplicaCount',(r.scanned||0)+' rescored');set('specialistMarketReplicaLead',lead?'Independent lead '+short(lead.mint,18)+' · '+lead.score:'No replica ranking');break;
case'risk-replica':set('specialistRiskReplicaCount',(r.flaggedCount||0)+' flags');set('specialistRiskReplicaLead',(r.critical||0)+' critical · independent rule set');break;
case'data-quality':set('specialistQualityCount',r.health||'UNKNOWN');set('specialistQualityLead',(r.metricCompletenessPct==null?'Coverage unknown':r.metricCompletenessPct+'% metrics present')+' · '+(r.staleTokenRows||0)+' stale · '+(r.invalidMetricRows||0)+' invalid');break;
}
if(completed>=roles.length){running=false;set('specialistWorkerStatus','10 LOCAL WORKERS · NO SERVER');set('specialistConsensus','Parallel agent pass complete · independent market/risk replicas enabled');set('specialistWorkerUpdated','Browser analysis · '+new Date(lastRun).toLocaleTimeString()+' · '+completed+'/10 agents · no extra API usage')}
}
function snapshot(){const s=window.POKOBOT_STATE;if(!s?.tokens)return null;const now=Date.now(),tokens=[...s.tokens.values()].slice(0,400).map(t=>({mint:t.mint,name:t.name,symbol:t.symbol,theme:t.theme?{name:t.theme.name}:null,narrative:t.narrative,launchpad:t.launchpad,firstSeenAt:t.firstSeenAt,launchObservedAt:t.launchObservedAt,poolCreatedAt:t.poolCreatedAt,createdAt:t.createdAt,lastSeenAt:t.dexUpdatedAt||t.lastSeenAt,liquidity:t.liquidity??null,volume1h:t.volume1h??null,volume24:t.volume24??null,priceChange1h:t.priceChange1h??null,fdv:t.fdv??null,buys1h:t.buys1h??null,sells1h:t.sells1h??null}));
const trades=(s.trades||[]).slice(-1200).map(x=>({wallet:x.wallet,mint:x.mint,type:x.type,time:x.time}));
const selected=s.selected||null,candles=selected&&window.POKOBOT_NATIVE_CHART?.getCandles?window.POKOBOT_NATIVE_CHART.getCandles(selected,'1m').slice(-120):[];
return{now,tokens,trades,selectedMint:selected,candles};
}
function run(){if(running||document.visibilityState==='hidden')return;const panel=$('specialistWorkersPanel');if(!panel)return;const data=snapshot();if(!data){set('specialistWorkerStatus','WAITING FOR LIVE APP STATE');return}running=true;completed=0;lastRun=Date.now();runId++;set('specialistWorkerStatus','10 AGENTS RUNNING IN PARALLEL');set('specialistWorkerUpdated','One shared browser snapshot · no server request');
for(const role of roles){const w=workerFor(role);if(!w){running=false;set('specialistWorkerStatus','WEB WORKERS UNAVAILABLE');set('specialistWorkerUpdated','This browser does not support background workers.');return}w.postMessage({...data,runId})}
}
function init(){if(!$('specialistWorkersPanel'))return;run();if(!timer)timer=setInterval(run,15000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')run()});}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
window.POKOBOT_SPECIALIST_WORKERS=Object.freeze({run,roles:[...roles],get status(){return{roles:roles.length,workers:workers.size,running,completed,lastRun,serverRequests:0}}});
})();
