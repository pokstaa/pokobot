import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const js = readFileSync(new URL('../pokobot-reference.js', import.meta.url), 'utf8');

const requiredScreens = ['coins', 'trending', 'standings', 'perps'];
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
assert.match(js, /data-image-status="proxied"/, 'Token images must load through the same-origin Worker proxy');
assert.doesNotMatch(js, /src=c\.image\|\|proxy/, 'Token images must not use a third-party CDN URL as the image source');
assert.match(js, /holdersComplete===true/, 'Most holders ranking must require a completed holder scan');
assert.match(js, /Number\(c\.holders\)>0&&c\.holdersComplete/, 'Unscanned tokens must not be presented as a holder count');
assert.match(js, /cached\?\.complete===true[\s\S]{0,500}c\.holdersComplete=true/, 'Cached complete holder scans must rank in Most holders');
assert.match(js, /data-detail-tab/, 'Token detail tab interaction handler missing');
assert.match(js, /data-screen/, 'Screen navigation interaction handler missing');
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
