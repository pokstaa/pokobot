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
const xWorker = readFileSync('workers/x-intel/src/index.js', 'utf8');
for (const required of ['api.x.com/2/tweets/search/recent','api.openai.com/v1/responses','X_BEARER_TOKEN','OPENAI_API_KEY','public_metrics','searchWindow','projectPosts','from:"+handle','gradeReason','DIAMOND']) assert.ok(xWorker.includes(required), 'X Intel Worker missing: ' + required);
new vm.Script(sw, { filename: 'sw.js' });
assert.ok(html.includes('DIAMOND HANDS') && html.includes('SUPER HOT') && html.includes('RISKY'), 'Colour-coded research grades must be visible');
assert.ok(html.includes('color:#69aaff') && !html.includes('color:#54e6c0'), 'Diamond Hands must use blue');
assert.ok(!html.includes('async async function'), 'X research handler must be valid JavaScript');
assert.ok(html.includes('riskLevel') && html.includes('research-riskline'), 'Attention grade and risk overlay must remain separate');
assert.ok(html.includes("new URL('/api/x-intel',intelBase)") && html.includes('renderXIntel(payload,host,t,handle)'), 'X research button must call secure Worker and render evidence');
assert.ok(xWorker.includes('riskLevel') && xWorker.includes('riskReason'), 'X Intel must return a separate risk assessment');
assert.ok(xWorker.includes('/api/swap/order') && xWorker.includes('/api/swap/execute') && xWorker.includes('JUPITER_API_KEY'), 'Poko Bot must support server-side Jupiter API key proxy');
assert.ok(xWorker.includes('search/all') && xWorker.includes('last 7 days (full archive access unavailable)'), 'X Intel must prefer full archive search and label recent-only fallback');
assert.ok(xWorker.includes('announcementPostId'), 'X Intel must identify the original announcement when evidence supports it');
assert.match(sw, /const CACHE='sol-scout-poko-v[0-9]+'/,'Service worker cache version must be refreshed with app changes');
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
  'runPumpCallouts',
  'pumpIntelEndpoint',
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
  'setInterval(()=>pollSolanaPools(false),12000)',
  'async function pollSolanaPools(force=false)',
  'async function pollDexProfilePairs(force=false)',
  'api.dexscreener.com/token-profiles/latest/v1',
  'api.dexscreener.com/token-pairs/v1/solana/',
  'DexScreener backup added',
  'Buyer & ownership tracker',
  'function renderBuyerTracker(mint)',
  'async function refreshHolderOwners(mint,force=false)',
  'function narrativeInfo(t)',
  
  'coinIntelDesk',
  'coinNarrativeSummary',
  'coinNarrativeGrade',
  'gradeLabel',
  'narrative-peek.strong',
  'narrative-trigger',
  'Largest 10 shown',
  'getSolanaRpcEndpoint',
  'holderRpcHealth',
  'Save RPC endpoint',
  'getTokenLargestAccounts',
  'ss_rpc_endpoint',
  'api.jup.ag/tokens/v2/search',
  'api.jup.ag/swap/v2/order',
  'async function runLiveSellQuote',
  'exitQuoteResult',
  'JUPITER ROUTE FOUND · READ ONLY',
  'No transaction is requested, built, signed or sent',
  'Opportunity Black Box',
  'function blackboxObserve',
  'function renderBlackbox',
  'async function refreshBlackbox',
  'ss_blackbox',
  '1hReturnPct',
  'sol-scout-opportunity-blackbox.csv',
  'function pairSummary(t)',
  'function xSearchUrl(t)',
  'token-avatar',
  'function tokenAvatar(t,index=99)',
  'function loadTokenMetadata(mint,priority=false)',
  'metadataQueue',
  'metadataRetryTimers',
  'onerror="this.onerror=null;this.outerHTML=',
  'metadataAttempts.set(mint,attempt)',
  'p.info?.imageUrl',
  'uri:e.uri||e.metadataUri',



  'id="detailTokenImage"',


  'pair-cell',
  'function runDexQueue()',
  'const dexQueue=[],dexPending=new Map(),dexCacheAt=new Map()',
  'Pair fast lane',
  'function runJupiterCheck',
  'function renderJupiterResult',
  'Jupiter identity check',
  'largestResult.error',
  'Organic Score',
  
  'coinXSearch',
  'X CREATOR INVESTIGATOR',
  'function xInvestigationLinks(t,handle)',
  'Find coin announcement',
  'Scan public account posts',
  'Search indexed history',
  'Check deleted-post references',
  'Wayback snapshots',
  'function xHandle(value)',
  'projectPosts',
  'Open investigation desk',
  'gradeReason',
  '.tablewrap tbody tr[data-mint]{display:grid',
  
  'function scheduleRender()',
  'requestAnimationFrame(run)',
  'dexActive<12',
  'metadataActive<12',
  'loadTokenMetadata(mint,!old.mint)',
  'dexEnrich(mint,100)',
  'eager=index<6,priority=index<3',
  '200-(Date.now()-dexLastStart)',
  'function tokenCostMarkup',
  'autoScrollTick',
  'data-feed-filter="fresh"',
  'activeFeedFilter===\'liquid\'',
  'function fetchGeckoCandles',
  '/ohlcv/',
  'lightweight-charts@5.0.8',
  'chart-canvas',
  'refresh ~60s',
  'autoScrollToggle',
  'geckoLast<12000',
  'Promise.all(state.watch.slice(0,12).map(async mint=>',
  '.narrative-peek.is-open .narrative-pop',
  '.narrative-peek:hover .narrative-pop',
  'getMultipleAccounts',
  'ss_wallet_labels',
  'of total supply bought',
  '.buyer-grid{grid-template-columns:1fr}',
  '.layout>section,.layout>aside{min-width:0}',
]) assert.ok(html.includes(feature), 'Missing expected feature: ' + feature);
assert.ok(appScript.includes('pokoProvider.signAndSendTransaction') && appScript.includes('pokoProvider.signTransaction'), 'Wallet actions must use explicit Phantom transaction approval, never local private keys');
assert.ok(appScript.includes('window.__pokoRiskSnapshot={mint,risk,warn,unknown,checks,at:Date.now()}') && appScript.includes('await runRiskGate()'), 'Every Poko Bot quick buy must run the exact-mint pre-buy risk gate first');
assert.ok(appScript.includes('Jupiter fee ') && appScript.includes('Not Jupiter verified'), 'Quick-buy review must show fee and identity status');
assert.ok(!/privateKey|seed phrase.*input/i.test(appScript), 'Never request imported wallet private keys or seed phrases');
assert.ok(appScript.includes('pokoBundleEncrypt') && appScript.includes('AES-GCM') && appScript.includes('localStorage.setItem(POKO_BUNDLE_STORAGE,JSON.stringify(encrypted))'), 'Generated bundle-wallet secrets must be encrypted with AES-GCM before local persistence');
assert.ok(html.includes('window.phantom?.solana') && html.includes('window.solanaWeb3'), 'Phantom and Solana transaction library integration must be present');
assert.ok(html.includes("$('cmdQuickBuy').onclick=()=>{$('quickBuyMint').value=mint") && html.includes('Self-custody only · Phantom approval required'), 'Token quick-buy shortcut and accurate wallet footer must be wired');
for(const walletFeature of ['https://api.jup.ag/swap/v2/','pokoSwapFetch(\'order?','pokoSwapFetch(\'execute','function pokoTransfer','function pokoQuoteBuy','function pokoApproveBuy','function pokoHoldProfile','function pokoSwapFetch','function pokoTrackConnectedWallet','function pokoCopyConnectedWallet','data-send-wallet','data-rename-wallet','CALL OUT BREAKDOWN','id="trackConnectedWallet"','id="copyConnectedWallet"','id="wallet-desk"','id="transferRecipient"','id="quickBuyMint"','id="holdProfile"']) assert.ok(html.includes(walletFeature),'Missing Poko Bot wallet feature: '+walletFeature);

assert.ok(appScript.includes("const box=document.querySelector('.tablewrap')"), 'Auto-scroll must target the New Pairs feed only');
assert.ok(html.includes('id="dockPairs"') && html.includes('id="dockTools"') && html.includes('id="dockAppearance"'), 'Fixed bottom app navigation is required');
assert.ok(html.includes("overflow:hidden!important"), 'The app shell must not scroll as a document');
assert.ok(html.includes('POKO / SOL SCOUT') && html.includes('art-moon') && html.includes('POKO<br>BOT'), 'Poko / SOL SCOUT brand must be used consistently');
assert.ok(html.includes('.hero{display:grid!important;}'), 'The hero must not be hidden by an older app-shell override');
assert.ok(html.includes('.wrap{display:flex!important;flex-direction:column') && html.includes('.layout{display:flex!important;flex:1 1 auto'), 'The app shell must allocate a real scrollable feed area without an empty desktop column');
assert.ok(html.includes('.layout>section>.panel:first-child>.tablewrap{flex:1 1 0!important;height:auto!important;min-height:120px!important}'), 'The New Pairs table must retain a usable minimum viewport');
assert.ok(!html.includes('SHADOW<br>PROTOCOL') && !html.includes('SOL SCOUT <span class="green">ELITE</span>'), 'Remove old invented logo and Elite branding');
assert.ok(html.includes('LIVE MARKET CHART') && html.includes('async function loadTokenChart'), 'Patch 1 must retain the live token chart');
assert.ok(html.includes('data-feed-filter="fresh"') && html.includes('data-feed-filter="liquid"'), 'Patch 1 feed filters must remain available');
assert.ok(html.includes('12s POLL · CHECKING') && html.includes('60s POLL · CHECKING') && html.includes('subscribeNewToken'), 'Live discovery source indicators and feed paths must remain present');
assert.ok(html.includes('heroIntelState') && html.includes('heroPumpState') && html.includes('heroGeckoState') && html.includes('heroDexState'), 'Hero must report actual feed health rather than static live claims');
assert.ok(html.includes("setHeroSource('pump','EVENT RECEIVED','event')") && html.includes("setHeroSource('gecko','UNAVAILABLE','error')") && html.includes("setHeroSource('dex','UNAVAILABLE','error')"), 'Feed health must reflect actual provider events and failures');
assert.ok(html.includes("$('liveDot').classList.remove('on');setHeroSource('pump','OPEN · WAITING','waiting')"), 'PumpPortal socket open must not imply event delivery');
console.log('POKO / SOL SCOUT checks passed: brand, app shell, scrollable feed, live discovery, chart and safety hooks.');
assert.ok(html.includes('WALLET BUNDLE MAP') && html.includes('id="buildBundleMap"') && html.includes('id="bundleMap"'), 'Token holder bundle map UI must be present');
assert.ok(appScript.includes('async function buildHolderBundleMap') && appScript.includes('getSignaturesForAddress') && appScript.includes('getTransaction'), 'Bundle map must trace recent on-chain wallet funding evidence');
assert.ok(appScript.includes('async function loadPumpProfiles') && appScript.includes('/api/pump-profile') && appScript.includes('profile_image'), 'Holder rows must support Pump.fun public profile images');
assert.ok(xWorker.includes('/api/pump-profile') && xWorker.includes('env.PUMP_API_KEY'), 'Pump.fun profile lookups must stay behind the server-side API key');
