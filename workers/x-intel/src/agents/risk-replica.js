const n=v=>v==null||v===""||!Number.isFinite(Number(v))?null:Number(v);
const LIVE_WINDOW_MS=15*60*1000;
export function runRiskReplica(tokens,now=Date.now()){
 const rows=[],unknown=[],archiveUnknown=[];
 for(const t of tokens){
  const liq=n(t.latest_liquidity),vol=n(t.latest_volume1h),buys=n(t.latest_buys1h),sells=n(t.latest_sells1h),change=n(t.latest_price_change1h),seen=n(t.last_seen_at),age=seen==null?Infinity:Math.max(0,now-seen),fresh=age<=LIVE_WINDOW_MS;let severity=0;const reasons=[];
  if(liq==null){const row={mint:t.mint,name:t.name||t.symbol||t.mint,missing:["LIQUIDITY"]};archiveUnknown.push(row);if(fresh)unknown.push(row)}else if(liq<10000){severity+=4;reasons.push("Liquidity under $10k")}else if(liq<25000){severity+=2;reasons.push("Liquidity under $25k")}
  if(vol!=null&&liq>0&&vol/liq>3){severity+=2;reasons.push("Turnover exceeds 3x liquidity")}
  if(buys!=null&&sells!=null&&sells>buys*1.2){severity+=2;reasons.push("Sell pressure materially higher")}
  if(change!=null&&change< -10){severity+=3;reasons.push("1h drawdown exceeds 10%")}
  if(severity>0)rows.push({mint:t.mint,name:t.name||t.symbol||t.mint,severity,reasons,lastSeenAt:seen,ageSeconds:Number.isFinite(age)?Math.round(age/1000):null});
 }
 rows.sort((a,b)=>b.severity-a.severity||(a.ageSeconds??Infinity)-(b.ageSeconds??Infinity));
 const liveRows=rows.filter(x=>x.ageSeconds!=null&&x.ageSeconds<=LIVE_WINDOW_MS/1000),freshScanned=tokens.filter(t=>{const seen=n(t.last_seen_at);return seen!=null&&now-seen<=LIVE_WINDOW_MS}).length;
 return{role:"risk-audit-replica",status:"ACTIVE",scanned:tokens.length,freshScanned,flaggedCount:liveRows.length,archiveFlaggedCount:rows.length,staleExcludedCount:rows.length-liveRows.length,unknownCount:unknown.length,archiveUnknownCount:archiveUnknown.length,missingLiquidityCount:unknown.length,archiveMissingLiquidityCount:archiveUnknown.length,critical:liveRows.filter(x=>x.severity>=6).length,archiveCritical:rows.filter(x=>x.severity>=6).length,leaders:liveRows.slice(0,12),archiveLeaders:rows.slice(0,12),unknownLeaders:unknown.slice(0,12),archiveUnknownLeaders:archiveUnknown.slice(0,12),updatedAt:now,method:"Independent conservative rule set; live findings require observations within 15 minutes. Historical findings remain separately available; no extra provider calls. Missing metrics are tracked separately from measured risk."}
}
