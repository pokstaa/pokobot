const n=v=>v==null||v===""||!Number.isFinite(Number(v))?null:Number(v);
export function runCryptoWorker(tokens,now=Date.now()){
 const ranked=tokens.map(t=>{const liq=n(t.latest_liquidity),vol=n(t.latest_volume1h),vol24=n(t.latest_volume24),fdv=n(t.latest_fdv),change=n(t.latest_price_change1h),buys=n(t.latest_buys1h),sells=n(t.latest_sells1h),age=t.first_seen_at==null?null:Math.max(0,now-Number(t.first_seen_at)),flags=[];let score=0;
 if(liq==null)flags.push("LIQUIDITY_UNKNOWN");else{score+=Math.min(22,Math.log10(Math.max(1,liq))*3);if(liq<10000)flags.push("THIN_LIQUIDITY")}
 if(vol==null)flags.push("VOLUME_UNKNOWN");else score+=Math.min(18,Math.log10(Math.max(1,vol))*3);
 if(change==null)flags.push("MOMENTUM_UNKNOWN");else score+=Math.max(-18,Math.min(18,change))*.8;
 if(buys==null||sells==null)flags.push("FLOW_UNKNOWN");else{const pressure=(buys-sells)/Math.max(1,buys+sells);score+=pressure*15;if(sells>buys*1.5&&sells>=10)flags.push("SELL_PRESSURE")}
 const turnover=liq&&vol!=null?vol/liq:null;if(turnover!=null&&turnover>5)flags.push("TURNOVER_OUTLIER");
 if(fdv!=null&&liq!=null&&liq>0&&fdv/liq>100)flags.push("FDV_LIQUIDITY_DIVERGENCE");
 if(age!=null&&age<3600000)score+=4;
 return{mint:t.mint,name:t.name||t.symbol||t.mint,score:Number(score.toFixed(2)),liquidity:liq,volume1h:vol,volume24:vol24,fdv,change1h:change,buySellRatio:buys==null||sells==null?null:Number((buys/Math.max(1,sells)).toFixed(2)),turnoverLiquidity:turnover==null?null:Number(turnover.toFixed(2)),ageHours:age==null?null:Number((age/3600000).toFixed(1)),flags,dataCompleteness:4-[liq,vol,change,buys==null||sells==null?null:1].filter(x=>x==null).length}}).sort((a,b)=>b.score-a.score);
 return{role:"crypto-intelligence",status:"ACTIVE",scanned:ranked.length,leaders:ranked.slice(0,10),insights:ranked.slice(0,200),flagged:ranked.filter(x=>x.flags.length).length,updatedAt:now,method:"Liquidity, volume, momentum, buy/sell flow and FDV/liquidity divergence; unknown fields stay unknown.",coverage:"Only observed tokens with stored metrics."}
}
