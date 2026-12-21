const n=v=>v==null||v===""||!Number.isFinite(Number(v))?null:Number(v);
export function runChartWorker(snapshots,now=Date.now()){
 const byMint=new Map();for(const s of snapshots){if(!s.mint||n(s.observed_at)==null)continue;let a=byMint.get(s.mint);if(!a){a=[];byMint.set(s.mint,a)}a.push(s)}
 const leaders=[];for(const[mint,arr]of byMint){arr.sort((a,b)=>n(a.observed_at)-n(b.observed_at));const priced=arr.filter(x=>n(x.price)>0),first=priced[0],last=priced.at(-1),prices=priced.map(x=>n(x.price));if(!prices.length){leaders.push({mint,snapshots:arr.length,trend:"UNKNOWN",changePct:null,volatilityPct:null,drawdownPct:null,latestPrice:null});continue}
 const base=prices[0],end=prices.at(-1),peak=Math.max(...prices),trough=Math.min(...prices),returns=[];for(let i=1;i<prices.length;i++)returns.push((prices[i]-prices[i-1])/prices[i-1]*100);
 const mean=returns.length?returns.reduce((a,b)=>a+b,0)/returns.length:0,vol=returns.length?Math.sqrt(returns.reduce((a,b)=>a+(b-mean)**2,0)/returns.length):null;
 const change=base>0?(end/base-1)*100:null,drawdown=peak>0?(end/peak-1)*100:null;
 leaders.push({mint,snapshots:arr.length,trend:change==null?"UNKNOWN":change>2?"UP":change< -2?"DOWN":"SIDEWAYS",changePct:change==null?null:Number(change.toFixed(2)),volatilityPct:vol==null?null:Number(vol.toFixed(2)),drawdownPct:drawdown==null?null:Number(drawdown.toFixed(2)),latestPrice:end,firstObservedAt:n(first?.observed_at),lastObservedAt:n(last?.observed_at),dataPoints:priced.length});
 }
 const known=leaders.filter(x=>x.changePct!=null);return{role:"chart-intelligence",status:"ACTIVE",tokensAnalysed:leaders.length,snapshotRows:snapshots.length,leaders:known.slice().sort((a,b)=>(b.changePct??-Infinity)-(a.changePct??-Infinity)).slice(0,10),weakest:known.slice().sort((a,b)=>(a.changePct??Infinity)-(b.changePct??Infinity)).slice(0,5),insights:leaders.slice(0,200),updatedAt:now,method:"OHLC-independent trend, return dispersion and peak-to-latest drawdown from stored timestamped price snapshots.",caveat:"This analysis only covers snapshots retained by POKOBOT; sparse samples are not intraday candles."}
}
