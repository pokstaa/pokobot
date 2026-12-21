import {runMarketWorker} from "./market.js";
import {runWalletWorker} from "./wallet.js";
import {runNarrativeWorker} from "./narrative.js";
import {runRiskWorker} from "./risk.js";
import {runMarketReplica} from "./market-replica.js";
import {runRiskReplica} from "./risk-replica.js";
export function runSpecialistWorkers(tokens,walletEvents,now=Date.now()){
 const results=[runMarketWorker(tokens,now),runWalletWorker(walletEvents,now),runNarrativeWorker(tokens,now),runRiskWorker(tokens,now),runMarketReplica(tokens,now),runRiskReplica(tokens,now)];
 const primary=new Map(results[0].leaders.map(x=>[x.mint,x.score])),replica=new Map(results[4].leaders.map(x=>[x.mint,x.score]));
 const common=[...primary.keys()].filter(m=>replica.has(m));
 const riskPrimary=new Set(results[3].leaders.map(x=>x.mint)),riskReplica=new Set(results[5].leaders.map(x=>x.mint));
 const riskOverlap=[...riskPrimary].filter(m=>riskReplica.has(m));
 const sourceUpdatedAt=Math.max(0,...tokens.map(x=>Number(x.last_seen_at)||0),...walletEvents.map(x=>Number(x.observed_at)||0));
 return{ok:true,window:"rolling-7d",updatedAt:now,sourceUpdatedAt:sourceUpdatedAt||null,workers:results.map(x=>({role:x.role,status:x.status,scanned:x.scanned??x.eventsScanned??x.trackedNarratives??0,flagged:x.flaggedCount??0,updatedAt:x.updatedAt})),market:results[0],wallets:results[1],narratives:results[2],risk:results[3],replicas:{market:results[4],risk:results[5]},consensus:{marketOverlap:common.length,riskOverlap:riskOverlap.length,riskDisagreements:riskPrimary.size+riskReplica.size-2*riskOverlap.length},coverage:{tokenRows:tokens.length,walletEventRows:walletEvents.length,source:"POKOBOT D1 observations only; not chain-wide coverage"},architecture:"Six specialist workers share one bounded seven-day data snapshot. Replicas independently cross-check market and risk scores without duplicating external API calls."}
}
