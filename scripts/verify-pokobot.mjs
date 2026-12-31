import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const js = readFileSync(new URL('../pokobot-reference.js', import.meta.url), 'utf8');
const worker = readFileSync(new URL('../workers/x-intel/src/index.js', import.meta.url), 'utf8');
const freeProviders = readFileSync(new URL('../workers/x-intel/src/free-providers.mjs', import.meta.url), 'utf8');

assert.match(html, /<title>POKOBOT — Solana launchpad<\/title>/);
assert.match(html, /aria-label="POKOBOT"/);
for (const screen of ['coins','trending','standings','perps']) {
  assert.match(html, new RegExp('data-screen="' + screen + '"'));
  assert.match(html, new RegExp('id="' + screen + 'Screen"'));
}
for (const tab of ['Holders','About','Intel','Pairs']) {
  assert.match(html, new RegExp('data-detail-tab="' + tab + '"'));
  assert.match(html, new RegExp('data-detail-panel="' + tab + '"'));
}
for (const range of ['1s','1m','5m','15m','30m','1h','1d']) {
  assert.match(html, new RegExp('data-range="' + range + '"'));
}
for (const fn of ['loadPools','loadMarket','loadChart','loadPerps','loadCallouts','loadTokenAbout','loadTokenPairs','loadHolderProfile']) {
  assert.ok(js.includes('function ' + fn + '(') || js.includes('async function ' + fn + '('), 'Missing loader: ' + fn);
}

assert.match(js, /api\/free\/pumpdata\/launches\?t=/, 'Launch discovery must use the persistent PumpData cursor');
assert.match(js, /api\/free\/pumpdata\/events\?since=/, 'Migration/event ingestion must use the persistent PumpData cursor');
assert.match(js, /api\/free\/pumpdata\/trending\?window=6h/, 'Trending must come from PumpData');
assert.match(js, /api\/free\/pumpdata\/price\?mints=/, 'Market price refresh must come from PumpData');
assert.equal(js.includes('mcUsd/1e9'), false, 'Market cap must never be converted into a token price without verified supply');
assert.match(js, /api\/free\/pumpdata\/candles\?mint=/, 'Charts must use PumpData candles');
assert.match(js, /PUMPDATA_LAUNCH_CURSOR_KEY/);
assert.match(js, /PUMPDATA_EVENT_CURSOR_KEY/);
assert.match(js, /const createEvents=/, 'PumpData create events must enrich launch names and symbols');
assert.match(js, /lastPumpLaunchAt>=120000/, 'Launch enrichment must be staggered to protect the free API budget');
assert.match(js, /function aggregatePumpCandles\(candles,seconds\)/, 'Non-native chart intervals must be aggregated from genuine PumpData candles');
assert.match(js, /cw=Math\.max\(1,step\*\.98\)/, 'Candle bodies must scale with the visible time slot at every zoom level so they do not separate when zoomed in');
assert.match(js, /function enrichMissingTokenNames\(rows\)/, 'Missing launch names with metadata URIs must be enriched in the feed');
assert.match(js, /metaAttempted\.has\(mint\)/, 'Metadata enrichment must attempt each mint only once per page session');
assert.match(js, /isMintFallbackName\(coin\.name\)/, 'Metadata names must replace shortened mint fallback labels');
assert.match(js, /volume:x\[5\]\?\?0/, 'PumpData chart volume must use the documented SOL-volume column');
assert.doesNotMatch(js, /volume:x\[6\]/, 'USD volume must not be presented as SOL volume');
assert.match(js, /function pumpDataRows\(payload\)/);
assert.match(js, /function normalizePumpData\(row\)/);
assert.match(js, /function isMintFallbackName\(value\)/, 'Short mint labels must be identifiable as fallbacks');
assert.match(js, /isMintFallbackName\(c\.name\)&&old\.name&&!isMintFallbackName\(old\.name\)/, 'A fallback mint label must never overwrite known token metadata during either merge');
assert.match(js, /function normalizePumpDataMigration\(row\)/);
assert.ok(js.includes("['1s','1m','5m','1h'].includes(sourceRange)"), 'Only native PumpData candle resolutions may be requested');
assert.match(js, /No other provider or fabricated candles are used/);
assert.doesNotMatch(js, /api\.dexscreener\.com|api\.geckoterminal\.com|pumpportal\.fun|sol\.shrine\.trade/i, 'Legacy market providers must not remain in the frontend');
assert.doesNotMatch(js, /PumpPortal|GeckoTerminal|DexScreener|Shrine live/i, 'Legacy market-data providers must not remain in the frontend');
for (const endpoint of ['api.dexscreener.com','api.geckoterminal.com','pumpportal.fun','sol.shrine.trade','datapi.jup.ag/v1/assets/search']) {
  assert.equal(js.includes(endpoint), false, 'Legacy market-data endpoint must be removed: ' + endpoint);
}
assert.match(js, /const src=proxy;/, 'Token images must use the same-origin image proxy');
assert.match(js, /holdersComplete===true/, 'Most holders ranking must require a completed holder scan');
assert.match(js, /data-image-status="proxied"/);
assert.match(js, /function dataIntegrityReport\(c\)/);
assert.match(js, /function renderDataIntegrity\(c\)/);
assert.match(js, /marketUpdatedAt=Math\.max/);
assert.match(html, /id="walletFundingEvidence"/);
assert.match(js, /async function runJarvisDeepScan/);
assert.match(js, /api\/swap\/order/);
assert.match(js, /api\/swap\/execute/);
assert.match(html, /data-feed-tab="Migrated"/);
assert.match(js, /function feedRows\(mode=activeFeed\)/);
assert.ok(js.includes("$$('.screen').forEach(s=>s.classList.toggle('active',s.id===id+'Screen'))"), 'Coin detail must activate its screen');
assert.ok(js.includes('coinFlow=0'), 'Coin opening sequence must be initialized');
assert.ok(js.includes('function tradeTime(t)'), 'Chart trade markers must have a timestamp parser');
assert.ok(js.includes("eventRows.filter(row=>/migration|migrate/i.test"), 'Only PumpSwap migration events belong in the Migrated feed');
assert.ok(js.includes("dex:'PumpSwap'"), 'Migrated venue must be labelled PumpSwap');
assert.match(worker, /url\.pathname\.startsWith\("\/api\/free\/pumpdata\/"\)/);
assert.doesNotMatch(worker, /handleMarketFeed|handleOhlcv|handleTokenPairsRequest|shrineStream/);
assert.match(freeProviders, /https:\/\/pumpdata\.fun/);
assert.doesNotMatch(freeProviders, /api\.dexscreener\.com|api\.geckoterminal\.com/);
assert.match(worker, /url\.pathname === "\/api\/wallet-funding"/);
assert.match(worker, /url\.pathname === "\/api\/providers\/rpc-health"/);
assert.match(js, /function dataIntegrityReport\(c\)/);
assert.match(js, /holdersComplete===true/);
assert.equal(js.includes(String.raw`!/^\\d+$/`), false);
console.log('POKOBOT PumpData-only source QA: PASS');
console.log('Pump.fun HTTP launch, event, trending, price and candle paths: present');
console.log('Cursor persistence, no-WebSocket policy and legacy-provider removal: PASS');
console.log('Existing navigation, wallet, holder, image and AI features: retained');

assert.doesNotMatch(js, /WebSocket|chartSocket|liveReconnect/, 'The market-data client must remain HTTP-only');
assert.match(worker, /api\.x\.com\/2\/tweets\/search\/recent/, 'X research must use the bounded recent-search endpoint');
assert.match(worker, /max_results","30"/, 'X research must cap each selected-coin scan at 30 posts');
assert.match(worker, /const xIntelCache = new Map\(\)/, 'Selected-coin X research must be cached');
assert.match(worker, /env\.AI\.run\(env\.AI_MODEL/, 'Plain-language tweet narrative must use the existing Workers AI binding');
assert.match(worker, /idea \(one simple sentence, max 35 words\)/, 'The social narrative must be written in plain English');
assert.match(js, /function trackSelectedX\(c\)/, 'Only the currently opened coin should be tracked');
assert.match(js, /activeScreen==='detail'&&document\.visibilityState==='visible'&&selected\?\.mint===mint/, 'Selected-coin X tracking must stop polling when another screen or coin is active');
assert.match(js, /What this coin is about/);
assert.match(js, /Is attention growing/);
assert.match(js, /How strong is the evidence/);
assert.match(js, /images\.pump\.fun\/coin-image\//, 'Coin artwork must be requested from the pump image host for mints that do not end in pump');
assert.match(js, /parseToken2022Identity/, 'Missing names must be read from Token-2022 metadata');
assert.match(js, /SOL vol/, 'Chart volume must be labelled as SOL');
assert.match(worker, /\/api\/token-meta/, 'Metadata JSON must be proxied for the selected coin');
assert.ok(js.length > 100000, 'pokobot-reference.js must stay the full client, not an empty file');
assert.match(js, /function scannerFlags\(/);
assert.match(js, /function paintScanner\(/);
assert.match(js, /No X API key is configured on the worker, so this coin was not searched/);
assert.match(js, /tradeSide==='sell'/);
assert.match(html, /id="scannerBoard"/);
assert.match(html, /id="detailCalloutRows"/);
assert.match(html, /data-trade-side="sell"/);
assert.match(html, /id="slippageBps"/);
