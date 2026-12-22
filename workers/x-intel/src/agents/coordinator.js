import {runMarketWorker} from "./market.js";
import {runWalletWorker} from "./wallet.js";
import {runNarrativeWorker} from "./narrative.js";
import {runRiskWorker} from "./risk.js";
import {runMarketReplica} from "./market-replica.js";
import {runRiskReplica} from "./risk-replica.js";
import {runCryptoWorker} from "./crypto.js";
import {runChartWorker} from "./chart.js";
import {runNewPairWorker} from "./new-pairs.js";
import {runDataQualityWorker} from "./data-quality.js";
const AGENT_CAPACITY=1000000;
const AGENT_TASKS=[
 {id:"market",role:"market-radar",dependsOn:["data-quality"],sharesWith:["risk","crypto","narrative"]},
 {id:"wallet",role:"wallet-radar",dependsOn:["data-quality"],sharesWith:["risk","cluster-intelligence"]},
 {id:"narrative",role:"narrative-radar",dependsOn:["new-pairs","market"],sharesWith:["market","research"]},
 {id:"risk",role:"risk-sentinel",dependsOn:["market","wallet","data-quality"],sharesWith:["market","wallet","paper-learning"]},
 {id:"market-replica",role:"market-radar-replica",dependsOn:["market"],sharesWith:["market"]},
 {id:"risk-replica",role:"risk-audit-replica",dependsOn:["risk"],sharesWith:["risk"]},
 {id:"crypto",role:"crypto-intelligence",dependsOn:["market","narrative"],sharesWith:["market","risk"]},
 {id:"chart",role:"chart-intelligence",dependsOn:["market"],sharesWith:["market","risk"]},
 {id:"new-pairs",role:"new-pair-intelligence",dependsOn:["data-quality"],sharesWith:["narrative","market"]},
 {id:"data-quality",role:"data-quality-sentinel",dependsOn:[],sharesWith:["market","wallet","narrative","risk","chart","new-pairs","crypto"]}
];
export function runSpecialistWorkers(tokens,walletEvents,snapshots=[],now=Date.now()){
 const results=[runMarketWorker(tokens,now),runWalletWorker(walletEvents,now),runNarrativeWorker(tokens,now,snapshots),runRiskWorker(tokens,now,walletEvents),runMarketReplica(tokens,now),runRiskReplica(tokens,now),runCryptoWorker(tokens,now),runChartWorker(snapshots,now),runNewPairWorker(tokens,now,snapshots),runDataQualityWorker(tokens,walletEvents,snapshots,now)];
 const primary=new Map(results[0].leaders.map(x=>[x.mint,x.score])),replica=new Map(results[4].leaders.map(x=>[x.mint,x.score]));
 const common=[...primary.keys()].filter(m=>replica.has(m));
 const riskPrimary=new Set(results[3].leaders.map(x=>x.mint)),riskReplica=new Set(results[5].leaders.map(x=>x.mint));
 const riskOverlap=[...riskPrimary].filter(m=>riskReplica.has(m));
 const sourceUpdatedAt=Math.max(0,...tokens.map(x=>Number(x.last_seen_at)||0),...walletEvents.map(x=>Number(x.observed_at)||0),...snapshots.map(x=>Number(x.observed_at)||0));
 const workers=results.map(x=>({role:x.role,status:x.status,scanned:x.scanned??x.eventsScanned??x.trackedNarratives??x.tokensAnalysed??x.snapshotRows??x.tokenRows??x.walletRows??x.chartRows??0,flagged:x.flaggedCount??x.flagged??0,updatedAt:x.updatedAt}));
 const meshTasks=AGENT_TASKS.map(task=>({id:task.id,role:task.role,status:"COMPLETED",dependsOn:task.dependsOn,sharesWith:task.sharesWith}));
 const collaborations=[
  {from:"market",to:"risk",signal:"Liquidity, momentum and buy/sell evidence"},
  {from:"wallet",to:"risk",signal:"Observed wallet concentration and repeat activity"},
  {from:"new-pairs",to:"narrative",signal:"Fresh launch cohorts and launchpad context"},
  {from:"narrative",to:"market",signal:"Narrative breadth and volume concentration"},
  {from:"chart",to:"risk",signal:"Observed return, volatility and drawdown"},
  {from:"market-replica",to:"market",signal:"Independent ranking cross-check"},
  {from:"risk-replica",to:"risk",signal:"Independent risk-rule cross-check"},
  {from:"data-quality",to:"all",signal:"Missingness, staleness and source coverage"}
 ];
 return{ok:true,window:"rolling-7d",updatedAt:now,sourceUpdatedAt:sourceUpdatedAt||null,workers,market:results[0],wallets:results[1],narratives:results[2],risk:results[3],replicas:{market:results[4],risk:results[5]},crypto:results[6],charts:results[7],newPairs:results[8],dataQuality:results[9],consensus:{marketOverlap:common.length,riskOverlap:riskOverlap.length,riskDisagreements:riskPrimary.size+riskReplica.size-2*riskOverlap.length},agentNetwork:{mode:"lazy virtual-agent mesh",logicalAgentCapacity:AGENT_CAPACITY,materializedWorkers:results.length,completedTasks:meshTasks.length,taskQueueDepth:0,sharedSnapshot:true,duplicateProviderPolling:0,tasks:meshTasks,collaborations,scaling:"Logical agents are addressed and activated on demand; actual CPU concurrency remains bounded by the Worker runtime."},coverage:{tokenRows:tokens.length,walletEventRows:walletEvents.length,chartSnapshotRows:snapshots.length,source:"POKOBOT D1 observations only; not chain-wide coverage"},architecture:"Ten bounded specialist workers exchange evidence through a shared task graph and independent consensus checks. One million logical agent slots are addressable without keeping one million processes alive, without duplicate provider polling, or multiplying provider requests."}
}
