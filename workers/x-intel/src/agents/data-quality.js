const n=v=>v==null||v===""||!Number.isFinite(Number(v))?null:Number(v);
export function runDataQualityWorker(tokens,walletEvents,snapshots,now=Date.now()){
 const fields=["latest_liquidity","latest_volume1h","latest_price_change1h","latest_buys1h","latest_sells1h"],counts=Object.fromEntries(fields.map(k=>[k,0]));
 let stale=0,invalid=0;for(const t of tokens){for(const k of fields)if(n(t[k])!=null)counts[k]++;if(n(t.last_seen_at)==null||now-n(t.last_seen_at)>3600000)stale++;if(n(t.latest_liquidity)!=null&&n(t.latest_liquidity)<0||n(t.latest_volume1h)!=null&&n(t.latest_volume1h)<0)invalid++}
 const total=tokens.length,completeness=total?fields.reduce((s,k)=>s+counts[k]/total,0)/fields.length*100:null;
 const latest=Math.max(0,...tokens.map(t=>n(t.last_seen_at)||0),...walletEvents.map(e=>n(e.observed_at)||0),...snapshots.map(s=>n(s.observed_at)||0));
 const age=latest?Math.max(0,now-latest):null;
 return{role:"data-quality-sentinel",status:"ACTIVE",scanned:total,tokenRows:total,walletRows:walletEvents.length,chartRows:snapshots.length,metricCompletenessPct:completeness==null?null:Number(completeness.toFixed(1)),staleTokenRows:stale,invalidMetricRows:invalid,sourceAgeSeconds:age==null?null:Math.round(age/1000),health:!total?"NO_TOKEN_DATA":invalid||stale>total*.5?"DEGRADED":completeness<60?"PARTIAL":"OBSERVED",fieldCoverage:counts,updatedAt:now,rule:"Missing values are measured as missing; the agent does not fill unknowns with zero or fabricate source freshness."}
}
