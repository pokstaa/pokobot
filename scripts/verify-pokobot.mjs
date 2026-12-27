import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const js = readFileSync(new URL('../pokobot-reference.js', import.meta.url), 'utf8');
const worker = readFileSync(new URL('../workers/x-intel/src/index.js', import.meta.url), 'utf8');
const pumpProvider = readFileSync(new URL('../workers/x-intel/src/free-providers.mjs', import.meta.url), 'utf8');

const requiredScreens = ['coins', 'trending', 'standings', 'perps'];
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

assert.match(js, /Array\.isArray\(payload\?\.launches\)[\s\S]{0,350}Object\.fromEntries\(columns\.map/, 'PumpData column-based launch rows must be decoded before normalization');
assert.match(js, /prices\[index\][\s\S]{0,300}market_cap_usd_now/, 'PumpData launch price arrays must be joined to launch records');
assert.match(pumpProvider, /params\.set\("price", "1"\)/, 'PumpData launch requests must ask for live market-cap and price arrays');
assert.match(js, /marketCap:n\(row\.market_cap_usd_now/, 'PumpData market cap must map from market_cap_usd_now');
assert.match(js, /netSol:optional\(row\.net_sol\)/, 'PumpData net SOL flow must remain a distinct metric');
assert.match(js, /buyersInWindow,tradesInWindow:n\(row\.trades\)/, 'PumpData trader and trade counts must be mapped');
assert.match(js, /if\(mode==='Trending'\)rows\.sort\(\(a,b\)=>\{const rank=c=>c\.netSol/, 'Trending feed must rank PumpData rows by net SOL flow');
assert.match(js, /<i>NET ◎<\/i>/, 'Token rows must show PumpData net SOL flow');
const normalizeStart = js.indexOf('function normalizePumpData(row){');
assert.ok(normalizeStart >= 0, 'PumpData normalizer missing');
let normalizeDepth = 0, normalizeEnd = -1, normalizeOpened = false;
for (let i = js.indexOf('{', normalizeStart); i < js.length; i++) {
  if (js[i] === '{') { normalizeDepth++; normalizeOpened = true; }
  else if (js[i] === '}') { normalizeDepth--; if (normalizeOpened && normalizeDepth === 0) { normalizeEnd = i + 1; break; } }
}
assert.ok(normalizeEnd > normalizeStart, 'Could not isolate PumpData normalizer');
const normalizePump = new Function('parseCreatedAt', 'return (' + js.slice(normalizeStart, normalizeEnd) + ')')(value => value);
const rowsStart = js.indexOf('function pumpDataRows(payload){');
let rowsDepth = 0, rowsEnd = -1, rowsOpened = false;
for (let i = js.indexOf('{', rowsStart); i < js.length; i++) {
  if (js[i] === '{') { rowsDepth++; rowsOpened = true; }
  else if (js[i] === '}') { rowsDepth--; if (rowsOpened && rowsDepth === 0) { rowsEnd = i + 1; break; } }
}
assert.ok(rowsEnd > rowsStart, 'Could not isolate PumpData launch decoder');
const decodePumpRows = new Function('return (' + js.slice(rowsStart, rowsEnd) + ')')();
const decodedLaunches = decodePumpRows({
  columns: ['mint', 'created', 'creator', 'buyers_first_10s', 'bundle_supply_share', 'deployer_launches_before'],
  launches: [['11111111111111111111111111111111', '2026-12-28T00:00:00Z', 'wallet-deployer', 8, 0.025, 3]],
  prices: [[820, 125000, 0.00001, 'curve', 0.35]]
});
assert.equal(decodedLaunches.length, 1, 'Column-based PumpData launch row must be decoded');
assert.equal(decodedLaunches[0].market_cap_usd_now, 125000, 'PumpData price array must be joined by row index');
const decodedLaunch = normalizePump(decodedLaunches[0]);
assert.equal(decodedLaunch.marketCap, 125000, 'Decoded PumpData launch must carry live market cap');
assert.equal(decodedLaunch.marketCapSol, 820, 'Decoded PumpData launch must carry SOL market cap');
assert.equal(decodedLaunch.priceNative, 0.00001, 'Decoded PumpData launch must carry native SOL price');
assert.equal(decodedLaunch.curveProgress, 0.35, 'Decoded PumpData launch must carry bonding-curve progress');
assert.equal(decodedLaunch.deployer, 'wallet-deployer', 'PumpData creator must be mapped to deployer');
const pumpSample = normalizePump({
  mint: '11111111111111111111111111111111',
  market_cap_usd_now: 125000,
  market_cap_sol_now: 820,
  net_sol: 17.5,
  net_sol_1h: 4.25,
  buy_sol: 23,
  sell_sol: 5.5,
  buyers_in_window: ['wallet-a', 'wallet-b', 'wallet-c'],
  trades: 41
});
assert.equal(pumpSample.marketCap, 125000, 'PumpData current market cap must be displayed');
assert.equal(pumpSample.marketCapSol, 820, 'PumpData SOL market cap must be preserved');
assert.equal(pumpSample.netSol, 17.5, 'PumpData net SOL must not be confused with volume');
assert.equal(pumpSample.buyersInWindow, 3, 'PumpData unique buyer count must be normalized');
assert.equal(pumpSample.tradesInWindow, 41, 'PumpData trade count must be normalized');
const sortStart = js.indexOf('function sortByMode(rows,mode){');
let sortDepth = 0, sortEnd = -1, sortOpened = false;
for (let i = js.indexOf('{', sortStart); i < js.length; i++) {
  if (js[i] === '{') { sortDepth++; sortOpened = true; }
  else if (js[i] === '}') { sortDepth--; if (sortOpened && sortDepth === 0) { sortEnd = i + 1; break; } }
}
assert.ok(sortEnd > sortStart, 'Could not isolate feed sorter');
const sortFeed = new Function('newestFirst', 'return (' + js.slice(sortStart, sortEnd) + ')')((a,b) => 0);
const ranked = sortFeed([{mint:'a',netSol:2,volume:9000},{mint:'b',netSol:8,volume:10},{mint:'c',netSol:4,volume:500}], 'Trending');
assert.deepEqual(ranked.map(row => row.mint), ['b','c','a'], 'Trending must rank net SOL flow ahead of volume');
assert.match(js, /range==='30m'\s*\?\s*\{tf:'minute',agg:30\}/, '30m chart must request 30-minute candles');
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
assert.match(js, /data-screen/, 'Screen navigation interaction handler missing');
assert.match(js, /function closePumpLaunches\(\)/, 'PumpPortal socket must have an explicit shutdown path');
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
