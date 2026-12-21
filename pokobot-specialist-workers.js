/* POKOBOT Specialist Workers UI v1.8
 * One bounded Cloudflare overview request every five minutes. No per-worker polling.
 */
(()=>{'use strict';
const ENDPOINT='https://pokobot-intel.calebpoko12.workers.dev/api/intel/overview';
const $=id=>document.getElementById(id);
let timer=null,inFlight=false,lastFetch=0;
const set=(id,value)=>{const el=$(id);if(el)el.textContent=value};
const short=(v,max=30)=>String(v||'—').slice(0,max);
function render(data){
 const market=data.market||{},wallets=data.wallets||{},narratives=data.narratives||{},risk=data.risk||{},crypto=data.crypto||{},charts=data.charts||{},pairs=data.newPairs||{},consensus=data.consensus||{};
 const marketLead=market.leaders?.[0],walletLead=wallets.leaders?.[0],narrativeLead=narratives.leaders?.[0],cryptoLead=crypto.leaders?.[0],chartLead=charts.leaders?.[0],pairLead=pairs.leaders?.[0];
 set('specialistMarketCount',String(market.scanned??0)+' scanned');
 set('specialistMarketLead',marketLead?short(marketLead.name)+' · score '+Number(marketLead.score||0).toFixed(0):'No ranked market observations');
 set('specialistWalletCount',String(wallets.uniqueWallets??0)+' wallets');
 set('specialistWalletLead',String(wallets.repeatBuyers??0)+' repeat buyers · '+String(wallets.eventsScanned??0)+' events');
 set('specialistNarrativeCount',String(narratives.trackedNarratives??0)+' themes');
 set('specialistNarrativeLead',narrativeLead?short(narrativeLead.name)+' · '+Number(narrativeLead.volume1h||0).toLocaleString(undefined,{maximumFractionDigits:0})+' 1h vol':'No classified narratives');
 set('specialistRiskCount',String(risk.flaggedCount??0)+' flagged');
 set('specialistRiskLead',String(risk.critical??0)+' critical · '+String(risk.scanned??0)+' tokens checked');
 set('specialistCryptoCount',String(crypto.scanned??0)+' assets · '+String(crypto.flagged??0)+' flagged');
 set('specialistCryptoLead',cryptoLead?short(cryptoLead.name)+' · score '+Number(cryptoLead.score||0).toFixed(0)+' · '+(cryptoLead.flags?.length||0)+' flags':'No ranked crypto observations');
 set('specialistChartCount',String(charts.tokensAnalysed??0)+' assets · '+String(charts.snapshotRows??0)+' points');
 set('specialistChartLead',chartLead?short(chartLead.mint,18)+' · '+chartLead.trend+' · '+(chartLead.changePct==null?'change unknown':Number(chartLead.changePct).toFixed(1)+'%'):'No usable stored price history');
 set('specialistPairCount',String(pairs.newWithin24h??0)+' first seen <24h');
 set('specialistPairLead',pairLead?short(pairLead.name)+' · '+pairLead.stage+' · '+(pairLead.launchpad||'unknown launchpad'):'No recent first-seen pairs');
 set('specialistConsensus','Replica agreement · market '+String(consensus.marketOverlap??0)+' leaders overlap · risk '+String(consensus.riskOverlap??0)+' shared flags · '+String(consensus.riskDisagreements??0)+' risk disagreements');
 set('specialistCoverage',String(data.coverage?.tokenRows??0)+' tokens / '+String(data.coverage?.walletEventRows??0)+' wallet events · '+String(data.coverage?.chartSnapshotRows??0)+' chart snapshots · 7d archive');
 set('specialistWorkerStatus',data.cache==='HIT'?'CONNECTED · CACHED':'CONNECTED · UPDATED');
 const analyzed=new Date(data.updatedAt||Date.now()).toLocaleTimeString(),observed=data.sourceUpdatedAt?new Date(data.sourceUpdatedAt).toLocaleTimeString():'No observations yet';
 set('specialistWorkerUpdated','Analysis '+analyzed+' · source data through '+observed+' · '+(data.workers?.length||0)+' independent agents');
}
async function refresh(force=false){
 if(inFlight||document.visibilityState==='hidden'||(!force&&Date.now()-lastFetch<300000))return;
 inFlight=true;lastFetch=Date.now();set('specialistWorkerStatus','SYNCING');
 try{const r=await fetch(ENDPOINT,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(8000)});const data=await r.json();if(!r.ok||!data.ok)throw Error(data.error||'Worker endpoint unavailable');render(data)}
 catch(e){set('specialistWorkerStatus','WORKER OFFLINE');set('specialistWorkerUpdated',String(e.message||'Could not refresh').slice(0,100))}
 finally{inFlight=false}
}
function init(){if(!$('specialistWorkersPanel'))return;refresh(true);if(!timer)timer=setInterval(()=>refresh(false),300000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refresh(false)});}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
window.POKOBOT_SPECIALIST_WORKERS=Object.freeze({refresh:()=>refresh(true)});
})();
