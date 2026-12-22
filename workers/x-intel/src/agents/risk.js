const n=v=>v==null||v===""||!Number.isFinite(Number(v))?null:Number(v);
const LIVE_WINDOW_MS=15*60*1000;
export function runRiskWorker(tokens,now=Date.now()){
 const flagged=[],archiveFlagged=[],unknown=[],archiveUnknown=[],staleOnly=[];
 for(const t of tokens){
  const liq=n(t.latest_liquidity),vol=n(t.latest_volume1h),buys=n(t.latest_buys1h),sells=n(t.latest_sells1h),change=n(t.latest_price_change1h),seen=n(t.last_seen_at),age=seen==null?Infinity:Math.max(0,now-seen),fresh=age<=LIVE_WINDOW_MS,flags=[];let severity=0;
  if(liq==null){const row={mint:t.mint,name:t.name||t.symbol||t.mint,missing:["LIQUIDITY"],liquidity:null};archiveUnknown.push(row);if(fresh)unknown.push(row)}else if(liq<15000){flags.push("LOW_LIQUIDITY");severity+=liq<10000?4:2}
  if(vol!=null&&liq>0&&vol/liq>5){flags.push("EXTREME_VOLUME_LIQUIDITY");severity+=2}
  if(buys!=null&&sells!=null&&sells>buys){flags.push("SELLS_EXCEED_BUYS");severity+=2}
  if(change!=null&&change< -15){flags.push("SHARP_NEGATIVE_MOMENTUM");severity+=3}
  if(age>3600000)flags.push("STALE_OBSERVATION");
  if(flags.length){const row={mint:t.mint,name:t.name||t.symbol||t.mint,flags,severity,liquidity:liq,volume1h:vol,change1h:change,ageMinutes:Number.isFinite(age)?Math.round(age/60000):null};if(flags.every(x=>x==="STALE_OBSERVATION"))staleOnly.push(row);else{archiveFlagged.push(row);if(fresh)flagged.push(row)}}
 }
 const bySeverity=(a,b)=>b.severity-a.severity||(a.ageMinutes??Infinity)-(b.ageMinutes??Infinity);flagged.sort(bySeverity);archiveFlagged.sort(bySeverity);
 return{role:"risk-sentinel",status:"ACTIVE",scanned:tokens.length,freshScanned:tokens.filter(t=>{const seen=n(t.last_seen_at);return seen!=null&&now-seen<=LIVE_WINDOW_MS}).length,flaggedCount:flagged.length,archiveFlaggedCount:archiveFlagged.length,staleObservationCount:archiveFlagged.filter(x=>x.flags.includes("STALE_OBSERVATION")).length+staleOnly.length,staleOnlyCount:staleOnly.length,unknownCount:unknown.length,archiveUnknownCount:archiveUnknown.length,missingLiquidityCount:unknown.length,archiveMissingLiquidityCount:archiveUnknown.length,critical:flagged.filter(x=>x.severity>=6).length,archiveCritical:archiveFlagged.filter(x=>x.severity>=6).length,leaders:flagged.slice(0,12),archiveLeaders:archiveFlagged.slice(0,12),staleLeaders:staleOnly.slice(0,12),unknownLeaders:unknown.slice(0,12),archiveUnknownLeaders:archiveUnknown.slice(0,12),updatedAt:now,window:"Live risk leaders and counts use observations no older than 15 minutes; historical risk and stale evidence remain separately available across the rolling seven-day archive.",rule:"Only measured market conditions count as risk flags. Stale-only observations and missing liquidity are reported separately, never treated as proof of risk or safety."}
}
