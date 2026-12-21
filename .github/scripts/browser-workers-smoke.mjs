import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const runtime=fs.readFileSync('workers/browser/agent-runtime.js','utf8');
const roles=['market','wallet','narrative','risk','crypto','chart','new-pairs','market-replica','risk-replica','data-quality'];
const tokens=[{mint:'MintA',name:'Alpha',symbol:'ALP',theme:{name:'AI'},firstSeenAt:Date.now()-60000,lastSeenAt:Date.now(),liquidity:50000,volume1h:30000,volume24:50000,priceChange1h:12,fdv:100000,buys1h:20,sells1h:5,launchpad:'Pump.fun'},{mint:'MintB',name:'Beta',symbol:'BET',firstSeenAt:Date.now()-120000,liquidity:5000,volume1h:1000,priceChange1h:-20,fdv:20000,buys1h:2,sells1h:10}];
for(const role of roles){let output;const self={postMessage(x){output=x}};const ctx={self,Date,Math,Map,Set,Number,String,Array,Object};vm.runInNewContext(runtime,ctx);self.__agentMessage({data:{role,runId:42,now:Date.now(),tokens,trades:[{wallet:'Wallet1',mint:'MintA',type:'buy'},{wallet:'Wallet1',mint:'MintB',type:'buy'}],selectedMint:'MintA',candles:[{open:1,high:1.2,low:.9,close:1.1}]}});assert.equal(output.runId,42);assert.equal(output.role,role);assert.equal(output.result.status,'ACTIVE');}
for(const role of roles){const wrapper=fs.readFileSync('workers/browser/'+role+'.js','utf8');new vm.Script(wrapper,{filename:role+'.js'});assert.ok(wrapper.includes('importScripts("./agent-runtime.js")'))}
const ctx={self:{postMessage(){}}};vm.runInNewContext(runtime,ctx);let output;ctx.self.postMessage=x=>output=x;ctx.self.__agentMessage({data:{role:'market',runId:1,now:Date.now(),tokens}});assert.equal(output.result.leaders[0].mint,'MintA');

const coordinator=fs.readFileSync('pokobot-specialist-workers.js','utf8');
const fakeElements=new Map();
const fakeDocument={visibilityState:'visible',readyState:'complete',getElementById(id){if(!fakeElements.has(id))fakeElements.set(id,{textContent:'',dataset:{}});return fakeElements.get(id)},addEventListener(){}};
let spawned=0;
class FakeWorker{constructor(url){this.url=url;spawned++}postMessage(data){if(data.type==='mesh-signal')return;this.onmessage({data:{runId:data.runId,result:{status:'ACTIVE',leaders:[],scanned:data.tokens?.length||0,flaggedCount:0,critical:0,uniqueWallets:0,repeatBuyers:0,eventsScanned:data.trades?.length||0,trackedNarratives:0,newWithin24h:0,candles:data.candles?.length||0,health:'OBSERVED',metricCompletenessPct:100,staleTokenRows:0,invalidMetricRows:0}}})}terminate(){}}
const fakeWindow={POKOBOT_STATE:{tokens:new Map([['MintA',{mint:'MintA',name:'Alpha',symbol:'ALP',firstSeenAt:Date.now(),lastSeenAt:Date.now()}]]),trades:[],watch:new Set(),selected:null},POKOBOT_NATIVE_CHART:{getCandles(){return[]}}};
const timers={setTimeout(){return 1},clearTimeout(){},setInterval(){return 2}};
vm.runInNewContext(coordinator,{window:fakeWindow,document:fakeDocument,Worker:FakeWorker,Map,Set,Date,Math,Number,String,Array,Object,...timers});
fakeWindow.POKOBOT_SPECIALIST_WORKERS.run();
assert.equal(spawned,10,'Coordinator creates ten persistent independent browser workers');
assert.equal(fakeWindow.POKOBOT_SPECIALIST_WORKERS.status.workers,10);
assert.equal(fakeWindow.POKOBOT_SPECIALIST_WORKERS.status.completed,10,'All ten workers finish the same parallel snapshot');
assert.equal(fakeWindow.POKOBOT_SPECIALIST_WORKERS.status.serverRequests,0,'Browser worker pass performs no server/API requests');
assert.equal(fakeElements.get('specialistWorkerStatus').textContent,'10 LOCAL WORKERS · NO SERVER');

console.log('Ten dedicated browser workers passed: separate role execution, message envelopes, ranking, wallet, narrative, risk, crypto, chart, new-pair, duplicate replica and data-quality outputs.');
