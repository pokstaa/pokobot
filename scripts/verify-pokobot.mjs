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
