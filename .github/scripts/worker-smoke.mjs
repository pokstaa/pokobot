import worker from '../../workers/x-intel/src/index.js';
import assert from 'node:assert/strict';

const origin='https://sol-scout-elite.vercel.app';
const mint='So11111111111111111111111111111111111111112';
const request=(path,headers={})=>new Request('https://worker.test'+path,{headers:{Origin:origin,...headers}});
let response=await worker.fetch(request('/health'),{ALLOWED_ORIGINS:origin});
let body=await response.json();
assert.equal(response.status,200);
assert.equal(body.pumpCalloutsConfigured,false,'Health must disclose an unconfigured Pump.fun key');

response=await worker.fetch(request('/api/pump-callouts?mint='+mint),{ALLOWED_ORIGINS:origin});
assert.equal(response.status,503,'Callout route must fail closed without a server secret');
body=await response.json();
assert.equal(body.configured,false);

response=await worker.fetch(request('/api/pump-callouts?mint=not-a-mint'),{ALLOWED_ORIGINS:origin,PUMP_API_KEY:'pf_live_test'});
assert.equal(response.status,400,'Invalid mints must be rejected before upstream requests');

const originalFetch=globalThis.fetch;
let upstreamUrl='',upstreamAuth='';
globalThis.fetch=async(url,options={})=>{upstreamUrl=String(url);upstreamAuth=options.headers?.Authorization||'';return new Response(JSON.stringify({callouts:[]}),{status:200,headers:{'content-type':'application/json'}})};
try{
 response=await worker.fetch(request('/api/pump-callouts?mint='+mint),{ALLOWED_ORIGINS:origin,PUMP_API_KEY:'pf_live_test'});
 body=await response.json();
 assert.equal(response.status,200);
 assert.equal(body.ok,true);
 assert.equal(body.source,'Pump.fun Developer API');
 assert.equal(upstreamUrl,'https://api.pump.fun/v1/callout/coin/'+mint);
 assert.equal(upstreamAuth,'Bearer pf_live_test','API key must be sent server-side as a bearer token');
 assert.equal(response.headers.get('access-control-allow-origin'),origin);
}finally{globalThis.fetch=originalFetch}

response=await worker.fetch(new Request('https://worker.test/api/pump-callouts?mint='+mint,{headers:{Origin:'https://attacker.example'}}),{ALLOWED_ORIGINS:origin,PUMP_API_KEY:'pf_live_test'});
assert.equal(response.status,403,'Unknown origins must be blocked');
console.log('Worker smoke test passed: Pump.fun key stays server-side, mint validation, upstream proxy and origin allowlist work.');
