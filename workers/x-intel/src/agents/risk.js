const n=v=>v==null||v===""||!Number.isFinite(Number(v))?null:Number(v);
export function runRiskWorker(tokens,now=Date.now()){
 const flagged=[],unknown=[],staleOnly=[];
 for(const t of tokens){
  const liq=n(t.latest_liquidity),vol=n(t.latest_volume1h),buys=n(t.latest_buys1h),sells=n(t.latest_sells1h),change=n(t.latest_price_change1h),age=now-(n(t.last_seen_at)||0),flags=[];let severity=0;
  if(liq==null)unknown.push({mint:t.mint,name:t.name||t.symbol||t.mint,missing:["LIQUIDITY"],liquidity:null});else if(liq<15000){flags.push("LOW_LIQUIDITY");severity+=liq<10000?4:2}
  if(vol!=null&&liq>0&&vol/liq>5){flags.push("EXTREME_VOLUME_LIQUIDITY");severity+=2}
  if(buys!=null&&sells!=null&&sells>buys){flags.push("SELLS_EXCEED_BUYS");severity+=2}
  if(change!=null&&change< -15){flags.push("SHARP_NEGATIVE_MOMENTUM");severity+=3}
  if(age>3600000)flags.push("STALE_OBSERVATION");
  if(flags.length){const row={mint:t.mint,name:t.name||t.symbol||t.mint,flags,severity,liquidity:liq,volume1h:vol,change1h:change,ageMinutes:Math.round(age/60000)};if(flags.every(x=>x==="STALE_OBSERVATION"))staleOnly.push(row);else flagged.push(row)}
 }
 flagged.sort((a,b)=>b.severity-a.severity||a.ageMinutes-b.ageMinutes);
 return{role:"risk-sentinel",status:"ACTIVE",scanned:tokens.length,flaggedCount:flagged.length,staleObservationCount:flagged.filter(x=>x.flags.includes("STALE_OBSERVATION")).length+staleOnly.length,staleOnlyCount:staleOnly.length,unknownCount:unknown.length,missingLiquidityCount:unknown.length,critical:flagged.filter(x=>x.severity>=6).length,leaders:flagged.slice(0,12),staleLeaders:staleOnly.slice(0,12),unknownLeaders:unknown.slice(0,12),updatedAt:now,window:"Measured risk flags exclude stale-only archive records; stale observations are reported separately across the rolling seven-day archive.",rule:"Only measured market conditions count as risk flags. Stale-only observations and missing liquidity are reported separately, never treated as proof of risk or safety."}
}
