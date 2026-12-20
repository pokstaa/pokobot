import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const html = readFileSync('index.html', 'utf8');
const start = html.indexOf('<script>');
const end = html.lastIndexOf('</script>');
assert.ok(start >= 0 && end > start, 'index.html must contain the application script');
const appScript = html.slice(start + 8, end);
new vm.Script(appScript, { filename: 'index.html:inline-script' });
const sw = readFileSync('sw.js', 'utf8');
new vm.Script(sw, { filename: 'sw.js' });
assert.ok(sw.includes('sol-scout-elite-v21'), 'Service worker cache version must be refreshed with app changes');
assert.ok(sw.includes('self.skipWaiting()'), 'Updated service worker should activate without waiting for all tabs to close');
assert.ok(/caches\.delete\(/.test(sw), 'Old service worker caches should be cleaned up');
for (const feature of [
  'api.geckoterminal.com/api/v2/networks/solana/new_pools',
  'wss://pumpportal.fun/api/data',
  'getTokenLargestAccounts',
  'a.pct>=4',
  'subscribeNewToken',
  'subscribeMigration',
  'discoverySource',
  'api.rugcheck.xyz/v1/tokens/',
  'function pumpFeeSplit',
  'function feeEstimate',
  'function flowCheck',
  'volume1h:volume.h1==null?null:Number(volume.h1)',
  'pump.fun/docs/fees',
  'Tracked est. fees · 1h',
  'Exit Reality Check',
  'function runExitCheck',
  '30% liquidity gone',
  '60% liquidity gone',
  '80% liquidity gone',
  'Liquidity Fade Watchtower',
  'async function refreshWatchtower',
  'function runHolderShift',
  'function runBreakEven',
  'function runRiskBudget',
  'spot-only ceiling; no leverage',
  's between samples',
  'ss_watch_snapshots',
  'Funding Link Lab',
  'async function scanSharedFunders',
  'getSignaturesForAddress',
  'getTransaction',
  'ss_wallet_stats',
  'Transfer fee config',
  'Permanent delegate',
  'Token-2022 extensions',
  'prior 5m',
  'trackCreator',
  'ss_wallet_stats',
  'NARRATIVE CROSSOVER',
  'REPEAT LAUNCH WALLETS',
  'function loadLocalJSON',
  'key.startsWith(\'ss_\')',
  'detailRiskGate',
  'detailSupplyCheck',
  'detailXSearch',
  'Source health & diagnostics',
  'async function testPublicSources',
  'WAITING FOR EVENTS',
  'PumpPortal events received',
  'Red-team Scenario Lab',
  'function runScenario',
  'High turnover / thin pool',
  'Top account concentration',
  'liquidityDrop:68',
  'Missing / stale provider data',
  'LIVE MARKET CHART',
  'async function loadTokenChart',
  'data-open-mint',
  'chartframe',
  'id="refreshPairs"',
  'setInterval(()=>pollSolanaPools(false),25000)',
  'async function pollSolanaPools(force=false)',
  'Buyer & ownership tracker',
  'function renderBuyerTracker(mint)',
  'async function refreshHolderOwners(mint,force=false)',
  'function narrativeInfo(t)',
  'QUICK NARRATIVE',
  'coinIntelDesk',
  'coinNarrativeSummary',
  'coinXSearch',
  '.narrative-peek.is-open .narrative-pop',
  'Search this coin on X',
  '.narrative-peek:hover .narrative-pop',
  'getMultipleAccounts',
  'ss_wallet_labels',
  'of total supply bought',
  '.buyer-grid{grid-template-columns:1fr}',
  '.layout>section,.layout>aside{min-width:0}',
]) assert.ok(html.includes(feature), 'Missing expected feature: ' + feature);
assert.ok(!/sendTransaction|signTransaction|privateKey/i.test(appScript), 'Research app must not add wallet signing or trade execution');
console.log('SOL SCOUT ELITE checks passed: inline JavaScript parses and core discovery/safety hooks are present.');
