/* POKOBOT Specialist Workers UI v1.8
 * One bounded Cloudflare overview request every five minutes. No per-worker polling.
 */
(()=>{'use strict';
const ENDPOINT='https://pokobot-intel.calebpoko12.workers.dev/api/intel/overview';
const $=id=>document.getElementById(id);
let timer=null,inFlight=false,lastFetch=0,latestData=null;
const set=(id,value)=>{const el=$(id);if(el)el.textContent=value};
const short=(v,max=30)=>String(v||'—').slice(0,max);
function render(data){
 latestData=data;
 const market=data.market||{},wallets=data.wallets||{},narratives=data.narratives||{},risk=data.risk||{},crypto=data.crypto||{},charts=data.charts||{},pairs=data.newPairs||{},replicas=data.replicas||{},quality=data.dataQuality||{},consensus=data.consensus||{};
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
 set('specialistQualityCount',quality.health||'UNKNOWN');
 set('specialistQualityLead',(quality.metricCompletenessPct==null?'Completeness unknown':Number(quality.metricCompletenessPct).toFixed(0)+'% metrics present')+' · '+String(quality.staleTokenRows??0)+' stale / '+String(quality.invalidMetricRows??0)+' invalid');
 const marketReplica=replicas.market||{},riskReplica=replicas.risk||{};
 set('specialistMarketReplicaCount',String(marketReplica.scanned??0)+' rescored');
 set('specialistMarketReplicaLead',marketReplica.leaders?.[0]?'Independent lead '+short(marketReplica.leaders[0].mint,18)+' · score '+Number(marketReplica.leaders[0].score||0).toFixed(0):'No independent market ranking');
 set('specialistRiskReplicaCount',String(riskReplica.flaggedCount??0)+' flags');
 set('specialistRiskReplicaLead',String(riskReplica.critical??0)+' critical · independent rule set');
 set('specialistQualityCount',quality.health||'UNKNOWN');
 set('specialistQualityLead',(quality.metricCompletenessPct==null?'Metric coverage unknown':quality.metricCompletenessPct+'% metrics present')+' · '+String(quality.staleTokenRows??0)+' stale · '+String(quality.invalidMetricRows??0)+' invalid');
 set('specialistConsensus','Replica agreement · market '+String(consensus.marketOverlap??0)+' leaders overlap · risk '+String(consensus.riskOverlap??0)+' shared flags · '+String(consensus.riskDisagreements??0)+' risk disagreements');
 set('specialistCoverage',String(data.coverage?.tokenRows??0)+' tokens / '+String(data.coverage?.walletEventRows??0)+' wallet events · '+String(data.coverage?.chartSnapshotRows??0)+' chart snapshots · 7d archive');
 set('specialistWorkerStatus',data.cache==='HIT'?'CONNECTED · CACHED':'CONNECTED · UPDATED');
 const analyzed=new Date(data.updatedAt||Date.now()).toLocaleTimeString(),observed=data.sourceUpdatedAt?new Date(data.sourceUpdatedAt).toLocaleTimeString():'No observations yet';
 set('specialistWorkerUpdated','Analysis '+analyzed+' · source data through '+observed+' · '+(data.workers?.length||0)+' independent agents');
}
function renderSelectedTokenIntel(){
 const mint=window.POKOBOT_STATE?.selected,host=$('priceChart');if(!mint||!host)return;
 const crypto=latestData?.crypto?.insights?.find(x=>x.mint===mint),chart=latestData?.charts?.insights?.find(x=>x.mint===mint),pair=latestData?.newPairs?.insights?.find(x=>x.mint===mint);
 let panel=$('selectedTokenAgentIntel');if(!panel){panel=document.createElement('section');panel.id='selectedTokenAgentIntel';panel.className='selected-agent-intel';host.insertAdjacentElement('afterend',panel)}
 if(panel.dataset.mint===mint&&panel.dataset.updated===String(latestData?.updatedAt||''))return;
 panel.dataset.mint=mint;panel.dataset.updated=String(latestData?.updatedAt||'');panel.replaceChildren();
 const heading=document.createElement('div');heading.className='selected-agent-heading';heading.textContent='POKOBOT AGENT ANALYSIS';panel.append(heading);
 const grid=document.createElement('div');grid.className='selected-agent-grid';panel.append(grid);
 const add=(label,value,detail)=>{const card=document.createElement('article'),name=document.createElement('small'),main=document.createElement('b'),sub=document.createElement('span');name.textContent=label;main.textContent=value;sub.textContent=detail;card.append(name,main,sub);grid.append(card)};
 const pct=v=>v==null?'UNKNOWN':(v>0?'+':'')+Number(v).toFixed(2)+'%';
 add('CRYPTO SCORE',crypto?String(Math.round(crypto.score))+'/100':'NO STORED DATA',crypto?(crypto.flags?.length?crypto.flags.join(' · '):'No current rule flags'):'Metrics not observed in the seven-day archive');
 add('CHART TREND',chart?.trend||'UNKNOWN',chart?pct(chart.changePct)+' net · '+(chart.volatilityPct==null?'volatility unknown':Number(chart.volatilityPct).toFixed(2)+'% dispersion')+' · '+chart.dataPoints+' price points':'No stored price snapshots for this token');
 add('PEAK DRAWDOWN',chart?pct(chart.drawdownPct):'UNKNOWN',chart?'Latest vs observed peak · last point '+(chart.lastObservedAt?new Date(chart.lastObservedAt).toLocaleString():'time unknown'):'Drawdown unavailable');
 add('NEW-PAIR STAGE',pair?.stage||'UNKNOWN',pair?(pair.ageMinutes==null?'First-seen age unknown':pair.ageMinutes+' min since first observed')+' · '+(pair.launchpad||'launchpad unknown'):'No first-seen record in the archive');
 const note=document.createElement('p');note.textContent='Based on POKOBOT stored observations, not a live order book. Missing data is shown as unknown.';panel.append(note);
}
async function refresh(force=false){
 if(inFlight||document.visibilityState==='hidden'||(!force&&Date.now()-lastFetch<300000))return;
 inFlight=true;lastFetch=Date.now();set('specialistWorkerStatus','SYNCING');
 try{const r=await fetch(ENDPOINT,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(8000)});const data=await r.json();if(!r.ok||!data.ok)throw Error(data.error||'Worker endpoint unavailable');render(data)}
 catch(e){set('specialistWorkerStatus','WORKER OFFLINE');set('specialistWorkerUpdated',String(e.message||'Could not refresh').slice(0,100))}
 finally{inFlight=false;renderSelectedTokenIntel()}
}
function init(){if(!$('specialistWorkersPanel'))return;const drawer=$('drawerContent');if(drawer&&typeof MutationObserver!=='undefined')new MutationObserver(()=>renderSelectedTokenIntel()).observe(drawer,{childList:true,subtree:true});refresh(true);if(!timer)timer=setInterval(()=>refresh(false),300000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refresh(false)});}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
window.POKOBOT_SPECIALIST_WORKERS=Object.freeze({refresh:()=>refresh(true),renderSelectedTokenIntel});
})();
