/* Confirmed-swap chart analyst. A chart setup is a research candidate, never a trade instruction. */
(()=>{'use strict';
const $=id=>document.getElementById(id);
const pct=x=>Number.isFinite(x)?(x>0?'+':'')+x.toFixed(2)+'%':'—';
function analyse(detail){
 const candles=Array.isArray(detail?.candles)?detail.candles:[],recent=candles.slice(-30),last=recent.at(-1),first=recent[0];
 const waiting={status:'WAITING FOR SWAPS',setup:'NO SETUP',score:null,trend:'—',momentum:null,volatility:null,drawdown:null,flow:null,volume:null,signals:[],checks:[],note:'No confirmed swaps for this token yet. No synthetic prices are used.'};
 if(!last||!first)return waiting;
 const valid=recent.filter(x=>Number(x.close)>0&&Number.isFinite(Number(x.close)));
 if(valid.length<2)return waiting;
 const closes=valid.map(x=>Number(x.close)),returns=[];
 for(let i=1;i<closes.length;i++)returns.push((closes[i]/closes[i-1]-1)*100);
 const mean=returns.length?returns.reduce((a,b)=>a+b,0)/returns.length:0;
 const volatility=returns.length?Math.sqrt(returns.reduce((a,b)=>a+(b-mean)**2,0)/returns.length):null;
 const momentum=closes.length>1?(closes.at(-1)/closes[0]-1)*100:null;
 const peak=Math.max(...valid.map(x=>Number(x.high)||Number(x.close)||0)),drawdown=peak>0?(closes.at(-1)/peak-1)*100:null;
 const sumFlow=a=>{const b=a.reduce((n,x)=>n+(Number(x.buys)||0),0),s=a.reduce((n,x)=>n+(Number(x.sells)||0),0);return b+s?b/(b+s)*100:null};
 const flow=sumFlow(valid),priorFlow=sumFlow(valid.slice(-10,-5)),recentFlow=sumFlow(valid.slice(-5));
 const volumes=valid.map(x=>Number(x.volume)||0),tail=volumes.slice(-5),prior=volumes.slice(-10,-5),avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0,base=avg(prior),volumeRatio=base>0?avg(tail)/base:null;
 const prev=valid.at(-2),lastClose=Number(last.close),prevClose=Number(prev.close),lastLow=Number(last.low)||lastClose,lastHigh=Number(last.high)||lastClose;
 const rebound=lastClose>prevClose&&lastClose>0&&lastClose>=lastLow+(lastHigh-lastLow)*.55;
 const improvingFlow=recentFlow!=null&&recentFlow>=52&&(priorFlow==null||recentFlow>=priorFlow+5);
 const pullback=drawdown!=null&&drawdown<=-5&&drawdown>=-30;
 const volumeConfirm=volumeRatio!=null&&volumeRatio>=1.15;
 const volatilityOK=volatility!=null&&volatility<=18;
 const enough=valid.length>=12;
 const checks=[
  {key:'pullback',label:'5–30% pullback from observed high',pass:pullback,weight:25},
  {key:'rebound',label:'Price rebound confirmation',pass:rebound,weight:25},
  {key:'flow',label:'Buy flow improving',pass:improvingFlow,weight:20},
  {key:'volume',label:'Volume confirmation',pass:volumeConfirm,weight:15},
  {key:'volatility',label:'Volatility within chart filter',pass:volatilityOK,weight:15}
 ];
 const score=enough?checks.reduce((n,x)=>n+(x.pass?x.weight:0),0):null;
 const setup=!enough?'COLLECTING DATA':score>=75?'BUY SETUP CANDIDATE':score>=50?'SETUP FORMING':'NO CONFIRMED SETUP';
 const trend=momentum==null?'UNKNOWN':momentum>1?'UPTREND':momentum< -1?'DOWNTREND':'SIDEWAYS';
 const signals=[];if(pullback)signals.push('pullback from observed high');if(rebound)signals.push('rebound candle');if(improvingFlow)signals.push('buy flow improving');if(volumeConfirm)signals.push('volume confirmation');if(!volatilityOK&&volatility!=null)signals.push('high volatility');
 const note=!enough?'Collecting at least 12 confirmed candles.':score>=75?'Chart-only candidate. Verify liquidity, holder/creator risk, pool age and live execution conditions before considering an entry.':score>=50?'Some dip conditions are present, but confirmation is incomplete.':'No sufficiently confirmed dip/reversal setup in the observed candles.';
 return{status:enough?'LIVE · OBSERVED':'EARLY SAMPLE',setup,score,trend,momentum,volatility,drawdown,flow,volume:volumeRatio,signals,checks,note,candles:valid.length,trades:recent.reduce((n,x)=>n+(Number(x.trades)||0),0),range:detail.range||'unknown'};
}
function render(d){
 const root=$('liveChartIntel');if(!root)return;const a=analyse(d),set=(id,v)=>{const el=$(id);if(el)el.textContent=v};
 set('chartIntelStatus',a.status);set('chartIntelTrend',a.trend);set('chartIntelMomentum',pct(a.momentum));set('chartIntelVolatility',Number.isFinite(a.volatility)?a.volatility.toFixed(2)+'%':'—');set('chartIntelDrawdown',pct(a.drawdown));set('chartIntelFlow',Number.isFinite(a.flow)?a.flow.toFixed(0)+'% buys':'Unknown');set('chartIntelVolume',Number.isFinite(a.volume)?a.volume.toFixed(2)+'×':'Baseline pending');set('chartIntelSignals',a.signals?.length?a.signals.join(' · '):'No material signal');set('chartIntelSetup',a.setup+(Number.isFinite(a.score)?' · '+a.score+'/100':''));set('chartIntelNote',a.note);
 root.dataset.mint=d.mint||'';root.dataset.range=d.range||'';root.dataset.setup=a.setup;root.dataset.score=Number.isFinite(a.score)?String(a.score):'';
}
window.addEventListener('pokobot:chart-update',e=>render(e.detail||{}));
window.POKOBOT_CHART_INTELLIGENCE=Object.freeze({analyse});
})();
