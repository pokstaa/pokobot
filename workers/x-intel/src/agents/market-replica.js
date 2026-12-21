const n=v=>v==null||v===""||!Number.isFinite(Number(v))?null:Number(v);
export function runMarketReplica(tokens,now=Date.now()){
 const ranked=tokens.map(t=>{const liq=n(t.latest_liquidity),vol=n(t.latest_volume1h),change=n(t.latest_price_change1h),buys=n(t.latest_buys1h),sells=n(t.latest_sells1h);const pressure=buys==null||sells==null?0:(buys-sells)/Math.max(1,buys+sells);const recency=Math.max(0,now-(n(t.last_seen_at)||0));const score=(liq==null?0:Math.log10(Math.max(1,liq))*2)+(vol==null?0:Math.log10(Math.max(1,vol))*2)+(change==null?0:Math.max(-20,Math.min(20,change))*.5)+pressure*12+(recency<900000?8:recency<3600000?3:0);return{mint:t.mint,score:Number(score.toFixed(2))}}).sort((a,b)=>b.score-a.score);
 return{role:"market-radar-replica",status:"ACTIVE",scanned:ranked.length,leaders:ranked.slice(0,8),updatedAt:now,method:"Independent scoring pass over the same cached snapshot; no extra upstream requests."}
}
