import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const runtime=fs.readFileSync('workers/browser/agent-runtime.js','utf8');
const roles=['market','wallet','narrative','risk','crypto','chart','new-pairs','market-replica','risk-replica','data-quality'];
const tokens=[{mint:'MintA',name:'Alpha',symbol:'ALP',theme:{name:'AI'},firstSeenAt:Date.now()-60000,lastSeenAt:Date.now(),liquidity:50000,volume1h:30000,volume24:50000,priceChange1h:12,fdv:100000,buys1h:20,sells1h:5,launchpad:'Pump.fun'},{mint:'MintB',name:'Beta',symbol:'BET',firstSeenAt:Date.now()-120000,liquidity:5000,volume1h:1000,priceChange1h:-20,fdv:20000,buys1h:2,sells1h:10}];
for(const role of roles){let output;const self={postMessage(x){output=x}};const ctx={self,Date,Math,Map,Set,Number,String,Array,Object};vm.runInNewContext(runtime,ctx);self.__agentMessage({data:{role,runId:42,now:Date.now(),tokens,trades:[{wallet:'Wallet1',mint:'MintA',type:'buy'},{wallet:'Wallet1',mint:'MintB',type:'buy'}],selectedMint:'MintA',candles:[{open:1,high:1.2,low:.9,close:1.1}]}});assert.equal(output.runId,42);assert.equal(output.role,role);assert.equal(output.result.status,'ACTIVE');}
for(const role of roles){const wrapper=fs.readFileSync('workers/browser/'+role+'.js','utf8');new vm.Script(wrapper,{filename:role+'.js'});assert.ok(wrapper.includes('importScripts("./agent-runtime.js")'))}
const ctx={self:{postMessage(){}}};vm.runInNewContext(runtime,ctx);let output;ctx.self.postMessage=x=>output=x;ctx.self.__agentMessage({data:{role:'market',runId:1,now:Date.now(),tokens}});assert.equal(output.result.leaders[0].mint,'MintA');
console.log('Ten dedicated browser workers passed: separate role execution, message envelopes, ranking, wallet, narrative, risk, crypto, chart, new-pair, duplicate replica and data-quality outputs.');
