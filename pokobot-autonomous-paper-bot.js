/* POKOBOT Optional Local Paper Trader v1.9.2
 * Deterministic, evidence-gated simulation. No wallet, keys, swaps, or network calls.
 */
(()=>{'use strict';
const $=id=>document.getElementById(id),STORE='pokobot_paper_bot_v1';
const START=10,STAKE=1.5,MAX_OPEN=3,STOP=-12,TAKE=22,TRAIL_ARM=15,TRAIL_GIVEBACK=10,DAILY_STOP=.15,FEE_SIDE=.005,MAX_AGE=60*60*1000,MAX_PRICE_AGE=180000,WORKER='https://pokobot-intel.calebpoko12.workers.dev',CLIENT_STORE='pokobot_paper_client_v1',PENDING_STORE='pokobot_paper_learning_queue_v1';
const FEATURE_KEYS=['liquidity','volume','buyPressure','momentum','poolAge','narrative','churnRisk'];
function clientId(){try{let id=localStorage.getItem(CLIENT_STORE);if(!/^[a-f0-9-]{36}$/i.test(id||'')){id=crypto.randomUUID();localStorage.setItem(CLIENT_STORE,id)}return id}catch{return '00000000-0000-4000-8000-000000000001'}}
const CLIENT_ID=clientId();
let model={sampleCount:0,weights:{},bias:0,status:'CONNECTING',meanReturnPct:null,winRate:null,updatedAt:null},data=load(),active=false,lastScan=0,lastRender=0,lastDecision='Waiting for market evidence.',timer=null,cycle=0,lastModelFetch=0;
function fresh(){return{version:1,initial:START,cash:START,realized:0,positions:[],trades:[],cooldowns:{},dayKey:new Date().toISOString().slice(0,10),dayStartEquity:START,peakEquity:START,updatedAt:Date.now()}}
function load(){try{const x=JSON.parse(localStorage.getItem(STORE)||'null');if(x?.version===1&&Number.isFinite(x.cash)&&Array.isArray(x.positions)&&Array.isArray(x.trades))return x}catch{}return fresh()}
function save(){data.updatedAt=Date.now();try{localStorage.setItem(STORE,JSON.stringify(data))}catch{}}
const n=x=>x==null||x===''||!Number.isFinite(Number(x))?null:Number(x);
const money=x=>'$'+Number(x||0).toFixed(2);
const pct=x=>(x>=0?'+':'')+Number(x||0).toFixed(1)+'%';
function dayRoll(){const day=new Date().toISOString().slice(0,10);if(day!==data.dayKey){data.dayKey=day;data.dayStartEquity=equity();}}
function mark(p){const t=window.POKOBOT_STATE?.tokens?.get(p.mint);const price=n(t?.price);if(price==null||price<=0||Date.now()-Number(t.dexUpdatedAt||0)>MAX_PRICE_AGE)return null;return{price,token:t}}
function equity(){return data.cash+data.positions.reduce((sum,p)=>{const m=mark(p);return sum+p.quantity*(m?.price||p.lastPrice||p.entryPrice)},0)}
function unrealized(){return data.positions.reduce((sum,p)=>{const m=mark(p);const px=m?.price||p.lastPrice||p.entryPrice;return sum+(p.quantity*px-p.cost)},0)}
function evaluate(t,now=Date.now()){
 const reasons=[],blockers=[];let score=0;
 const price=n(t.price),liq=n(t.liquidity),vol=n(t.volume1h),buys=n(t.buys1h),sells=n(t.sells1h),change=n(t.priceChange1h),created=n(t.pairCreatedAt||t.poolCreatedAt||t.firstSeenAt||t.createdAt),age=created?now-created:null,updated=n(t.dexUpdatedAt);
 if(!t.mint||price==null||price<=0)blockers.push('No verified USD price');
 if(updated==null||now-updated>MAX_PRICE_AGE)blockers.push('Price feed is stale');
 if(liq==null||liq<15000)blockers.push('Liquidity below $15k or unknown');
 if(vol==null||vol<1000)blockers.push('1h volume below $1k or unknown');
 if(buys==null||sells==null||buys+sells<10)blockers.push('Insufficient 1h trade-count evidence');
 if(change==null)blockers.push('1h price-change evidence missing');
 if(age==null)blockers.push('Pool age unknown');
 if(liq!=null){if(liq>=50000){score+=20;reasons.push('Deep liquidity +20')}else if(liq>=25000){score+=15;reasons.push('Usable liquidity +15')}else if(liq>=15000){score+=8;reasons.push('Thin-but-eligible liquidity +8')}}
 if(vol!=null){if(vol>=20000){score+=15;reasons.push('Strong 1h activity +15')}else if(vol>=5000){score+=10;reasons.push('Healthy 1h activity +10')}else if(vol>=1000){score+=5;reasons.push('Minimum activity +5')}}
 if(buys!=null&&sells!=null&&buys+sells>=10){const ratio=buys/Math.max(1,sells);if(ratio>=2){score+=20;reasons.push('Buy pressure 2x+ +20')}else if(ratio>=1.25){score+=15;reasons.push('Positive buy pressure +15')}else if(ratio>=1){score+=8;reasons.push('Buyers marginally lead +8')}else{score-=15;blockers.push('Sell count exceeds buys')}}
 if(change!=null){if(change>=1&&change<=25){score+=10;reasons.push('Positive, not-extreme momentum +10')}else if(change>=0&&change<1){score+=4;reasons.push('Momentum stabilising +4')}else if(change< -8){score-=20;blockers.push('Negative momentum')}else if(change<0){score-=8;reasons.push('Weak price trend -8')}else{score-=10;blockers.push('Price extension / chase risk')}}
 if(age!=null){if(age>=60000&&age<=6*3600000){score+=10;reasons.push('Established initial pool +10')}else if(age>6*3600000&&age<=86400000){score+=5;reasons.push('Mature pool +5')}else if(age<60000){score-=20;blockers.push('Pool younger than 60 seconds')}else{score-=5;blockers.push('Pool older than 24 hours')}}
 const theme=t.theme?.name||'UNCLASSIFIED';if(theme!=='UNCLASSIFIED'){score+=5;reasons.push('Classified narrative +5')}
 if(liq!=null&&vol!=null&&liq>0&&vol/liq>5){score-=15;blockers.push('Extreme volume/liquidity churn')}
 if(change!=null&&change< -15){score-=15;blockers.push('Sharp downside move')}
 if(Array.isArray(t.liquiditySnapshots)&&t.liquiditySnapshots.length>=2){const first=t.liquiditySnapshots[0],last=t.liquiditySnapshots.at(-1);if(first?.value>0&&(first.value-last.value)/first.value>=.2){score-=20;blockers.push('Observed liquidity drain')}}
 const flags=[];if(liq!=null&&liq<25000)flags.push('thin liquidity');if(buys!=null&&sells!=null&&sells>buys)flags.push('sell-dominant flow');
 if(flags.length)reasons.push('Risk checks: '+flags.join(', '));
 const log10=v=>Math.log10(Math.max(1,v)),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const features={liquidity:liq==null?0:clamp((log10(liq)-4.2)/1.8,-1,1),volume:vol==null?0:clamp((log10(vol)-3)/2.5,-1,1),buyPressure:buys==null||sells==null?0:clamp((buys-sells)/Math.max(1,buys+sells),-1,1),momentum:change==null?0:clamp(change/20,-1,1),poolAge:age==null?0:clamp((log10(age/1000)-2)/3,-1,1),narrative:theme==='UNCLASSIFIED'?0:1,churnRisk:liq==null||vol==null||liq<=0?0:clamp((vol/liq)/5,0,1)};
 let modelAdjustment=0;if(model.sampleCount>=15){let z=Number(model.bias)||0;for(const key of FEATURE_KEYS)z+=(Number(model.weights?.[key])||0)*features[key];modelAdjustment=clamp(Math.tanh(z)*8,-8,8);score+=modelAdjustment;reasons.push('Cloudflare 7d adaptive adjustment '+(modelAdjustment>=0?'+':'')+modelAdjustment.toFixed(1))}
 return{mint:t.mint,name:t.name||t.symbol||t.mint,price,score:Math.max(0,Math.min(100,score)),eligible:blockers.length===0&&score>=70,reasons,blockers,theme,observedAt:updated,features,modelAdjustment};
}
function log(type,p,detail){data.trades.unshift({id:(crypto.randomUUID?.()||String(Date.now()+Math.random())),time:Date.now(),type,mint:p.mint,name:p.name,price:p.price||p.entryPrice||null,usd:p.usd||p.cost||0,pnl:p.pnl??null,detail});data.trades=data.trades.slice(0,100);lastDecision=detail;save()}
function open(t,ev){if(data.positions.length>=MAX_OPEN||data.cash<STAKE*(1+FEE_SIDE))return false;const cost=STAKE,fee=cost*FEE_SIDE,qty=cost/ev.price;data.cash-=cost+fee;const p={mint:t.mint,name:t.name||t.symbol||t.mint,entryPrice:ev.price,lastPrice:ev.price,quantity:qty,cost:cost+fee,stake:cost,entryFee:fee,peakPrice:ev.price,openedAt:Date.now(),score:ev.score,theme:ev.theme,reasons:ev.reasons,features:ev.features,modelAdjustment:ev.modelAdjustment||0};data.positions.push(p);log('PAPER BUY',p,'Opened '+p.name+' at '+money(ev.price)+' · score '+ev.score+'/100 · '+ev.reasons.join('; '));return true}
function close(p,price,why){const gross=p.quantity*price,fee=gross*FEE_SIDE,proceeds=gross-fee,pnl=proceeds-p.cost,closedAt=Date.now();data.cash+=proceeds;data.realized+=pnl;data.positions=data.positions.filter(x=>x.mint!==p.mint);data.cooldowns[p.mint]=closedAt+30*60*1000;log('PAPER SELL',{...p,price,usd:proceeds,pnl},why+' · net '+money(pnl));if(p.features)submitLearning({clientId:CLIENT_ID,eventId:p.mint+':'+p.openedAt+':'+closedAt,mint:p.mint,openedAt:p.openedAt,closedAt,returnPct:p.cost>0?pnl/p.cost*100:0,holdSeconds:Math.max(0,(closedAt-p.openedAt)/1000),exitReason:why,features:p.features});}
function tick(){const now=Date.now();dayRoll();cycle++;
 for(const p of [...data.positions]){const m=mark(p);if(!m)continue;const price=m.price;p.lastPrice=price;p.peakPrice=Math.max(p.peakPrice||p.entryPrice,price);const change=(price/p.entryPrice-1)*100;let reason=null;if(change<=STOP)reason='Hard stop '+pct(change);else if(change>=TAKE)reason='Take-profit '+pct(change);else if(p.peakPrice>=p.entryPrice*(1+TRAIL_ARM/100)&&price<=p.peakPrice*(1-TRAIL_GIVEBACK/100))reason='Trailing protection from '+pct((p.peakPrice/p.entryPrice-1)*100);else if(now-p.openedAt>=MAX_AGE)reason='Maximum holding time';if(reason)close(p,price,reason)}
 const eq=equity();data.peakEquity=Math.max(data.peakEquity||START,eq);const dailyLoss=(data.dayStartEquity-eq)/Math.max(.01,data.dayStartEquity);
 if(active&&now-lastScan>=5000&&dailyLoss<DAILY_STOP&&data.positions.length<MAX_OPEN&&data.cash>=STAKE*(1+FEE_SIDE)){lastScan=now;
  const state=window.POKOBOT_STATE,rows=state?.tokens?[...state.tokens.values()].slice(0,200):[],ranked=rows.map(t=>evaluate(t,now)).sort((a,b)=>b.score-a.score);
  const chosen=ranked.find(x=>x.eligible&&!data.positions.some(p=>p.mint===x.mint)&&(data.cooldowns[x.mint]||0)<now);
  if(chosen){const token=state.tokens.get(chosen.mint);if(token&&open(token,chosen))lastDecision='Independent paper entry: '+chosen.name+' · '+chosen.score+'/100'}
  else{const top=ranked[0];lastDecision=top?(top.name+': '+(top.blockers[0]||('Score '+top.score+'/100 below 70'))):'Waiting for token market data'}
 }else if(active&&dailyLoss>=DAILY_STOP){active=false;lastDecision='Daily drawdown limit reached. New entries halted.'}
 if(cycle%3===0)save();render();
}

function pending(){try{const q=JSON.parse(localStorage.getItem(PENDING_STORE)||'[]');return Array.isArray(q)?q:[]}catch{return[]}}
function queueLearning(event){const q=pending();if(!q.some(x=>x.eventId===event.eventId))q.push(event);try{localStorage.setItem(PENDING_STORE,JSON.stringify(q.slice(-50)))}catch{}}
function acceptModel(next){if(!next||!Number.isFinite(Number(next.sampleCount)))return;model={...model,...next,weights:{...(next.weights||{})}};render()}
async function fetchModel(force=false){const now=Date.now();if(!force&&now-lastModelFetch<15*60*1000)return;lastModelFetch=now;try{const r=await fetch(WORKER+'/api/paper/model?clientId='+encodeURIComponent(CLIENT_ID),{signal:AbortSignal.timeout(7000)});const j=await r.json();if(r.ok&&j.ok)acceptModel(j.model);else model.status=j.error||'CLOUD SYNC UNAVAILABLE'}catch{model.status='CLOUD SYNC OFFLINE'}}
async function submitLearning(event){queueLearning(event);await flushLearning()}
async function flushLearning(){const q=pending();if(!q.length)return;const event=q[0];try{const r=await fetch(WORKER+'/api/paper/learn',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(event),signal:AbortSignal.timeout(8000)});const j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'Cloudflare learning rejected');const left=pending().filter(x=>x.eventId!==event.eventId);localStorage.setItem(PENDING_STORE,JSON.stringify(left));if(j.model)acceptModel(j.model);lastDecision='Cloudflare learned from a completed paper trade · '+model.sampleCount+' outcomes in the last 7 days.';save();render()}catch{model.status='SYNC QUEUED · RETRY LATER'}}

function render(){const root=$('paperBotPanel');if(!root)return;const viewTrades=data.trades,viewPositions=data.positions,viewCash=data.cash,viewRealized=data.realized,eq=equity(),up=unrealized(),wins=viewTrades.filter(x=>x.type==='PAPER SELL'&&x.pnl>0).length,closed=viewTrades.filter(x=>x.type==='PAPER SELL').length,winRate=closed?wins/closed*100:0;
 const set=(id,value)=>{const e=$(id);if(e)e.textContent=value};
 set('paperBotMode',active?'LOCAL PAPER SIMULATION':data.positions.length?'PAUSED · MANAGING POSITIONS':'PAPER BOT PAUSED');set('paperEquity',money(eq));set('paperCash',money(viewCash));set('paperRealized',money(viewRealized));set('paperUnrealized',money(up));set('paperWinRate',closed?winRate.toFixed(0)+'%':'—');set('paperTradeCount',String(closed));set('paperModelStatus',model.status||'CONNECTING');set('paperModelSamples',String(model.sampleCount||0)+' / 7D');set('paperModelWinRate',model.winRate==null?'—':(Number(model.winRate)*100).toFixed(0)+'%');set('paperModelMean',model.meanReturnPct==null?'—':pct(model.meanReturnPct));set('paperModelUpdated',model.updatedAt?'MODEL UPDATED '+new Date(model.updatedAt).toLocaleTimeString():'WAITING FOR CLOUDFLARE');set('paperMarketContext','Local observed market data · model sync is optional');set('paperOpenCount',String(viewPositions.length)+' / '+MAX_OPEN);set('paperLastDecision',lastDecision);set('paperHeartbeat','LOCAL UPDATE '+new Date().toLocaleTimeString());
 const pos=$('paperPositions');if(pos){pos.replaceChildren();if(!viewPositions.length)pos.append(node('div','No open paper positions. The bot will only enter when required market evidence is present.','quiet'));for(const p of viewPositions){const m=mark(p),price=m?.price||p.lastPrice||p.entryPrice,pnl=(p.quantity*price-p.cost),el=node('div','', 'paper-position');el.append(node('b',p.name),node('span',money(p.cost)+' deployed · '+pct((price/p.entryPrice-1)*100)+' · net '+money(pnl),'paper-pnl'));pos.append(el)}}
 const tape=$('paperTradeTape');if(tape){tape.replaceChildren();if(!viewTrades.length)tape.append(node('div','No simulated trades yet.','quiet'));for(const tr of viewTrades.slice(0,8)){const row=node('div','','paper-trade-row');row.append(node('span',tr.type+' · '+tr.name),node('b',(tr.pnl==null?'':money(tr.pnl)+' · ')+new Date(tr.time).toLocaleTimeString()));row.title=tr.detail;tape.append(row)}}
 const button=$('paperBotToggle');if(button){button.disabled=false;button.textContent=active?'PAUSE LOCAL BOT':'START LOCAL $10 SIMULATION'}set('paperBotMode',active?'LOCAL PAPER SIMULATION':viewPositions.length?'PAUSED · MANAGING POSITIONS':'PAPER BOT PAUSED');set('paperBotStartMode','LOCAL-ONLY SIMULATION · NO REAL FUNDS OR LIVE TRANSACTIONS');
}
function node(tag,text,cls){const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e}
function start(){startLocal()}
function pause(){pauseLocal()}
function reset(){if(!confirm('Reset the local $10 paper portfolio and clear simulated positions and trade tape? Cloudflare learning history is retained.'))return;active=false;if(timer){clearInterval(timer);timer=null}data=fresh();lastDecision='Local paper account reset to $10.00.';save();render()}
function startLocal(){active=true;lastDecision='Local paper simulation started.';tick();if(!timer)timer=setInterval(tick,2000);render()}
function pauseLocal(){active=false;lastDecision='Local paper simulation paused; open positions remain monitored.';if(!data.positions.length&&timer){clearInterval(timer);timer=null}render()}
function candidates(){const s=window.POKOBOT_STATE,now=Date.now();return s?.tokens?[...s.tokens.values()].slice(0,300).map(t=>evaluate(t,now)).sort((a,b)=>b.score-a.score):[]}
function init(){const root=$('paperBotPanel');if(!root)return;const lab=root.closest('details.optional-paper-lab');$('paperBotToggle')?.addEventListener('click',()=>active?pause():start());$('paperBotReset')?.addEventListener('click',reset);const openLab=()=>{if(!lab||lab.open){fetchModel(true);if(pending().length)flushLearning();render()}};lab?.addEventListener('toggle',()=>{if(lab.open)openLab();else pauseLocal()});if(!lab||lab.open)openLab();else render()}
window.POKOBOT_PAPER_BOT=Object.freeze({evaluate,tick,start,pause,reset,startLocal,pauseLocal,candidates,snapshot:()=>JSON.parse(JSON.stringify(data)),model:()=>JSON.parse(JSON.stringify(model)),server:()=>({ready:false,localOnly:true}),isActive:()=>active,refreshModel:()=>fetchModel(true)});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();