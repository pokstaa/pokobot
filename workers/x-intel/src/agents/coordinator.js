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
export function runSpecialistWorkers(tokens,walletEvents,snapshots=[],now=Date.now()){
 const results=[runMarketWorker(tokens,now),runWalletWorker(walletEvents,now),runNarrativeWorker(tokens,now),runRiskWorker(tokens,now),runMarketReplica(tokens,now),runRiskReplica(tokens,now),runCryptoWorker(tokens,now),runChartWorker(snapshots,now),runNewPairWorker(tokens,now),runDataQualityWorker(tokens,walletEvents,snapshots,now)];
 const primary=new Map(results[0].leaders.map(x=>[x.mint,x.score])),replica=new Map(results[4].leaders.map(x=>[x.mint,x.score]));
 const common=[...primary.keys()].filter(m=>replica.has(m));
 const riskPrimary=new Set(results[3].leaders.map(x=>x.mint)),riskReplica=new Set(results[5].leaders.map(x=>x.mint));
 const riskOverlap=[...riskPrimary].filter(m=>riskReplica.has(m));
 const sourceUpdatedAt=Math.max(0,...tokens.map(x=>Number(x.last_seen_at)||0),...walletEvents.map(x=>Number(x.observed_at)||0),...snapshots.map(x=>Number(x.observed_at)||0));
 return{ok:true,window:"rolling-7d",updatedAt:now,sourceUpdatedAt:sourceUpdatedAt||null,workers:results.map(x=>({role:x.role,status:x.status,scanned:x.scanned??x.eventsScanned??x.trackedNarratives??x.tokensAnalysed??x.snapshotRows??0,flagged:x.flaggedCount??x.flagged??0,updatedAt:x.updatedAt})),market:results[0],wallets:results[1],narratives:results[2],risk:results[3],replicas:{market:results[4],risk:results[5]},crypto:results[6],charts:results[7],newPairs:results[8],dataQuality:results[9],consensus:{marketOverlap:common.length,riskOverlap:riskOverlap.length,riskDisagreements:riskPrimary.size+riskReplica.size-2*riskOverlap.length},coverage:{tokenRows:tokens.length,walletEventRows:walletEvents.length,chartSnapshotRows:snapshots.length,source:"POKOBOT D1 observations only; not chain-wide coverage"},architecture:"Ten independent specialist agents share one bounded rolling-seven-day D1 snapshot; two duplicate replicas cross-check primary scores without duplicate provider polling."}
}
