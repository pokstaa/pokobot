/* Local chart analyst. Consumes the native chart's confirmed-swap candle events.
 * No network requests, AI calls, server invocation or extra provider subscription.
 */
(()=>{'use strict';
const $=id=>document.getElementById(id);
const pct=x=>Number.isFinite(x)?(x>0?'+':'')+x.toFixed(2)+'%':'—';
const fmt=x=>Number.isFinite(x)?x.toLocaleString(undefined,{maximumFractionDigits:3}):'—';
function analyse(detail){
 const candles=Array.isArray(detail?.candles)?detail.candles:[],recent=candles.slice(-30),last=recent.at(-1),first=recent[0];
 if(!last||!first)return{status:'WAITING FOR SWAPS',trend:'—',momentum:'—',volatility:'—',drawdown:'—',flow:'—',volume:'—',note:'No confirmed swaps for this token yet. No synthetic prices are used.'};
 const closes=recent.map(x=>Number(x.close)).filter(x=>Number.isFinite(x)&&x>0),returns=[];
 for(let i=1;i<closes.length;i++)returns.push((closes[i]/closes[i-1]-1)*100);
 const mean=returns.length?returns.reduce((a,b)=>a+b,0)/returns.length:0;
 const volatility=returns.length?Math.sqrt(returns.reduce((a,b)=>a+(b-mean)**2,0)/returns.length):null;
 const momentum=first.close>0?(last.close/first.close-1)*100:null;
 const peak=Math.max(...recent.map(x=>Number(x.high)||0)),drawdown=peak>0?(last.close/peak-1)*100:null;
 const buys=recent.reduce((a,x)=>a+(Number(x.buys)||0),0),sells=recent.reduce((a,x)=>a+(Number(x.sells)||0),0),flow=buys+sells?buys/(buys+sells)*100:null;
 const volumes=recent.map(x=>Number(x.volume)||0),tail=volumes.slice(-5),prior=volumes.slice(-10,-5),avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0,base=avg(prior),volumeRatio=base>0?avg(tail)/base:null;
 const trend=momentum==null?'UNKNOWN':momentum>1?'UPTREND':momentum< -1?'DOWNTREND':'SIDEWAYS';
 const signals=[];if(momentum!=null&&momentum>2)signals.push('positive price momentum');if(momentum!=null&&momentum< -2)signals.push('negative price momentum');if(flow!=null&&flow>60)signals.push('buy-dominant observed flow');if(flow!=null&&flow<40)signals.push('sell-dominant observed flow');if(volumeRatio!=null&&volumeRatio>1.8)signals.push('volume expansion');if(drawdown!=null&&drawdown< -8)signals.push('pullback from observed high');
 const enough=recent.length>=8;
 return{status:enough?'LIVE · OBSERVED':'EARLY SAMPLE',trend,momentum,volatility,drawdown,flow,volume:volumeRatio,signals,note:recent.length+' candles · '+recent.reduce((n,x)=>n+(Number(x.trades)||0),0)+' confirmed swaps · '+detail.range+' candles · '+(enough?'signals are descriptive, not predictions':'collecting more confirmed swaps before stronger interpretation')};
}
function render(d){
 const root=$('liveChartIntel');if(!root)return;const a=analyse(d);
 const set=(id,v)=>{const el=$(id);if(el)el.textContent=v};
 set('chartIntelStatus',a.status);set('chartIntelTrend',a.trend);set('chartIntelMomentum',pct(a.momentum));set('chartIntelVolatility',Number.isFinite(a.volatility)?a.volatility.toFixed(2)+'%':'—');set('chartIntelDrawdown',pct(a.drawdown));set('chartIntelFlow',Number.isFinite(a.flow)?a.flow.toFixed(0)+'% buys':'Unknown');set('chartIntelVolume',Number.isFinite(a.volume)?a.volume.toFixed(2)+'×':'Baseline pending');set('chartIntelSignals',a.signals?.length?a.signals.join(' · '):'No material signal');set('chartIntelNote',a.note);
 root.dataset.mint=d.mint||'';root.dataset.range=d.range||'';
}
window.addEventListener('pokobot:chart-update',e=>render(e.detail||{}));
window.POKOBOT_CHART_INTELLIGENCE=Object.freeze({analyse});
})();
