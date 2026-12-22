/* POKOBOT chart + research entry radar.
 * Chart patterns are derived from indexed OHLCV and confirmed live swaps.
 * A researched candidate additionally requires current, independent risk evidence.
 */
(()=>{'use strict';
const $=id=>document.getElementById(id),pct=x=>Number.isFinite(x)?(x>0?'+':'')+x.toFixed(2)+'%':'—',fresh=(t,ms=1800000)=>Number.isFinite(Number(t))&&Date.now()-Number(t)>=0&&Date.now()-Number(t)<=ms;
const blank={status:'WAITING FOR MARKET DATA',setup:'NO CONFIRMED SETUP',score:null,trend:'—',momentum:null,volatility:null,drawdown:null,flow:null,volume:null,signals:[],checks:[],research:[],researchStatus:'RESEARCH INCOMPLETE',note:'No verified chart candles are available. No synthetic prices are used.'};
function analyse(detail={}){
 const candles=(Array.isArray(detail.candles)?detail.candles:[]).filter(x=>Number(x.close)>0&&Number.isFinite(Number(x.close))).slice(-80);
 if(candles.length<2)return{...blank,status:'WAITING FOR MARKET DATA'};
 const swaps=(Array.isArray(detail.swapCandles)?detail.swapCandles:[]).filter(x=>Number(x.close)>0&&Number.isFinite(Number(x.close))).slice(-30);
 const history=(Array.isArray(detail.historyCandles)?detail.historyCandles:[]).filter(x=>Number(x.close)>0&&Number.isFinite(Number(x.close))).slice(-30);
 const closes=candles.map(x=>Number(x.close)),returns=[];
 for(let i=1;i<closes.length;i++)returns.push((closes[i]/closes[i-1]-1)*100);
 const mean=returns.length?returns.reduce((a,b)=>a+b,0)/returns.length:0;
 const volatility=returns.length?Math.sqrt(returns.reduce((a,b)=>a+(b-mean)**2,0)/returns.length):null;
 const momentum=closes.length>1?(closes.at(-1)/closes[0]-1)*100:null;
 const peak=Math.max(...candles.map(x=>Number(x.high)||Number(x.close)||0)),drawdown=peak>0?(closes.at(-1)/peak-1)*100:null;
 const last=candles.at(-1),prev=candles.at(-2),low=Number(last.low)||Number(last.close),high=Number(last.high)||Number(last.close),close=Number(last.close);
 const pullback=drawdown!=null&&drawdown<=-5&&drawdown>=-30;
 const rebound=close>Number(prev.close)&&close>=low+(high-low)*.55;
 const sumFlow=rows=>{const buys=rows.reduce((n,x)=>n+(Number(x.buys)||0),0),sells=rows.reduce((n,x)=>n+(Number(x.sells)||0),0),trades=rows.reduce((n,x)=>n+(Number(x.trades)||0),0);return{buys,sells,trades,pct:buys+sells?buys/(buys+sells)*100:null}};
 const priorFlow=sumFlow(swaps.slice(-6,-3)),recentFlow=sumFlow(swaps.slice(-3));
 const flowEvidence=swaps.length>=6&&recentFlow.trades>=3&&priorFlow.trades>=2&&recentFlow.pct!=null&&priorFlow.pct!=null;
 const improvingFlow=flowEvidence&&recentFlow.pct>=55&&recentFlow.pct>=priorFlow.pct+5;
 const volRows=history.length>=10?history:swaps.length>=10?swaps:[];
 const volumes=volRows.map(x=>Number(x.volume)||0),recentVol=volumes.slice(-5),priorVol=volumes.slice(-10,-5);
 const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0,volumeRatio=recentVol.length===5&&priorVol.length===5&&avg(priorVol)>0?avg(recentVol)/avg(priorVol):null;
 const volumeConfirm=volumeRatio!=null&&volumeRatio>=1.15,volatilityOK=volatility!=null&&volatility<=18,enough=candles.length>=12;
 const checks=[
  {key:'pullback',label:'5–30% pullback from observed high',pass:pullback,weight:25},
  {key:'rebound',label:'Rebound candle confirmation',pass:rebound,weight:25},
  {key:'flow',label:'Confirmed swap buy pressure improving',pass:improvingFlow,weight:20},
  {key:'volume',label:'Volume above prior five-candle baseline',pass:volumeConfirm,weight:15},
  {key:'volatility',label:'Observed volatility within filter',pass:volatilityOK,weight:15}
 ];
 const score=enough?checks.reduce((n,x)=>n+(x.pass?x.weight:0),0):null;
 const chartSetup=!enough?'COLLECTING DATA':score>=75&&improvingFlow?'CHART BUY CANDIDATE':score>=50?'SETUP FORMING':'NO CONFIRMED SETUP';
 const t=detail.token||{},w=detail.wallet||{},rug=t.rugCheckEvidence||{},risks=Array.isArray(rug.risks)?rug.risks:[];
 const highRug=risks.some(x=>/critical|danger|high/i.test(String(x.level||'')));
 const creator=t.creatorProfile||{};
 const research=[
  {key:'depth',label:'Pool liquidity ≥ $25k',state:t.liquidity==null?'unknown':Number(t.liquidity)>=25000?'pass':'fail',detail:t.liquidity==null?'Liquidity not indexed':'$'+Number(t.liquidity).toLocaleString('en-US',{maximumFractionDigits:0})+' indexed'},
  {key:'market',label:'1h buy flow and volume',state:t.volume1h==null||t.buys1h==null||t.sells1h==null?'unknown':Number(t.volume1h)>0&&Number(t.buys1h)>Number(t.sells1h)?'pass':'fail',detail:t.volume1h==null?'Provider data unavailable':Number(t.buys1h)+' buys / '+Number(t.sells1h)+' sells'},
  {key:'holders',label:'Fresh holder concentration scan',state:!fresh(t.holderScanAt)?'unknown':Number(t.holderThresholdCount||0)>0?'review':'pass',detail:!fresh(t.holderScanAt)?'Run on-chain holder scan':Number(t.holderThresholdCount||0)+' accounts at or above 4%'},
  {key:'authority',label:'Mint / freeze authority check',state:!fresh(t.chainRiskCheckedAt)||t.mintAuthorityActive==null||t.freezeAuthorityActive==null?'unknown':t.mintAuthorityActive||t.freezeAuthorityActive?'fail':'pass',detail:!fresh(t.chainRiskCheckedAt)?'On-chain check missing or stale':t.mintAuthorityActive||t.freezeAuthorityActive?'Authority remains active':'Both authorities reported inactive'},
  {key:'rug',label:'Independent RugCheck report',state:!fresh(rug.checkedAt)||rug.status!=='OBSERVED'?'unknown':highRug?'fail':'pass',detail:!fresh(rug.checkedAt)||rug.status!=='OBSERVED'?'Run RugCheck':highRug?'High-severity risk item returned':risks.length+' risk rows returned; absence is not a safety guarantee'},
  {key:'creator',label:'Creator wallet history',state:!t.creator||!creator.observations?'unknown':Number(creator.observations)>=5&&Number(creator.distinctTokens)>=2?'pass':'review',detail:!t.creator?'Creator address unavailable':(creator.observations||0)+' local observations · '+(creator.distinctTokens||0)+' tokens · '+(creator.confidence||'LOW')+' confidence'},
  {key:'wallets',label:'Observed buyer / cluster evidence',state:Number(w.observationWindowEvents||0)<5||Number(w.uniqueBuyers||0)<3?'unknown':Number(w.pairs||0)>0||Number(w.sharedFunders||0)>0?'review':'pass',detail:(w.uniqueBuyers||0)+' observed buyers · '+(w.pairs||0)+' repeat co-buy pairs · '+(w.sharedFunders||0)+' shared funders'}
 ];
 const failed=research.some(x=>x.state==='fail'),review=research.some(x=>x.state==='review'),unknown=research.some(x=>x.state==='unknown'),allPass=research.every(x=>x.state==='pass');
 const researchStatus=failed?'RISK CHECK FAILED':review?'MANUAL REVIEW REQUIRED':unknown?'RESEARCH INCOMPLETE':'RESEARCH CHECKS PASSED';
 const researched=chartSetup==='CHART BUY CANDIDATE'&&allPass;
 const setup=failed?'ENTRY BLOCKED · RISK CHECK':review?'CHART CANDIDATE · REVIEW REQUIRED':researched?'RESEARCHED BUY CANDIDATE':chartSetup==='CHART BUY CANDIDATE'?'CHART CANDIDATE · RESEARCH INCOMPLETE':chartSetup;
 const trend=momentum==null?'UNKNOWN':momentum>1?'UPTREND':momentum< -1?'DOWNTREND':'SIDEWAYS';
 const signals=[];if(pullback)signals.push('observed pullback');if(rebound)signals.push('rebound candle');if(improvingFlow)signals.push('swap buy pressure improving');if(volumeConfirm)signals.push('volume confirmation');if(!volatilityOK&&volatility!=null)signals.push('high volatility');
 const note=!enough?'Collecting at least 12 indexed candles.':!flowEvidence?'Chart pattern is provisional: insufficient confirmed swap buckets to verify improving buy pressure.':failed?'An independent risk check failed. Do not treat this as an entry candidate.':review?'Chart conditions are present, but concentration or wallet-cluster evidence needs manual review.':unknown?'Chart candidate only. Complete the missing holder, authority, RugCheck, creator and wallet checks before calling this researched.':researched?'Chart setup and all available independent research gates passed. Recheck live liquidity, fees, slippage and execution before any order.':score>=50?'Some dip conditions are present, but the full chart confirmation is not there.':'No sufficiently confirmed dip/reversal setup in the observed data.';
 return{status:'LIVE · '+candles.length+' CANDLES',setup,chartSetup,score,trend,momentum,volatility,drawdown,flow:recentFlow.pct,volume:volumeRatio,signals,checks,research,researchStatus,researched,note,swapCandles:swaps.length,range:detail.range||'unknown'};
}
function render(d){
 const root=$('liveChartIntel');if(!root)return;const a=analyse(d),set=(id,v)=>{const el=$(id);if(el)el.textContent=v};
 set('chartIntelStatus',a.status);set('chartIntelTrend',a.trend);set('chartIntelMomentum',pct(a.momentum));set('chartIntelVolatility',Number.isFinite(a.volatility)?a.volatility.toFixed(2)+'%':'—');set('chartIntelDrawdown',pct(a.drawdown));set('chartIntelFlow',Number.isFinite(a.flow)?a.flow.toFixed(0)+'% buys':'Awaiting confirmed swaps');set('chartIntelVolume',Number.isFinite(a.volume)?a.volume.toFixed(2)+'×':'Baseline pending');set('chartIntelSignals',a.signals?.length?a.signals.join(' · '):'No material signal');set('chartIntelSetup',a.setup+(Number.isFinite(a.score)?' · '+a.score+'/100':''));set('chartIntelNote',a.note);set('chartIntelResearchStatus',a.researchStatus);set('chartIntelResearchChecks',a.research.map(x=>(x.state==='pass'?'✓ ':x.state==='fail'?'✕ ':x.state==='review'?'! ':'? ')+x.label+': '+x.detail).join(' · '));
 const card=$('chartIntelOpportunity');if(card){card.dataset.setup=a.setup;card.dataset.chartSetup=a.chartSetup;card.dataset.researched=a.researched?'true':'false'}
 root.dataset.mint=d.mint||'';root.dataset.range=d.range||'';root.dataset.setup=a.setup;root.dataset.score=Number.isFinite(a.score)?String(a.score):'';
}
window.addEventListener('pokobot:chart-update',e=>render(e.detail||{}));
window.POKOBOT_CHART_INTELLIGENCE=Object.freeze({analyse});
})();