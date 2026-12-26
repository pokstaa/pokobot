import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const js = readFileSync(new URL('../pokobot-reference.js', import.meta.url), 'utf8');

const requiredScreens = ['coins', 'trending', 'standings', 'callouts', 'perps'];
for (const screen of requiredScreens) {
  assert.match(html, new RegExp('data-screen="' + screen + '"'), 'Missing navigation entry: ' + screen);
  assert.match(html, new RegExp('id="' + screen + 'Screen"'), 'Missing screen container: ' + screen);
}
for (const tab of ['Overview', 'Callouts', 'Holders', 'About', 'Pairs']) {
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
assert.match(js, /Holders not scanned/, 'Unscanned tokens must not be presented as a holder count');
assert.match(js, /fdv_usd/, 'GeckoTerminal FDV must be kept on the first pool response');
assert.match(js, /\/api\/market-feed/, 'Discovery must prefer the edge-cached market feed');
assert.match(js, /\/api\/ohlcv/, 'Charts must try the edge candle cache before a direct pool request');
assert.match(html, /pokobot-intel\.calebpoko12\.workers\.dev/, 'The Worker host must be preconnected');
assert.match(js, /data-detail-tab/, 'Token detail tab interaction handler missing');
assert.match(js, /data-screen/, 'Screen navigation interaction handler missing');
console.log('POKOBOT SOURCE QA: PASS');
console.log('Screens: ' + requiredScreens.join(', '));
console.log('Token detail tabs: Overview, Callouts, Holders, About, Pairs');
console.log('Chart ranges: 1s, 1m, 5m, 15m, 30m, 1h, 1d');
console.log('Data loaders and navigation handlers: present');
console.log('Note: source QA does not replace live browser/API verification.');
