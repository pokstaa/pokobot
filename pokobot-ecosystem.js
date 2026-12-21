/* POKOBOT cross-launchpad discovery: Raydium LaunchLab + Meteora DBC.
 * Uses confirmed Solana program logs and public RPC only. Best-effort shared infrastructure.
 * Candidate mints are inferred from confirmed transaction token-balance deltas and validated
 * with getTokenSupply; this does not claim a parsed launch event or guaranteed complete feed.
 */
(()=>{'use strict';
const PROGRAMS=[
 {key:'raydium_launchlab',label:'Raydium LaunchLab',id:'LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj',launch:['initialize_v2','initialize_with_token_2022'],migrate:['migrate_to_amm','migrate_to_cpswap'],mintIndex:6},
 {key:'meteora_dbc',label:'Meteora DBC',id:'dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN',launch:['initialize_virtual_pool_with_spl_token','initialize_virtual_pool_with_token2022'],migrate:['migrate_meteora_damm','migration_damm_v2']},
 {key:'boop',label:'Boop.fun',id:'boop8hVGQGqehUK2iVEMEnMrL5RbjywRzHKBmBE7ry4',launch:['create_token','create_token_fallback'],migrate:['graduate'],mintIndex:2},
 {key:'moonit',label:'Moonit',id:'MoonCVVNZFSYkqNXP6bxHLPL6QQJiMagDL3qcqUQTrG',launch:['token_mint'],migrate:['migrateFunds'],mintIndex:3},
 {key:'orca_wavebreak',label:'Orca Wavebreak',id:'waveQX2yP3H1pVU8djGvEHmYg8uamQ84AuyGtpsrXTF',launch:['create_launch','create_presale','create_lockedlaunch'],migrate:['bonding_curve_graduate','graduate_whirlpool'],mintIndex:2},
 {key:'heaven',label:'Heaven',id:'HEAVENoP2qxoeuF8Dj2oT1GHEnu49U5mJYkdeC8BAX2o',launch:['create_standard_liquidity_pool','create_pro_liquidity_pool'],migrate:[]},
 {key:'virtuals',label:'Virtuals',id:'5U3EU2ubXtK84QcRjWVmYt9RaDyA8gKxdUrPFXmZyaki',launch:['launch','initialize'],migrate:[],mintIndex:2}
];
const RPCS=[
 {ws:'wss://solana-rpc.publicnode.com',http:'https://solana-rpc.publicnode.com',name:'PublicNode'},
 {ws:'wss://api.mainnet.solana.com',http:'https://api.mainnet.solana.com',name:'Solana public RPC'}
];
const LETSBONK_CONFIG='FfYek5vEz23cMkWsdJwG2oa6EphsvXSHrGpdALN4g6W1';
const DBC_PARTNERS=[
 {key:'bags',label:'Bags',account:'BAGSB9TpGrZxQbEsrEznv5jXXdwyP6AXerN8aVRiAmcv'},
 {key:'believe',label:'Believe',account:'5qWya6UjwWnGVhdSBL3hyZ7B45jbk6Byt1hwd7ohEGXE'},
 {key:'juppad',label:'Juppad',account:'D4j7bnACxPfMGo31K7hX31bjzJFRFqfzSu3Zny495gRb'}
];
const QUOTES=new Set(['So11111111111111111111111111111111111111112','EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v','Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB']);
let ws=null,provider=0,stopped=false,retry=null,req=10,subToProgram=new Map(),queue=[],busy=false,seen=new Set(),backfillStarted=false,counts={raydium_launchlab:0,meteora_dbc:0,boop:0,moonit:0,letsbonk:0,orca_wavebreak:0,heaven:0,virtuals:0,bags:0,believe:0,juppad:0,jupiter_studio:0},lastError='';
const status=(message,kind='wait')=>{const el=document.querySelector('#ecosystemStatus');if(el){el.textContent='Launchpad radar · '+message;el.dataset.state=kind}};
const rpc=()=>RPCS[provider].http;
const send=(method,params,id=++req)=>{if(ws?.readyState===1)ws.send(JSON.stringify({jsonrpc:'2.0',id,method,params}));return id};
function stop(){stopped=true;if(retry)clearTimeout(retry);retry=null;if(ws){const old=ws;ws=null;try{old.close()}catch{}}subToProgram.clear();queue=[];busy=false}
function connect(){if(stopped)return;try{const socket=new WebSocket(RPCS[provider].ws);ws=socket;subToProgram.clear();status('connecting · '+RPCS[provider].name);
socket.onopen=()=>{if(ws!==socket||stopped)return;PROGRAMS.forEach((p,i)=>send('logsSubscribe',[{mentions:[p.id]},{commitment:'confirmed'}],100+i));status('watching Pump.fun, LaunchLab, Meteora partners, Boop, Moonshot, Wavebreak, Heaven + Virtuals','good');backfillRecent()};
socket.onmessage=e=>{if(ws!==socket||stopped)return;let m;try{m=JSON.parse(e.data)}catch{return}
if(Number.isInteger(m.id)&&m.result!=null){const p=PROGRAMS[m.id-100];if(p&&Number.isInteger(m.result))subToProgram.set(m.result,p);return}
if(m.error){lastError=String(m.error.message||'RPC subscription error');status('RPC rejected a launchpad subscription','bad');failover(socket);return}
if(m.method!=='logsNotification')return;const p=subToProgram.get(m.params?.subscription);const v=m.params?.result?.value;if(!p||!v?.signature||v.err)return;const eventType=classifyProgramEvent(p,v.logs||[]);if(!eventType)return;
if(seen.has(v.signature))return;seen.add(v.signature);if(seen.size>1800)seen.delete(seen.values().next().value);
if(queue.length>=100)queue.shift();queue.push({signature:v.signature,program:p,eventType,logs:v.logs||[]});drain();
};
socket.onerror=()=>{if(ws===socket&&!stopped)failover(socket)};socket.onclose=()=>{if(ws===socket&&!stopped)failover(socket)};
}catch(e){lastError=String(e.message||e);scheduleRetry()}}
function classifyProgramEvent(program,logs){
 const normalized=(logs||[]).join(' ').toLowerCase().replace(/[^a-z0-9]/g,'');
 if((program.launch||[]).some(name=>normalized.includes('instruction'+name.toLowerCase().replace(/[^a-z0-9]/g,''))))return 'launch';
 if((program.migrate||[]).some(name=>normalized.includes('instruction'+name.toLowerCase().replace(/[^a-z0-9]/g,''))))return 'migration';
 return null;
}
async function backfillRecent(){if(backfillStarted||stopped)return;backfillStarted=true;for(const program of PROGRAMS){if(stopped)return;try{const body={jsonrpc:'2.0',id:++req,method:'getSignaturesForAddress',params:[program.id,{limit:3,commitment:'confirmed'}]};const response=await fetch(rpc(),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(7000)});if(!response.ok)throw Error('RPC '+response.status);const payload=await response.json();if(payload.error)throw Error(payload.error.message||'signature backfill failed');if(Array.isArray(payload.result)){for(const item of payload.result){if(!item?.signature||item.err||seen.has(item.signature))continue;try{const tx=await getTx(item.signature);if(!tx||tx.meta?.err){seen.add(item.signature);continue}const logs=tx.meta?.logMessages||[];const eventType=classifyProgramEvent(program,logs);seen.add(item.signature);if(eventType&&queue.length<100)queue.push({signature:item.signature,program,eventType,logs});if(seen.size>1800)seen.delete(seen.values().next().value)}catch(error){lastError=String(error.message||error).slice(0,80)}await new Promise(resolve=>setTimeout(resolve,180))}}}catch(error){lastError=String(error.message||error).slice(0,80)}await new Promise(resolve=>setTimeout(resolve,120))}if(queue.length)drain();status('live subscriptions + recent launch reconciliation · '+Object.values(counts).reduce((sum,n)=>sum+n,0)+' observed','good')}
function classifyPartner(program,mint,keys){if(program.key!=='meteora_dbc')return program;const partner=DBC_PARTNERS.find(x=>keys.includes(x.account));if(partner)return{key:partner.key,label:partner.label};if(String(mint||'').endsWith('jups'))return{key:'jupiter_studio',label:'Jupiter Studio'};return program}
function failover(socket){if(ws!==socket||stopped)return;try{socket.close()}catch{}ws=null;subToProgram.clear();scheduleRetry()}
function scheduleRetry(){if(retry||stopped)return;status('temporarily unavailable · retrying','bad');retry=setTimeout(()=>{retry=null;provider=(provider+1)%RPCS.length;connect()},4500)}
const amount=row=>{const x=row?.uiTokenAmount;if(!x)return 0;const raw=x.amount,dec=Number(x.decimals)||0;try{return raw!=null?Number(BigInt(raw))/10**dec:Number(x.uiAmountString||x.uiAmount)||0}catch{return 0}};
function instructionMint(tx,program){if(!Number.isInteger(program.mintIndex))return null;const message=tx?.transaction?.message||{},inner=(tx?.meta?.innerInstructions||[]).flatMap(x=>x.instructions||[]),instructions=[...(message.instructions||[]),...inner];for(const ix of instructions){if(ix.programId!==program.id)continue;const account=ix.accounts?.[program.mintIndex],mint=typeof account==='string'?account:account?.pubkey;if(mint&&!QUOTES.has(mint))return mint}return null}
function candidateMint(tx,program,eventType){const direct=instructionMint(tx,program);if(direct)return direct;const pre=tx?.meta?.preTokenBalances||[],post=tx?.meta?.postTokenBalances||[],accounts=new Map();
const add=(rows,side)=>{for(const row of rows){if(!row.mint||QUOTES.has(row.mint))continue;const account=row.accountIndex??row.owner??'unknown',key=row.mint+':'+account,x=accounts.get(key)||{mint:row.mint,pre:0,post:0};x[side]=amount(row);accounts.set(key,x)}};
add(pre,'pre');add(post,'post');
const candidates=new Map();for(const x of accounts.values()){const delta=Math.abs(x.post-x.pre);if(delta>0)candidates.set(x.mint,Math.max(candidates.get(x.mint)||0,delta))}
const known=typeof state!=='undefined'?[...state.tokens.values()].filter(t=>t.launchpadKey===program.key||(program.key==='raydium_launchlab'&&t.launchpadKey==='letsbonk')).map(t=>t.mint):[];
const ordered=[...candidates.entries()].sort((a,b)=>b[1]-a[1]);const knownCandidate=ordered.find(([mint])=>known.includes(mint));
return (eventType==='migration'&&knownCandidate?knownCandidate:ordered[0])?.[0]||null}
async function getTx(signature){const body={jsonrpc:'2.0',id:1,method:'getTransaction',params:[signature,{encoding:'jsonParsed',commitment:'confirmed',maxSupportedTransactionVersion:0}]};const r=await fetch(rpc(),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(9000)});if(!r.ok)throw Error('RPC '+r.status);const j=await r.json();if(j.error)throw Error(j.error.message||'getTransaction failed');return j.result}
async function validateMint(mint){const body={jsonrpc:'2.0',id:1,method:'getTokenSupply',params:[mint,{commitment:'confirmed'}]};const r=await fetch(rpc(),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(7000)});if(!r.ok)return false;const j=await r.json();return !j.error&&j.result?.value?.amount!=null}
async function drain(){if(busy||stopped||!queue.length)return;busy=true;const item=queue.shift();try{let tx=await getTx(item.signature);if(!tx){await new Promise(r=>setTimeout(r,300));tx=await getTx(item.signature)}const mint=candidateMint(tx,item.program,item.eventType);if(mint){const keys=(tx?.transaction?.message?.accountKeys||[]).map(k=>typeof k==='string'?k:k.pubkey);let p=classifyPartner(item.program,mint,keys);if(p.key==='raydium_launchlab'&&keys.includes(LETSBONK_CONFIG))p={key:'letsbonk',label:'LetsBonk'};const existing=typeof state!=='undefined'&&state.tokens?.has(mint);if(existing){const old=state.tokens.get(mint);if(!old.launchpadKey||old.launchpadKey==='other'||(old.launchpadKey==='meteora_dbc'&&p.key!=='meteora_dbc')){old.launchpad=p.label;old.launchpadKey=p.key}if(item.eventType==='migration'){old.isMigrated=true;old.migrated=true;old.migrationObservedAt=Date.now()}old.sources?.add(p.label);counts[p.key]=(counts[p.key]||0)+1;if(typeof render==='function')render()}else if(await validateMint(mint)){const now=Date.now();const raw={mint,name:'Indexing token…',symbol:'—',launchpad:p.label,launchpadKey:p.key,launchpadSignal:'Matched '+item.eventType+' instruction for '+p.label+'; mint inferred from transaction token-account deltas',source:p.label,sources:[p.label,'Solana confirmed program logs'],signature:item.signature,firstSeenAt:now,...(item.eventType==='migration'?{isMigrated:true,migrated:true,migrationObservedAt:now}:{launchObservedAt:now})};const t=typeof mergeToken==='function'?mergeToken(raw):null;if(t){t.launchpad=p.label;t.launchpadKey=p.key;t.launchpadSignal=raw.launchpadSignal;counts[p.key]=(counts[p.key]||0)+1;if(typeof loadMetadata==='function')loadMetadata(t);if(typeof enrichDex==='function')enrichDex(t,{force:true});if(typeof render==='function')render()}}status('observing '+counts.raydium_launchlab+' LaunchLab · '+counts.letsbonk+' LetsBonk · '+counts.meteora_dbc+' Meteora · '+counts.boop+' Boop · '+counts.moonit+' Moonit · '+counts.orca_wavebreak+' Wavebreak · '+counts.heaven+' Heaven · '+counts.virtuals+' Virtuals · '+counts.bags+' Bags · '+counts.believe+' Believe · '+counts.juppad+' Juppad · '+counts.jupiter_studio+' Jupiter Studio','good')}}catch(e){lastError=String(e.message||e).slice(0,80);status('public RPC limited · '+lastError,'bad')}finally{busy=false;if(queue.length)setTimeout(drain,700)}}
connect();window.addEventListener('beforeunload',stop);
window.POKOBOT_ECOSYSTEM_STREAM={stop,classifyProgramEvent,candidateMint,classifyPartner,backfillRecent,programs:PROGRAMS.map(p=>({...p})),get status(){return{connected:ws?.readyState===1,provider:RPCS[provider].name,subscriptions:subToProgram.size,queued:queue.length,counts:{...counts},lastError}}};
})();