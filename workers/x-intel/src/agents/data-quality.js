const n=v=>v==null||v===""||!Number.isFinite(Number(v))?null:Number(v);
const FRESH_TOKEN_MS=15*60*1000,STALE_TOKEN_MS=60*60*1000;
export function runDataQualityWorker(tokens,walletEvents,snapshots,now=Date.now()){
 const fields=["latest_liquidity","latest_volume1h","latest_price_change1h","latest_buys1h","latest_sells1h"],counts=Object.fromEntries(fields.map(k=>[k,0]));
 let stale=0,invalid=0,fresh=0,latestTokenAge= null;
 for(const t of tokens){
  for(const k of fields)if(n(t[k])!=null)counts[k]++;
  const seen=n(t.last_seen_at),age=seen==null?null:Math.max(0,now-seen);
  if(age==null||age>STALE_TOKEN_MS)stale++;
  if(age!=null&&age<=FRESH_TOKEN_MS)fresh++;
  if(age!=null&&(latestTokenAge==null||age<latestTokenAge))latestTokenAge=age;
  if((n(t.latest_liquidity)!=null&&n(t.latest_liquidity)<0)||(n(t.latest_volume1h)!=null&&n(t.latest_volume1h)<0))invalid++;
 }
 const total=tokens.length,completeness=total?fields.reduce((s,k)=>s+counts[k]/total,0)/fields.length*100:null;
 const latest=Math.max(0,...tokens.map(t=>n(t.last_seen_at)||0),...walletEvents.map(e=>n(e.observed_at)||0),...snapshots.map(s=>n(s.observed_at)||0));
 const age=latest?Math.max(0,now-latest):null;
 const health=!total?"NO_TOKEN_DATA":invalid||latestTokenAge==null||latestTokenAge>FRESH_TOKEN_MS?"DEGRADED":completeness<60?"PARTIAL":"OBSERVED";
 return{role:"data-quality-sentinel",status:"ACTIVE",scanned:total,tokenRows:total,walletRows:walletEvents.length,chartRows:snapshots.length,freshTokenRows:fresh,staleTokenRows:stale,latestTokenAgeSeconds:latestTokenAge==null?null:Math.round(latestTokenAge/1000),metricCompletenessPct:completeness==null?null:Number(completeness.toFixed(1)),invalidMetricRows:invalid,sourceAgeSeconds:age==null?null:Math.round(age/1000),health,fieldCoverage:counts,updatedAt:now,rule:"Archive rows older than one hour are counted separately; health is based on current token-feed freshness, metric completeness and invalid values. Missing fields remain unknown."}
}
