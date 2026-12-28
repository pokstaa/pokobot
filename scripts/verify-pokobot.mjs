import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const js = readFileSync(new URL('../pokobot-reference.js', import.meta.url), 'utf8');
const worker = readFileSync(new URL('../workers/x-intel/src/index.js', import.meta.url), 'utf8');

const requiredScreens = ['coins', 'trending', 'standings', 'perps'];
assert.match(html, /<title>POKOBOT — Solana launchpad<\/title>/, 'Document title must use POKOBOT branding');
assert.match(html, /<div class="brand" aria-label="POKOBOT"><span class="brand-mark">P<\/span><span>POKOBOT<\/span><\/div>/, 'Visible header must use POKOBOT branding, not Pump.fun branding');
assert.doesNotMatch(html, /<div class="brand"[^>]*>[\s\S]*?pump\.fun[\s\S]*?<\/div>/i, 'Pump.fun must not appear as the POKOBOT brand');
assert.match(worker, /handleTokenPairsRequest/, 'Worker token-pairs proxy route missing');
assert.match(worker, /handleMarketFeed/, 'Worker edge-cached market feed route missing');
assert.match(worker, /handleOhlcv/, 'Worker edge-cached OHLCV route missing');
assert.match(js, /edgeUrl=INTEL_API_BASE\+'\/api\/ohlcv\?pool='/, 'Charts must try the Worker OHLCV cache before direct GeckoTerminal');
assert.match(js, /catch\(edgeError\)\{if\(\/HTTP 429\/\.test\(String\(edgeError\?\.message\|\|edgeError\)\)\)throw edgeError;/, 'Charts must not double-fetch GeckoTerminal after an upstream 429 from the Worker cache');
assert.match(js, /const proxy=INTEL_API_BASE\+'\/api\/token-image\?'/, 'Token images must use the Worker proxy in local and published clients');
assert.match(js, /const pct=n=>n===null\|\|n===undefined\|\|n===''\|\|!Number\.isFinite\(Number\(n\)\)/, 'Missing percentage data must remain unknown instead of rendering as +0.0%');
assert.match(js, /INTEL_API_BASE\+'\/token-pairs\/v1\/solana\/'/, 'Trading pairs must use the Worker proxy in local and published clients');
assert.match(html, /id="walletFundingEvidence"/, 'Wallet funding evidence panel must exist independently of trade-tape rendering');
assert.equal((js.match(/id="walletFundingEvidence"/g) || []).length, 0, 'Wallet funding evidence panel must not be duplicated by dynamic tab rendering');
assert.ok(worker.includes('token-pairs') && worker.includes('handleTokenPairsRequest'), 'Worker must route the frontend token-pairs path');
for (const screen of requiredScreens) {
  assert.match(html, new RegExp('data-screen="' + screen + '"'), 'Missing navigation entry: ' + screen);
  assert.match(html, new RegExp('id="' + screen + 'Screen"'), 'Missing screen container: ' + screen);
}
for (const tab of ['Holders', 'About', 'Intel', 'Pairs']) {
  assert.match(html, new RegExp('data-detail-tab="' + tab + '"'), 'Missing token detail tab: ' + tab);
  assert.match(html, new RegExp('data-detail-panel="' + tab + '"'), 'Missing token detail panel: ' + tab);
}
for (const range of ['1s', '1m', '5m', '15m', '30m', '1h', '1d']) {
  assert.match(html, new RegExp('data-range="' + range + '"'), 'Missing chart range control: ' + range);
}
for (const fn of ['loadPools', 'loadMarket', 'loadChart', 'loadPerps', 'loadCallouts', 'loadTokenAbout', 'loadTokenPairs', 'loadHolderProfile']) {
  assert.ok(js.includes('function ' + fn + '(') || js.includes('async function ' + fn + '('), 'Missing data loader: ' + fn);
}
assert.match(js, /range==='30m'\s*\?\s*\{tf:'minute',agg:30\}/, '30m chart must request 30-minute candles');
assert.match(js, /candles\.length<2&&\['1m','5m','1h'\]\.includes\(range\)/, 'Thin chart history must try only timeframe-matched PumpData backups');
assert.match(js, /if\(backupDrawn\)return/, 'A richer matching PumpData history must replace a one-candle chart');
assert.match(js, /data-image-status="proxied"/, 'Token images must load through the same-origin Worker proxy');
assert.doesNotMatch(js, /src=c\.image\|\|proxy/, 'Token images must not use a third-party CDN URL as the image source');
assert.match(js, /holdersComplete===true/, 'Most holders ranking must require a completed holder scan');
assert.ok(js.includes("c.top10Pct=Number.isFinite(Number(cached.top10_percent))"), 'Cached complete holder scans must replace sampled top-10 concentration with the full on-chain result');
assert.ok(js.includes("c.top10Pct=Number.isFinite(Number(profile.top10_percent))"), 'Fresh complete holder scans must replace sampled top-10 concentration with the full on-chain result');
assert.ok(js.includes("maybeRefreshBrief();renderHolderProfile(cached)"), 'Cached complete holder scans must refresh visible AI evidence');
assert.ok(js.includes("maybeRefreshBrief();") && js.includes("localStorage.setItem('pokobot.holders.full.v1:"), 'Fresh complete holder scans must refresh visible AI evidence');

assert.match(js, /Number\(c\.holders\)>0&&c\.holdersComplete/, 'Unscanned tokens must not be presented as a holder count');
assert.match(js, /cached\?\.complete===true[\s\S]{0,500}c\.holdersComplete=true/, 'Cached complete holder scans must rank in Most holders');
assert.match(js, /data-detail-tab/, 'Token detail tab interaction handler missing');
assert.match(html, />Jarvis</, 'Jarvis bot label missing');
assert.match(html, /data-bot-scan/, 'Jarvis deep scan control missing');
assert.match(js, /async function runJarvisDeepScan/, 'Jarvis deep scan capability missing');
assert.match(js, /api\/swap\/order/, 'Jupiter v2 order route missing');
assert.match(js, /api\/swap\/execute/, 'Jupiter v2 execute route missing');
assert.match(html, /data-feed-tab="Migrated"/, 'Migrated-pair feed tab missing');
assert.match(js, /Migrated:'No verified migrations are available in the current provider window\./, 'Migrated feed must disclose an honest empty state');
assert.match(js, /if\(mode==='Trending'\)rows\.sort\(\(a,b\)=>\{const rank=c=>c\.netSol!=null/, 'Trending must prefer verified PumpData net SOL over volume fallback');
assert.match(js, /data-screen/, 'Screen navigation interaction handler missing');
assert.match(js, /function closePumpLaunches\(\)/, 'PumpPortal socket must have an explicit shutdown path');
assert.match(js, /if\(mayhemFlag\(msg\)\)\{removeMayhemMint\(msg\.mint\);return\}/, 'PumpPortal Mayhem launches must never enter live coin caches');
assert.match(js, /function feedRows\(mode=activeFeed\)\{let rows;if\(mode==='Watch'\)rows=withoutMayhem\(coins\)/, 'Every rendered feed must exclude explicitly flagged Mayhem tokens');
assert.match(js, /function readCache\(\)[\s\S]{0,180}coins=withoutMayhem\(c\.coins\)/, 'Previously cached Mayhem tokens must be removed before rendering');
assert.match(js, /isMayhemMode:mayhemFlag\(row\),raw:row/, 'PumpData Mayhem metadata must survive normalization');
assert.match(js, /document\.visibilityState==='hidden'\)return;[\s\S]{0,120}if\(pumpSocket/, 'PumpPortal must not connect while the page is hidden');
assert.match(js, /document\.visibilityState!=='hidden'&&!pumpRetry/, 'PumpPortal reconnects must be suppressed while hidden');
assert.match(js, /closePumpLaunches\(\);closeShrineMarketStream\(\);closeShrineStream\(\);return/, 'All live streams must close when the page is hidden');
assert.match(js, /async function refreshSol\(\)\{if\(document\.visibilityState==='hidden'\)return/, 'SOL price refresh must pause while hidden');
assert.match(js, /async function pollPumpTape\(\)\{if\(document\.visibilityState==='hidden'\)return/, 'Local Pump tape polling must pause while hidden');
assert.match(js, /async function loadStandingsBoard\(\)\{if\(document\.visibilityState==='hidden'\|\|standingsBusy\)return/, 'Standings requests must pause while hidden');
assert.match(js, /async function loadPerps\(force=false\)\{\s*if\(document.visibilityState==='hidden'\)return/, 'Perpetuals refresh must pause while hidden');
assert.match(js, /const collections=\[coins,newPoolCache,trendingPoolCache,poolCache\];[\s\S]{0,160}const existing=collections\.flat\(\)\.find\(c=>c\?\.mint===msg\.mint\)/, 'PumpPortal launch dedupe must search every feed cache');
assert.match(js, /if\(!coins\.some\(c=>c\?\.mint===msg\.mint\)\)coins=\[updated,\.\.\.coins\]/, 'PumpPortal launch already in another cache must still be represented in the main coin list');
assert.match(js, /if\(!migrated&&!newPoolCache\.some\(c=>c\?\.mint===msg\.mint\)\)newPoolCache=\[updated,\.\.\.newPoolCache\]/, 'Migrated pools must not be reintroduced into New Pairs');
assert.match(js, /source:migrated\?existing\.source:'PumpPortal',dex:migrated\?existing\.dex:'pump'/, 'PumpPortal duplicate event must preserve migrated-pool identity');
assert.match(js, /deployer:typeof msg\.traderPublicKey==='string'&&\/\^\[1-9A-HJ-NP-Za-km-z\]\{32,44\}\$\//, 'Launch deployer address must be validated');
assert.match(js, /const fdv=n\(c\.fdv\),marketCap=n\(c\.marketCap\)/, 'AI evidence must keep FDV separate from market cap');
assert.match(js, /market:\{price:n\(c\.price\),fdv,marketCap,liquidity:liq/, 'AI brief must send distinct FDV and market-cap fields');
assert.match(js, /function briefStamp\(c\)[\s\S]{0,400}e\.market\.price,e\.market\.fdv,e\.market\.marketCap,e\.market\.liquidity,e\.market\.volume24,e\.market\.priceChange1h,c\.marketUpdatedAt/, 'AI brief cache key must change when market evidence refreshes');
assert.match(worker, /const numericKeys=\["price","fdv","marketCap","liquidity"/, 'Worker must validate separate FDV and market-cap fields');
assert.match(worker, /liquidityToCapBasis:market\.fdv>0\?"FDV":market\.marketCap>0\?"market cap":"UNKNOWN"/, 'Worker must disclose the basis used for liquidity-to-cap ratio');
assert.match(worker, /const liquidity=Number\(market\?\.liquidity\),fdv=Number\(market\?\.marketCap\)>0\?Number\(market\.marketCap\):Number\(market\?\.fdv\),capBasis=/, 'Historical cohort must prefer actual market cap over FDV proxy');
assert.match(worker, /capBasis,matchMethod:/, 'Historical cohort must disclose its cap matching basis');
assert.match(js, /if\(!\(liquidity>0&&marketCapValue>0\)\)return \{level:'wait'/, 'Risk verdict must not clear tokens without liquidity and valuation');
assert.match(js, /if\(!holdersKnown\)return \{level:'wait'/, 'Risk verdict must not clear tokens without holder concentration evidence');
assert.match(js, /if\(!Number\.isFinite\(marketAt\)\|\|marketAt<=0\|\|marketAge>180000\)return \{level:'wait',label:'Stale data'/, 'Risk verdict must require a fresh market timestamp');
assert.match(js, /const hasMetric=v=>v!==null&&v!==undefined&&v!==''&&Number\.isFinite\(Number\(v\)\)/, 'Null holder metrics must remain unknown, not be coerced to zero');
assert.equal(js.includes(String.raw`!/^\\d+$/`), false, 'Holder amount validators must not use a double-escaped digit regex');
assert.equal(js.includes(String.raw`!/^\d+$/`), true, 'Holder supply and balance validators must accept decimal digit strings');
assert.equal(/^\d+$/.test('1000000000000000'), true, 'Integer token supply strings must pass validation');
console.log('POKOBOT SOURCE QA: PASS');
console.log('Screens: ' + requiredScreens.join(', '));
console.log('Token detail tabs: Holders, About, Intel, Pairs');
console.log('Chart ranges: 1s, 1m, 5m, 15m, 30m, 1h, 1d');
console.log('Data loaders and navigation handlers: present');
console.log('Note: source QA does not replace live browser/API verification.');

assert.match(js, /function dataIntegrityReport\(c\)/, 'Token data integrity engine missing');
assert.match(js, /function renderDataIntegrity\(c\)/, 'Token data integrity panel missing');
assert.match(js, /marketUpdatedAt=Math\.max/, 'Market freshness must retain newest provider refresh timestamp');
assert.match(js, /holdersComplete===true/, 'Holder provenance must require a complete scan');
console.log('Data integrity engine and provenance checks: present');

assert.match(js, /pair=candidates\.find\(x=>x\?\.pairAddress===authoritative\)\|\|null/, 'Migrated pool refresh must match the authoritative migration pool');
assert.match(js, /const src=proxy;/, 'Token images must use the same-origin image proxy');
assert.doesNotMatch(js, /https:\/\/images\.pump\.fun\/coin-image\//, 'Token images must not bypass the image proxy');
console.log('Migration pool integrity and proxied image checks: present');

const integrityStart = js.indexOf('function dataIntegrityReport(c){');
assert.ok(integrityStart >= 0, 'Data integrity function missing');
let depth = 0, integrityEnd = -1, opened = false;
for (let i = js.indexOf('{', integrityStart); i < js.length; i++) {
  if (js[i] === '{') { depth++; opened = true; }
  else if (js[i] === '}') { depth--; if (opened && depth === 0) { integrityEnd = i + 1; break; } }
}
assert.ok(integrityEnd > integrityStart, 'Could not isolate data integrity function');
const reportIntegrity = new Function('return (' + js.slice(integrityStart, integrityEnd) + ')')();
const validMint = '11111111111111111111111111111111';
const validPool = 'So11111111111111111111111111111111111111112';
const base = {mint:validMint,pool:validPool,price:1,liquidity:10000,volume:5000,marketCap:100000,fdv:100000,marketUpdatedAt:Date.now(),holders:100,holdersComplete:true,txns:{buys:10,sells:4},txnsSource:'test provider',txnsWindow:'1h',created:Date.now()-60000};
assert.equal(reportIntegrity(base).failed, 0, 'Valid data should not produce hard integrity failures');
assert.equal(reportIntegrity({...base,holdersComplete:false}).warnings > 0, true, 'Sampled holders must be warned');
assert.equal(reportIntegrity({...base,migrated:true,migrationPool:'11111111111111111111111111111111'}).failed > 0, true, 'Mismatched migration pool must fail');
assert.equal(reportIntegrity({...base,price:-1}).failed > 0, true, 'Negative market price must fail');
assert.equal(reportIntegrity({...base,marketUpdatedAt:Date.now()+600000}).warnings > 0, true, 'Future refresh time must be warned');
assert.match(js, /const integrity=renderDataIntegrity\(selected\);host\.innerHTML=integrity\+/, 'Integrity panel must render when AI brief is unavailable');
console.log('Data integrity behaviour tests: PASS');

const { allowedTokenImageUrl, tokenImageCandidates, initialsSvg } = await import('../workers/x-intel/src/token-image.mjs');
assert.equal(allowedTokenImageUrl('https://cdn.dexscreener.com/cms/images/a.webp'), 'https://cdn.dexscreener.com/cms/images/a.webp');
assert.equal(allowedTokenImageUrl('http://cdn.dexscreener.com/a.png'), '');
assert.equal(allowedTokenImageUrl('https://cdn.dexscreener.com.evil.example/a.png'), '');
assert.equal(allowedTokenImageUrl('https://user:pass@cdn.dexscreener.com/a.png'), '');
assert.equal(allowedTokenImageUrl('https://evil.example/a.png'), '');
assert.equal(tokenImageCandidates('11111111111111111111111111111111', 'https://evil.example/a.png').length, 1);
assert.match(initialsSvg('<script>'), /<text[^>]*>SCR<\/text>/);
assert.match((await readFileSync(new URL('../workers/x-intel/src/index.js', import.meta.url), 'utf8')), /const raw=await request\.text\(\);if\(raw\.length>12000\)/, 'Profile API must enforce actual body size');
console.log('Worker image allowlist and profile API body-limit tests: PASS');

assert.equal(allowedTokenImageUrl('https://images.pump.fun/coin-image/TokenMintpump'), 'https://images.pump.fun/coin-image/TokenMintpump');
assert.ok(tokenImageCandidates('11111111111111111111111111111111pump').some(url => url.startsWith('https://images.pump.fun/coin-image/')));
assert.ok(!tokenImageCandidates('11111111111111111111111111111111').some(url => url.includes('images.pump.fun')), 'Non-Pump mints must not incur a Pump.fun image request');
console.log('Pump.fun launch image proxy tests: PASS');

const pumpDataNormalizerStart = js.indexOf('function pumpDataRows(payload){');
const pumpDataNormalizerEnd = js.indexOf('function normalizePumpDataMigration(row){', pumpDataNormalizerStart);
assert.ok(pumpDataNormalizerStart >= 0 && pumpDataNormalizerEnd > pumpDataNormalizerStart, 'PumpData normalizers missing');
const mayhemHelpersStart = js.indexOf('function mayhemFlag(record){');
const mayhemHelpersEnd = js.indexOf('function purgeMayhemTokens(){', mayhemHelpersStart);
assert.ok(mayhemHelpersStart >= 0 && mayhemHelpersEnd > mayhemHelpersStart, 'Mayhem classification helpers missing');
const { mayhemFlag, withoutMayhem } = new Function(
  'excludedMayhemMints','saveMayhemMints',
  js.slice(mayhemHelpersStart, mayhemHelpersEnd) + 'return {mayhemFlag,withoutMayhem};'
)(new Set(),()=>{});
const marketNormalizerStart = js.indexOf('function normalizePool(p,tokenMap={}){');
const marketNormalizerEnd = js.indexOf('function readCache(){', marketNormalizerStart);
assert.ok(marketNormalizerStart >= 0 && marketNormalizerEnd > marketNormalizerStart, 'Market feed normalizers missing');
const { normalizePool, normalizeDex } = new Function(
  'mayhemFlag','parseCreatedAt',
  js.slice(marketNormalizerStart, marketNormalizerEnd) + 'return {normalizePool,normalizeDex};'
)(mayhemFlag,()=>null);
const { pumpDataRows, normalizePumpData } = new Function(
  'mayhemFlag',
  js.slice(pumpDataNormalizerStart, pumpDataNormalizerEnd) + 'return {pumpDataRows,normalizePumpData};'
)(mayhemFlag);
assert.equal(mayhemFlag({is_mayhem_mode:true}), true, 'PumpPortal is_mayhem_mode=true must be recognized');
assert.equal(mayhemFlag({isMayhemMode:'1'}), true, 'Normalized Mayhem flags must be recognized');
assert.equal(mayhemFlag({mayhem:false}), false, 'False Mayhem flags must preserve ordinary tokens');
assert.equal(mayhemFlag({}), false, 'Unknown Mayhem status must not exclude ordinary tokens');
const marketMint='11111111111111111111111111111111';
const flaggedPool=normalizePool({id:'solana_22222222222222222222222222222222',attributes:{address:'22222222222222222222222222222222'},relationships:{base_token:{data:{id:'solana_'+marketMint}}}},{['solana_'+marketMint]:{attributes:{is_mayhem_mode:true}}});
assert.equal(flaggedPool.isMayhemMode,true,'GeckoTerminal Mayhem metadata must survive pool normalization');
assert.equal(normalizeDex({baseToken:{address:marketMint},mayhem:true}).isMayhemMode,true,'DexScreener Mayhem metadata must survive pair normalization');
assert.deepEqual(
  withoutMayhem([
    {mint:'11111111111111111111111111111111',isMayhemMode:true},
    {mint:'22222222222222222222222222222222',isMayhemMode:false},
    {mint:'33333333333333333333333333333333'}
  ]).map(coin=>coin.mint),
  ['22222222222222222222222222222222','33333333333333333333333333333333'],
  'Only positively identified Mayhem launches may be excluded'
);
const blockedMint = '44444444444444444444444444444444';
withoutMayhem([{mint:blockedMint,is_mayhem_mode:true}]);
assert.deepEqual(withoutMayhem([{mint:blockedMint,is_mayhem_mode:false}]), [], 'A flagged Mayhem mint must stay excluded when later feeds omit its flag');
const launchMint = 'So11111111111111111111111111111111111111112';
const sortFunctionStart = js.indexOf('function sortByMode(rows,mode){');
const sortFunctionEnd = js.indexOf('function feedRows(', sortFunctionStart);
assert.ok(sortFunctionStart >= 0 && sortFunctionEnd > sortFunctionStart, 'Trending ranking function missing');
const sortByMode = new Function(
  'newestFirst',
  js.slice(sortFunctionStart, sortFunctionEnd) + 'return sortByMode;'
)(() => 0);
const netSolRanked = sortByMode([
  { mint: '11111111111111111111111111111111', netSol: 2, volume: 100000 },
  { mint: '22222222222222222222222222222222', netSol: 12, volume: 10 }
], 'Trending');
assert.equal(netSolRanked[0].netSol, 12, 'Trending must rank by verified net SOL when present');
const [launchRow] = pumpDataRows({
  columns: ['mint','token_name','symbol','created_at','net_sol','trades','image_url'],
  launches: [[launchMint,'Verified Launch','VFY',1700000000,12.5,31,'https://cdn.example/token.png']],
  prices: [[83,42000,0.0000042,'pump',64]]
});
const normalizedLaunch = normalizePumpData(launchRow);
assert.equal(normalizedLaunch.mint, launchMint);
assert.equal(normalizedLaunch.name, 'Verified Launch');
assert.equal(normalizedLaunch.symbol, 'VFY');
assert.equal(normalizedLaunch.price, 0, 'Unknown USD token price must remain unavailable');
assert.equal(normalizedLaunch.priceNative, 0.0000042);
assert.equal(normalizedLaunch.marketCap, 42000);
assert.equal(normalizedLaunch.marketCapSol, 83);
assert.equal(normalizedLaunch.curveProgress, 64);
assert.equal(normalizedLaunch.netSol, 12.5);
assert.equal(normalizedLaunch.tradesInWindow, 31);
assert.equal(normalizedLaunch.image, 'https://cdn.example/token.png');
assert.equal(normalizePumpData({...launchRow,is_mayhem_mode:true}).isMayhemMode, true, 'PumpData Mayhem status must be retained');
assert.equal(normalizePumpData({...launchRow,is_mayhem_mode:false}).isMayhemMode, false, 'Ordinary PumpData launches must remain eligible');
console.log('PumpData positional launch and verified market-cap mapping tests: PASS');
console.log('Mayhem flag recognition and feed-exclusion tests: PASS');

const { fetchProgramAccountsV2Page } = await import('../workers/x-intel/src/holder-pagination.mjs');
let rpcCalls = 0;
const pageResult = await fetchProgramAccountsV2Page('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', '11111111111111111111111111111111', 'https://rpc.example', null, {
  pageSize: 25,
  fetchImpl: async (_url, init) => {
    rpcCalls++;
    const body = JSON.parse(init.body);
    assert.equal(body.method, 'getProgramAccountsV2');
    assert.equal(body.params[1].limit, 25);
    return new Response(JSON.stringify({jsonrpc:'2.0',id:1,result:{accounts:[{pubkey:'wallet-account'}],paginationKey:'cursor-next'}}), {status:200,headers:{'Content-Type':'application/json'}});
  }
});
assert.equal(rpcCalls, 1);
assert.equal(pageResult.accounts.length, 1);
assert.equal(pageResult.paginationKey, 'cursor-next');
let retries = 0;
const recovered = await fetchProgramAccountsV2Page('TokenProgram', '11111111111111111111111111111111', 'https://rpc.example', null, {
  fetchImpl: async () => {
    retries++;
    return retries === 1
      ? new Response('rate limited', {status:429,headers:{'Retry-After':'1'}})
      : new Response(JSON.stringify({result:{accounts:[],paginationKey:null}}), {status:200});
  },
  sleep: async () => {}
});
assert.equal(retries, 2, 'Holder RPC must retry a retryable rate limit once');
assert.equal(recovered.accounts.length, 0);
await assert.rejects(
  () => fetchProgramAccountsV2Page('TokenProgram', '11111111111111111111111111111111', 'https://rpc.example', null, {
    fetchImpl: async () => new Response('out of credits', {status:429}),
    sleep: async () => {}
  }),
  /out of credits/,
  'Holder RPC must fail fast on exhausted provider credits'
);
console.log('Holder pagination RPC tests: PASS');

let imageFetches = 0;
const imageResponse = await (await import('../workers/x-intel/src/token-image.mjs')).fetchAllowlistedImage(
  'https://dd.dexscreener.com/ds-data/tokens/solana/test.png',
  async url => {
    imageFetches++;
    if (imageFetches === 1) return new Response(null,{status:302,headers:{Location:'https://cdn.dexscreener.com/image.webp'}});
    assert.equal(url,'https://cdn.dexscreener.com/image.webp');
    return new Response('image-bytes',{status:200,headers:{'Content-Type':'image/webp'}});
  }
);
assert.equal(imageFetches,2);
assert.equal(imageResponse.type,'image/webp');
const blockedImage = await (await import('../workers/x-intel/src/token-image.mjs')).fetchAllowlistedImage(
  'https://dd.dexscreener.com/ds-data/tokens/solana/test.png',
  async () => new Response(null,{status:302,headers:{Location:'https://attacker.example/pixel.png'}})
);
assert.equal(blockedImage,null,'Image proxy must reject redirects outside the allowlist');
console.log('Image proxy redirect validation tests: PASS');
