/* POKOBOT FORENSICS: deterministic first-party behavioural analysis. */
(function(root){
 'use strict';
 const n=v=>v==null||v===''||!Number.isFinite(Number(v))?null:Number(v);
 const pct=v=>Math.round(v*1000)/10;
 function analyse(token,state,at=Date.now()){
  const mint=token&&token.mint;
  if(!mint||!state)return {mint,coverage:0,grade:'INSUFFICIENT DATA',alerts:[],metrics:{}};
  const recent=(state.trades||[]).filter(x=>x.mint===mint&&at-(Number(x.time)||0)<=600000&&x.wallet);
  const buys=recent.filter(x=>x.type==='buy'),sells=recent.filter(x=>x.type==='sell');
  const buyerSet=new Set(buys.map(x=>x.wallet));
  const other=new Map();
  (state.trades||[]).filter(x=>at-(Number(x.time)||0)<=600000&&x.type==='buy'&&x.wallet&&x.mint!==mint).forEach(x=>{if(!other.has(x.wallet))other.set(x.wallet,new Set());other.get(x.wallet).add(x.mint)});
  const overlap=[...buyerSet].filter(w=>(other.get(w)?.size||0)>0);
  const repeaters=[...buyerSet].filter(w=>(other.get(w)?.size||0)>=2);
  const snaps=(token.liquiditySnapshots||[]).filter(x=>n(x.value)>0&&n(x.time)!=null).slice().sort((a,b)=>a.time-b.time);
  const first=snaps[0],last=snaps.at(-1),liqChange=first&&last&&last.time>first.time?(last.value-first.value)/first.value:null;
  const liq=n(token.liquidity),vol=n(token.volume1h),b=n(token.buys1h),s=n(token.sells1h),change=n(token.priceChange1h);
  const turnover=liq>0&&vol!=null?vol/liq:null,sellRatio=b!=null&&s!=null&&b+s>0?s/(b+s):null,cohort=buyerSet.size?overlap.length/buyerSet.size:null;
  const alerts=[],add=(level,code,title,detail)=>alerts.push({level,code,title,detail});
  if(liqChange!=null&&last.time-first.time>=30000&&liqChange<=-.2)add('HIGH','LIQUIDITY_DRAIN','Liquidity contracting','Indexed liquidity fell '+pct(-liqChange)+'% across '+Math.round((last.time-first.time)/60000)+'m.');
  if(sellRatio!=null&&s+b>=10&&sellRatio>=.68)add('HIGH','SELL_DOMINANCE','Sell-side activity dominates',s+' sells / '+b+' buys in the provider 1h window.');
  if(turnover!=null&&turnover>=3)add('REVIEW','TURNOVER_DISLOCATION','Turnover is unusually high vs pool depth',turnover.toFixed(1)+'x reported 1h volume / indexed liquidity; churn or wash activity may contribute.');
  if(cohort!=null&&buyerSet.size>=3&&cohort>=.6)add('REVIEW','CROSS_LAUNCH_COHORT','Buyer cohort overlaps other launches',overlap.length+'/'+buyerSet.size+' observed buyers also bought another token in the same 10m browser window.');
  if(repeaters.length>=2)add('REVIEW','MULTI_LAUNCH_REPEATERS','Repeat multi-launch wallets observed',repeaters.length+' buyers also appeared on at least two other tokens in the same 10m window.');
  if(change!=null&&change<=-20)add('HIGH','PRICE_BREAKDOWN','Sharp 1h price deterioration','Provider-reported 1h change is '+change.toFixed(1)+'%.');
  if(token.topHolderPct!=null&&n(token.topHolderPct)>=4)add('REVIEW','HOLDER_THRESHOLD','Largest observed account exceeds 4%','Largest sampled token account is '+n(token.topHolderPct).toFixed(2)+'% of supply; not necessarily a beneficial owner.');
  const known=[liqChange!=null,sellRatio!=null,turnover!=null,cohort!=null,change!=null,token.topHolderPct!=null].filter(Boolean).length;
  const score=alerts.reduce((v,a)=>v+(a.level==='HIGH'?25:12),0);
  const metrics={observedTrades:recent.length,observedBuyers:buyerSet.size,crossLaunchBuyers:overlap.length,multiLaunchRepeaters:repeaters.length,crossLaunchBuyerPct:cohort==null?null:pct(cohort),liquidityChangePct:liqChange==null?null:pct(liqChange),turnoverRatio:turnover,sellRatio:sellRatio==null?null:pct(sellRatio)/100,snapshots:snaps.length,priceChange1h:change};
  return {mint,at,grade:known<2?'INSUFFICIENT DATA':score>=50?'SEVERE PATTERN':score>=25?'ELEVATED PATTERN':score>0?'WATCH PATTERN':'NO PATTERN OBSERVED',score,coverage:Math.round(known/6*100),alerts,metrics,caveat:'Browser-observed sample, not a complete chain-wide graph. Cohort overlap does not prove common ownership. No alert does not establish safety.'};
 }
 function render(token,state){
  const box=document.getElementById('forensicBrief');if(!box||!token)return;
  const a=analyse(token,state),m=a.metrics,tone=a.alerts.some(x=>x.level==='HIGH')?'bad':a.alerts.length?'warn':'good';
  const metric=(label,value)=>'<div class="detail-metric"><span>'+label+'</span><b>'+value+'</b></div>';
  box.innerHTML='<div class="pf-brief-heading"><span>LAUNCH FORENSICS / AUTOMATED</span><small>'+a.coverage+'% SIGNAL COVERAGE</small></div><div class="coin-brief-signal '+tone+'"><b>'+a.grade+'</b><small>'+a.alerts.length+' active patterns · '+m.observedTrades+' observed trades / 10m</small></div><div class="detail-grid">'+metric('OBSERVED BUYERS',m.observedBuyers??'—')+metric('CROSS-LAUNCH OVERLAP',m.crossLaunchBuyerPct==null?'UNKNOWN':m.crossLaunchBuyerPct+'%')+metric('LIQUIDITY CHANGE',m.liquidityChangePct==null?'NOT ENOUGH HISTORY':m.liquidityChangePct.toFixed(1)+'%')+metric('VOLUME / LIQUIDITY',m.turnoverRatio==null?'UNKNOWN':m.turnoverRatio.toFixed(2)+'x')+'</div>'+(a.alerts.length?a.alerts.map(x=>'<div class="risk-row '+(x.level==='HIGH'?'bad':'review')+'"><span class="risk-icon">'+(x.level==='HIGH'?'!':'△')+'</span><span><b>'+x.title+'</b><small>'+x.detail+'</small></span></div>').join(''):'<p class="tool-note">No defined pattern triggered from the currently observed sample. This is not a safety clearance.</p>')+'<p class="tool-note">'+a.caveat+'</p>';
  return a;
 }
 const api=Object.freeze({analyse,render});root.POKOBOT_FORENSICS=api;
 const core=root.SOL_SCOUT_CORE,st=root.POKOBOT_STATE;
 if(core&&st&&!root.__POKOBOT_FORENSICS_REGISTERED){
  root.__POKOBOT_FORENSICS_REGISTERED=true;const emitted=new Map(),fingerprints=new Map(),snapshotAt=new Map();
  core.registerModule('launch-forensics',async()=>{
   const rows=[...st.tokens.values()].slice(0,180),results=await Promise.all(rows.map(async t=>{
    const result=analyse(t,st),signature=JSON.stringify({grade:result.grade,coverage:result.coverage,alerts:result.alerts.map(x=>x.code),metrics:result.metrics});
    if(fingerprints.get(t.mint)!==signature){fingerprints.set(t.mint,signature);await core.putEntity('forensic',t.mint,result,[{source:'POKOBOT first-party observed data',verified:false}]);}
    if(Date.now()-(snapshotAt.get(t.mint)||0)>=60000){snapshotAt.set(t.mint,Date.now());await core.snapshot('forensic:'+t.mint,result,[{source:'POKOBOT first-party observed data',verified:false}]);}
    for(const alert of result.alerts){const key=t.mint+':'+alert.code,last=emitted.get(key)||0;if(Date.now()-last>120000){emitted.set(key,Date.now());core.emit('forensic:alert',{mint:t.mint,...alert,coverage:result.coverage})}}
    if(st.selected===t.mint)render(t,st);
    return result;
   }));
   return {tokens:results.length,alerts:results.reduce((sum,x)=>sum+x.alerts.length,0)};
  },{intervalMs:12000,priority:10,timeoutMs:10000});
 }
})(typeof window!=='undefined'?window:globalThis);
