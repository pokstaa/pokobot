import assert from 'node:assert/strict';

const BASE = 'https://pokstaa.github.io/sol-scout-elite/';
const WSOL = 'So11111111111111111111111111111111111111112';
const results = [];
const timeoutMs = 15000;

async function request(url, options = {}, attempts = 3) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(timeoutMs),
        headers: { 'User-Agent': 'POKOBOT-live-verification/1.0', ...(options.headers || {}) }
      });
      if ((response.status === 429 || response.status >= 500) && attempt < attempts) {
        await new Promise(resolve => setTimeout(resolve, attempt * 1500));
        continue;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await new Promise(resolve => setTimeout(resolve, attempt * 1000));
    }
  }
  throw lastError || new Error('Request failed');
}

async function waitForText(url, predicate, label, attempts = 30) {
  let lastStatus = 0;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const response = await request(url, { headers: { Accept: 'text/html', 'Cache-Control': 'no-cache', Pragma: 'no-cache' } });
    const body = await response.text();
    if (response.status === 200 && predicate(body)) return { response, body };
    lastStatus = response.status;
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  throw new Error('Timed out waiting for published ' + label + ' (last HTTP ' + lastStatus + ')');
}

async function check(name, fn, required = true) {
  const started = Date.now();
  try {
    const detail = await fn();
    results.push({ name, status: 'PASS', ms: Date.now() - started, detail });
    console.log('PASS', name, JSON.stringify(detail));
    return detail;
  } catch (error) {
    const entry = { name, status: required ? 'FAIL' : 'WARN', ms: Date.now() - started, error: String(error.message || error) };
    results.push(entry);
    console.log(entry.status, name, entry.error);
    if (required) process.exitCode = 1;
    return null;
  }
}

async function json(url, options) {
  const response = await request(url, options);
  const body = await response.json().catch(() => null);
  assert.ok(response.ok, 'HTTP ' + response.status + ' from ' + url);
  assert.ok(body && typeof body === 'object', 'Expected JSON response from ' + url);
  return body;
}

await check('PublicNode free HTTP + WebSocket RPC', async () => {
  const health = await json('https://solana-rpc.publicnode.com', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getHealth' })
  });
  assert.equal(health.result, 'ok', 'PublicNode RPC health must return ok');
  if (typeof WebSocket === 'undefined') throw new Error('Node runtime has no WebSocket client');
  const subscription = await new Promise((resolve, reject) => {
    const socket = new WebSocket('wss://solana-rpc.publicnode.com');
    const timer = setTimeout(() => { socket.close(); reject(new Error('logsSubscribe acknowledgement timed out')); }, 9000);
    socket.addEventListener('open', () => socket.send(JSON.stringify({
      jsonrpc: '2.0', id: 77, method: 'logsSubscribe',
      params: [{ mentions: ['6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'] }, { commitment: 'confirmed' }]
    })));
    socket.addEventListener('message', event => {
      let message; try { message = JSON.parse(event.data); } catch { return; }
      if (message.id !== 77) return;
      clearTimeout(timer);
      if (Number.isInteger(message.result)) {
        socket.send(JSON.stringify({ jsonrpc: '2.0', id: 78, method: 'logsUnsubscribe', params: [message.result] }));
        socket.close();
        resolve({ health: health.result, subscriptionId: message.result });
      } else {
        socket.close();
        reject(new Error(message.error?.message || 'logsSubscribe rejected'));
      }
    });
    socket.addEventListener('error', () => { clearTimeout(timer); socket.close(); reject(new Error('PublicNode WebSocket connection failed')); });
  });
  return subscription;
}, false);

await check('POKOBOT v42 terminal, independent coin monitor and modular assets', async () => {
  const { response, body: html } = await waitForText(BASE, body =>
    body.includes('Coins') && body.includes('QUICK TRADE') &&
    body.includes('styles.css?v=48') && body.includes('app.js?v=62') && body.includes('sol-scout-core.js?v=2') && body.includes('sol-scout-forensics.js?v=2') && body.includes('pokobot-coin-monitor.js?v=1') && body.includes('pokobot-wallet-forensics.js?v=3') && body.includes('pokobot-native-chart.js?v=2') && body.includes('pokobot-wallet-intelligence.js?v=1') && body.includes('pokobot-historical-intelligence.js?v=1') && body.includes('pumpfun-experience.css?v=2') && body.includes('pokobot-pumpfun-experience.js?v=2') && !body.includes('lightweight-charts@') &&
    body.includes('pokobot-free-trades.js?v=42') && body.includes('pokobot-ecosystem.js?v=38'),
    'current POKOBOT HTML and versioned assets');
  assert.equal(response.status, 200, 'Pages must return HTTP 200');
  assert.ok(html.includes('MARKET DATA: COINGECKO'),'CoinGecko attribution is present in the deployed terminal');assert.ok(html.includes('POKOBOT'), 'Deployed product brand must be POKOBOT');
  assert.ok(html.includes('New Pairs') && html.includes('Final Stretch') && html.includes('Migrated') && html.includes('newTokenCards') && html.includes('migrationTokenCards') && html.includes('migratedTokenCards'), 'Three-lane trenches board is not deployed');
  const [styleResponse, pumpStyleResponse, pumpExperienceReady, appResponse, coreReady, forensicReady, freeReady, monitorReady, ecosystemReady, walletReady, chartReady, walletIntelReady, historyReady] = await Promise.all([
    request(BASE + 'styles.css?v=48'),
    request(BASE + 'pumpfun-experience.css?v=2'),
    waitForText(BASE + 'pokobot-pumpfun-experience.js?v=2', body => body.includes('COPY CA') && body.includes('holderPanel') && body.includes('Comments'), 'Pump.fun experience asset'),
    request(BASE + 'app.js?v=62'),
    waitForText(BASE + 'sol-scout-core.js?v=2', body => body.includes('entityFingerprints') && body.includes('registerModule'), 'shared intelligence core asset'),
    waitForText(BASE + 'sol-scout-forensics.js?v=2', body => body.includes('CROSS_LAUNCH_COHORT') && body.includes('LIQUIDITY_DRAIN'), 'launch forensics asset'),
    waitForText(BASE + 'pokobot-free-trades.js?v=42', body => body.includes('logsSubscribe') && body.includes('getSignaturesForAddress') && body.includes('isSwapInstruction'), 'free trade stream asset'),
    waitForText(BASE + 'pokobot-coin-monitor.js?v=1', body => body.includes('const MAX_COINS=8') && body.includes('logsSubscribe') && body.includes('monitoredMints'), 'independent coin monitor asset'),
    waitForText(BASE + 'pokobot-ecosystem.js?v=38', body => body.includes('logsSubscribe') && body.includes('getTokenSupply') && body.includes('FfYek5vEz23cMkWsdJwG2oa6EphsvXSHrGpdALN4g6W1'), 'cross-launchpad discovery asset'),
    waitForText(BASE + 'pokobot-wallet-forensics.js?v=3', body => body.includes('getTokenAccountsByOwner') && body.includes('maxSupportedTransactionVersion:1') && body.includes('latest 150 signatures') && body.includes('function rpcBatch') && body.includes('instructionEvidence') && body.includes('classifyTransaction'), 'personal wallet forensics asset'),
     waitForText(BASE + 'pokobot-native-chart.js?v=2', body => body.includes('function aggregate') && body.includes('function ingest') && body.includes('SOL/token') && !body.includes('api.geckoterminal.com'), 'native on-chain chart asset'),
     waitForText(BASE + 'pokobot-wallet-intelligence.js?v=1', body => body.includes('function analyse') && body.includes('Repeated co-buy') && body.includes('browser-local'), 'wallet profiles and cohort intelligence asset'),
    waitForText(BASE + 'pokobot-historical-intelligence.js?v=1', body => body.includes('/api/history/observe') && body.includes('/api/history/compare') && body.includes('RESEARCH BASELINE'), 'historical intelligence archive asset')
  ]);
  const coreResponse = coreReady.response, forensicResponse = forensicReady.response, freeStreamResponse = freeReady.response, monitorResponse = monitorReady.response, ecosystemResponse = ecosystemReady.response, walletResponse = walletReady.response, chartResponse = chartReady.response, walletIntelResponse = walletIntelReady.response; const historyResponse = historyReady.response;
  assert.equal(styleResponse.status, 200, 'v48 stylesheet must return HTTP 200');
  assert.equal(pumpStyleResponse.status, 200, 'Pump.fun experience stylesheet must return HTTP 200');
  assert.equal(pumpExperienceReady.response.status, 200, 'Pump.fun experience script must return HTTP 200');
  assert.equal(appResponse.status, 200, 'v62 application script must return HTTP 200');
  assert.equal(coreResponse.status, 200, 'Shared intelligence core must return HTTP 200');
  assert.equal(forensicResponse.status, 200, 'Launch forensics engine must return HTTP 200');
  assert.equal(walletResponse.status, 200, 'Personal wallet forensics module must return HTTP 200');
   assert.equal(chartResponse.status, 200, 'Native on-chain chart module must return HTTP 200');
   assert.equal(walletIntelResponse.status, 200, 'Wallet intelligence module must return HTTP 200');
   assert.equal(historyResponse.status, 200, 'Historical intelligence module must return HTTP 200');
  assert.equal(freeStreamResponse.status, 200, 'Free on-chain trade stream script must return HTTP 200');
  assert.equal(monitorResponse.status, 200, 'Independent multi-coin monitor script must return HTTP 200');
  assert.equal(ecosystemResponse.status, 200, 'Free cross-launchpad discovery script must return HTTP 200');
  const [style, pumpStyle, app] = await Promise.all([styleResponse.text(), pumpStyleResponse.text(), appResponse.text()]);
  assert.ok(pumpStyle.includes('.pf-market-layout') && pumpStyle.includes('.board-column') && pumpStyle.includes('@media(max-width:760px)'), 'Pump.fun responsive market/coin styling is deployed');
  assert.ok(pumpExperienceReady.body.includes('COPY CA') && pumpExperienceReady.body.includes('data-pf-tab=\"Comments\"'), 'Coin page contract copy and community tab are deployed');
  const freeStream = freeReady.body, monitor = monitorReady.body, ecosystem = ecosystemReady.body, core = coreReady.body, forensics = forensicReady.body, wallet = walletReady.body, nativeChart = chartReady.body, walletIntel = walletIntelReady.body; const historyClient = historyReady.body;
  assert.ok(style.includes('@media(max-width:520px)') && style.includes('.mobile-nav'), 'Responsive mobile layout is missing');
  assert.ok(html.includes('wallet-cluster') && html.includes('creator-research') && html.includes('exit-reality') && html.includes('rugcheck-panel'), 'Full v38 intelligence desk is deployed');
  assert.ok(core.includes('entityFingerprints') && forensics.includes('CROSS_LAUNCH_COHORT') && forensics.includes('LIQUIDITY_DRAIN') && wallet.includes('getTokenAccountsByOwner') && app.includes("registerModule('wallet-cohort-graph'") && app.includes("registerModule('watchtower'") && app.includes('t.liquiditySnapshots.push'), 'Automated core, wallet cohort graph, liquidity history and watchtower are deployed');
  assert.ok(html.includes('POKOBOT') && html.includes('freeTradeStatus') && html.includes('pokobot-free-trades.js?v=42') && freeStream.includes('logsSubscribe') && freeStream.includes('getTransaction') && freeStream.includes('async function backfillMint(mint,addresses=[mint])') && freeStream.includes('token[_]?buy') && freeStream.includes('getSignaturesForAddress') && freeStream.includes('isSwapInstruction'), 'POKOBOT free trade tape is deployed');
  assert.ok(html.includes('pokobot-coin-monitor.js?v=1') && monitor.includes('const MAX_COINS=8') && monitor.includes('logsSubscribe') && monitor.includes('monitoredMints:[...tracks.keys()]') && monitor.includes('lastRotationAt>=30000'), 'Independent multi-coin trade monitoring is deployed');
  assert.ok(html.includes('launchpadFilter') && html.includes('ecosystemStatus') && html.includes('pokobot-ecosystem.js?v=38') && html.includes('orca_wavebreak') && html.includes('token_mill') && html.includes('value="heaven"') && html.includes('value="virtuals"') && html.includes('value="bags"') && html.includes('value="believe"') && html.includes('value="juppad"') && html.includes('value="jupiter_studio"') && html.includes('value="bags"') && html.includes('value="believe"') && html.includes('value="juppad"') && html.includes('value="jupiter_studio"') && ecosystem.includes('logsSubscribe') && ecosystem.includes('getTokenSupply') && ['waveQX2yP3H1pVU8djGvEHmYg8uamQ84AuyGtpsrXTF','HEAVENoP2qxoeuF8Dj2oT1GHEnu49U5mJYkdeC8BAX2o','5U3EU2ubXtK84QcRjWVmYt9RaDyA8gKxdUrPFXmZyaki'].every(id=>ecosystem.includes(id)), 'Free cross-launchpad discovery and source filter are deployed');
  for (const id of ['LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj','dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN','boop8hVGQGqehUK2iVEMEnMrL5RbjywRzHKBmBE7ry4','MoonCVVNZFSYkqNXP6bxHLPL6QQJiMagDL3qcqUQTrG','FfYek5vEz23cMkWsdJwG2oa6EphsvXSHrGpdALN4g6W1']) assert.ok(ecosystem.includes(id), 'Cross-launchpad program/config registry missing '+id);
  for (const method of ['initialize_v2','initialize_with_token_2022','initialize_virtual_pool_with_spl_token','migrate_meteora_damm','graduate','migrateFunds','create_token','token_mint','create_launch','create_standard_liquidity_pool','launch']) assert.ok(ecosystem.includes(method), 'Cross-launchpad event method missing '+method);
  assert.ok(freeStream.includes('6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P') && freeStream.includes('pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA') && freeStream.includes('cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG') && freeStream.includes('signers.has(row.owner)'), 'Free tape covers multiple launchpad/DEX programs and signer-only trade attribution');
  assert.ok(app.includes("'/networks/solana/tokens/multi/'") && app.includes('function applyGeckoToken') && app.includes('function flushDexBatch'), 'GeckoTerminal multi-token batch market enrichment is missing');
  assert.ok(wallet.includes('MAX_SIGNATURES=150') && wallet.includes('function rpcBatch') && walletIntel.includes('function analyse') && app.includes('window.POKOBOT_WALLET_INTEL?.observe(x)'),'Wallet evidence ledger and profile intelligence are deployed');
  assert.ok(historyClient.includes('/api/history/observe') && historyClient.includes('/api/history/trade') && historyClient.includes('/api/history/compare') && historyClient.includes('RESEARCH BASELINE'),'Historical token archive, wallet event ingestion and research cohort UI are deployed');
   assert.ok(app.includes('chart-unit-label\">SOL / TOKEN · CONFIRMED SWAPS') && app.includes('if(state.selected===mint){pushLiveChartTick(d,type);if(d.signature)loadObservedNetworkFee(mint,d.signature)}') && nativeChart.includes('function aggregate') && nativeChart.includes('SOL/token') && !html.includes('lightweight-charts@'), 'First-party on-chain chart is deployed without a chart-data API');
  assert.ok(html.includes('app.js?v=62')&&html.includes('pumpfun-experience.css?v=2')&&app.includes('function renderLiveAgent(t)')&&app.includes('DIAMOND-HANDS SCORE')&&app.includes('RUG-RISK INDEX')&&app.includes('loadObservedNetworkFee')&&app.includes('coinAgentLive'),'Unified live coin agent, diamond score, rug risk and confirmed transaction fee panel are deployed');
  assert.ok(html.includes('id="feedSort"') && ['newest','radar','liquidity','volume','momentum','risk'].every(x => html.includes('value="' + x + '"')), 'Profile-aware sortable feed controls are not deployed');
  assert.ok(html.includes('walletConnectBtn') && html.includes('executeSwapBtn') && html.includes('tradeRoute') && app.includes('api/trade-local') && app.includes('swap/v2/order') && app.includes('swap/v2/execute') && app.includes('api/trade-local') && app.includes('assertWalletSigner'), 'Pump.fun curve and Jupiter manual Phantom swap paths are deployed');
  for (const feature of ['wss://pumpportal.fun/api/data','new_pools?include=base_token,quote_token,dex','pollGeckoNewPoolsFallback','dexRetryAt','/networks/solana/new_pools','/networks/solana/tokens/multi/','getTokenLargestAccounts','4%+ account concentration detected']) {
    assert.ok(app.includes(feature), 'Deployed v62 application is missing: ' + feature);
  }
  return { status: response.status, htmlBytes: html.length, cssBytes: style.length + pumpStyle.length, appBytes: app.length, coreBytes: core.length, forensicsBytes: forensics.length, freeTradeScriptBytes: freeStream.length, mobileLayout: true, liveDiscovery: true, chartModule: true, concentrationCheck: true, automatedWatchtower: true, personalWalletForensics: true, historicalIntelligence: true };
});

await check('First-party native on-chain chart asset', async () => {
 const response=await request(BASE+'pokobot-native-chart.js?v=2');const body=await response.text();
 assert.equal(response.status,200);assert.ok(body.includes('function aggregate')&&body.includes('POKOBOT_NATIVE_CHART'));
 return {status:response.status,bytes:body.length,chartDataSource:'confirmed Solana RPC trade events',externalChartLibrary:false};
});
await check('GeckoTerminal multi-token market enrichment (up to 30 mints)', async () => {
  const mints = [WSOL, 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'];
  const body = await json('https://api.geckoterminal.com/api/v2/networks/solana/tokens/multi/' + mints.join(',') + '?include=top_pools', {
    headers: { Accept: 'application/json;version=20230203' }
  });
  assert.ok(Array.isArray(body.data), 'GeckoTerminal multi-token endpoint must return a data array');
  const found = body.data.filter(item => mints.includes(item.attributes?.address));
  assert.ok(found.length > 0, 'GeckoTerminal multi-token response returned no matching Solana token');
  assert.ok(found.some(item => item.attributes?.price_usd != null || item.attributes?.fdv_usd != null), 'Multi-token response lacks usable market statistics');
  return { requestedMints: mints.length, returnedTokens: body.data.length, matchingTokens: found.length };
}, false);

await check('DexScreener latest Solana token profiles and batched market enrichment', async () => {
  const profiles = await json('https://api.dexscreener.com/token-profiles/latest/v1');
  assert.ok(Array.isArray(profiles), 'DexScreener token profiles must return an array');
  const mints = [...new Set(profiles.filter(x => x?.chainId === 'solana').map(x => x.tokenAddress).filter(Boolean))].slice(0, 3);
  assert.ok(mints.length > 0, 'DexScreener returned no Solana token profiles');
  const pairs = await json('https://api.dexscreener.com/tokens/v1/solana/' + mints.join(','));
  assert.ok(Array.isArray(pairs), 'DexScreener batch lookup must return a pair array');
  const matched = pairs.filter(pair => mints.includes(pair.baseToken?.address));
  assert.ok(matched.length > 0, 'DexScreener batch lookup returned no matching base-token pairs');
  return { profiles: mints.length, matchedPairs: matched.length, batched: true };
});

let geckoPool = null;
await check('GeckoTerminal live Solana pool discovery', async () => {
  const body = await json('https://api.geckoterminal.com/api/v2/networks/solana/new_pools?include=base_token,quote_token,dex&page=1', {
    headers: { Accept: 'application/json;version=20230203' }
  });
  assert.ok(Array.isArray(body.data) && body.data.length > 0, 'No Solana pools returned');
  const pool = body.data.find(item => item.attributes?.address) || body.data[0];
  geckoPool = pool.attributes?.address || String(pool.id || '').replace(/^solana_/, '');
  assert.ok(geckoPool, 'Pool response lacks an address');
  return { pools: body.data.length, selectedPool: geckoPool, poolName: pool.attributes?.name ?? null };
}, false);

await check('Solana mainnet RPC health and blockhash', async () => {
  const endpoint = 'https://api.mainnet-beta.solana.com';
  const health = await json(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getHealth' })
  });
  assert.equal(health.result, 'ok', 'RPC getHealth did not return ok');
  const blockhash = await json(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'getLatestBlockhash', params: [{ commitment: 'confirmed' }] })
  });
  assert.ok(blockhash.result?.value?.blockhash, 'RPC did not return a recent blockhash');
  return { health: health.result, blockhashAvailable: true, contextSlot: blockhash.result.context?.slot ?? null };
});

await check('RugCheck live token report endpoint', async () => {
  const response = await request('https://api.rugcheck.xyz/v1/tokens/' + WSOL + '/report/summary', {
    headers: { Accept: 'application/json' }
  });
  if (response.status === 429 || response.status >= 500) throw new Error('RugCheck temporarily unavailable: HTTP ' + response.status);
  assert.ok(response.ok, 'RugCheck HTTP ' + response.status);
  const body = await response.json();
  assert.ok(body && typeof body === 'object', 'RugCheck returned no report object');
  return { status: response.status, fields: Object.keys(body).slice(0, 12) };
}, false);

console.log('\nPOKOBOT live-provider verification summary');
console.log(JSON.stringify(results, null, 2));
if (process.exitCode) {
  console.error('\nOne or more required live checks failed. This is provider/deployment evidence, not a simulated UI test.');
}
