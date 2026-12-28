import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";

const target = process.env.POKOBOT_BASE_URL || "http://127.0.0.1:4173/";
const local = new URL(target).hostname === "127.0.0.1" || new URL(target).hostname === "localhost";
const demoDir = "artifacts/pokobot-demo";
mkdirSync(demoDir, { recursive: true });
const server = local ? spawn("python3", ["-m", "http.server", "4173", "--bind", "127.0.0.1"], { stdio: "ignore" }) : null;
const failures = [];
const pairProbeUrl = "https://pokobot-intel.calebpoko12.workers.dev/token-pairs/v1/solana/So11111111111111111111111111111111111111112";
const pairProbeResponse = await fetch(pairProbeUrl, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
const pairProbeBody = await pairProbeResponse.json().catch(() => null);
let pairProviderDegraded = false;
if (pairProbeResponse.ok) {
  if (!Array.isArray(pairProbeBody)) throw new Error("Live token-pairs Worker returned a non-array success response.");
  if (pairProbeBody.length === 0) console.log("Live token-pairs Worker route returned a valid empty result for wrapped SOL.");
  else console.log("Live token-pairs endpoint verified against wrapped SOL:", pairProbeBody.length, "Solana pair records.");
} else if (pairProbeResponse.status === 502 && pairProbeBody?.ok === false && typeof pairProbeBody.error === "string") {
  pairProviderDegraded = true;
  console.warn("Live token-pairs route is deployed, but DexScreener is temporarily unavailable:", pairProbeBody.error);
} else {
  throw new Error("Live token-pairs Worker route returned unexpected HTTP " + pairProbeResponse.status + ": " + JSON.stringify(pairProbeBody).slice(0, 300));
}
const workerBase = "https://pokobot-intel.calebpoko12.workers.dev";
const feedProbeResponse = await fetch(workerBase + "/api/market-feed", { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
const feedProbeBody = await feedProbeResponse.json().catch(() => null);
if (feedProbeResponse.ok && feedProbeBody?.ok === true) {
  const candidate = [...(feedProbeBody.trending || []), ...(feedProbeBody.newPairs || [])].find(item => typeof item?.pool === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(item.pool));
  if (candidate) {
    const candleUrl = workerBase + "/api/ohlcv?pool=" + encodeURIComponent(candidate.pool) + "&timeframe=minute&aggregate=1";
    const candleResponse = await fetch(candleUrl, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
    const candleBody = await candleResponse.json().catch(() => null);
    if (candleResponse.ok && candleBody?.ok === true && Array.isArray(candleBody.data?.attributes?.ohlcv_list)) {
      const repeatResponse = await fetch(candleUrl, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
      const repeatBody = await repeatResponse.json().catch(() => null);
      console.log("Live Worker OHLCV route verified:", candleBody.data.attributes.ohlcv_list.length, "candles; repeat cache flag:", repeatBody?.cached === true);
    } else if ([404, 429, 503].includes(candleResponse.status) && candleBody?.source === "GeckoTerminal") {
      console.warn("Live Worker OHLCV route is present; GeckoTerminal candle data is currently unavailable for the selected pool:", candleResponse.status, candleBody.error);
    } else {
      throw new Error("Live Worker OHLCV route returned an unexpected response: HTTP " + candleResponse.status + " " + JSON.stringify(candleBody).slice(0, 300));
    }
  } else {
    console.warn("Market-feed Worker route is live, but no pool address was available for the OHLCV probe.");
  }
} else if ([429, 503].includes(feedProbeResponse.status) && feedProbeBody?.source === "GeckoTerminal") {
  console.warn("Market-feed Worker route is present; GeckoTerminal feed provider is temporarily unavailable:", feedProbeResponse.status);
} else {
  throw new Error("Live Worker market-feed route failed: HTTP " + feedProbeResponse.status + " " + JSON.stringify(feedProbeBody).slice(0, 300));
}
let browser;
try {
  if (server) await new Promise(resolve => setTimeout(resolve, 800));
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  let shrineSocketOpened = false;
  let shrineOhlcvRequestSent = false;
  let shrineFramesReceived = 0;
  const shrineFrames = [];
  page.on("websocket", socket => {
    if (socket.url().includes("/api/shrine-stream/socket.io/")) {
      shrineSocketOpened = true;
      socket.on("framesent", frame => { if (String(frame.payload || "").includes("subscribe_ohlcv")) shrineOhlcvRequestSent = true; });
      socket.on("framereceived", frame => { shrineFramesReceived++; shrineFrames.push(String(frame.payload || "")); });
    }
  });
  const holderResponses = [];
  const coinBriefResponses = [];
  const holderRequests = [];
  const ohlcvResponses = [];
  const ohlcvRequests = [];
  const tokenImageResponses = [];
  let pairLookupFallback = false;
  page.on("request", request => {
    if (request.url().includes("/api/holder-profile")) holderRequests.push(request.url());
    if (request.url().includes("/ohlcv/")) ohlcvRequests.push(request.url());
  });
  page.on("response", response => {
    if (response.url().includes("/api/token-image")) tokenImageResponses.push({ status: response.status(), source: response.headers()["x-pokobot-image"] || "header-unavailable" });
    if (response.url().includes("/api/holder-profile")) holderResponses.push({ status: response.status(), body: response.text().catch(error => "Response body unavailable: " + String(error?.message || error)) });
    if (response.url().includes("/api/coin-brief")) coinBriefResponses.push({ status: response.status(), body: response.json().catch(() => null) });
    if (response.url().includes("/ohlcv/")) ohlcvResponses.push({ status: response.status(), url: response.url(), body: response.text().then(text => text.slice(0, 1800)).catch(error => "Response body unavailable: " + String(error?.message || error)) });
  });
  page.on("pageerror", error => failures.push("pageerror: " + (error.stack || error.message)));
  page.on("requestfailed", request => failures.push("requestfailed: " + request.url() + " · " + (request.failure()?.errorText || "unknown")));
  await page.goto(target, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => {
    const status = document.querySelector("#marketStatus")?.textContent || "";
    return status && status !== "Solana markets";
  }, null, { timeout: 45000 }).catch(() => {});
  await page.waitForTimeout(3000);
  const status = (await page.locator("#marketStatus").innerText()).trim();
  const rows = await page.locator("#coinRows .coin-row").count();
  const images = await page.locator("#coinRows img[data-token-image]").evaluateAll(nodes => ({
    total: nodes.length,
    loaded: nodes.filter(img => img.complete && img.naturalWidth > 0).length,
    unresolved: nodes.filter(img => img.complete && img.naturalWidth === 0).length
  }));
  const title = await page.title();
  console.log(JSON.stringify({ title, status, rows, images, tokenImageResponses, imageSourceCounts: { upstream: tokenImageResponses.filter(x => x.source === "upstream").length, fallback: tokenImageResponses.filter(x => x.source === "fallback").length }, failures }, null, 2));
  const upstreamImageCount = tokenImageResponses.filter(x => x.status === 200 && x.source === "upstream").length;
  const imageProxyIssues = tokenImageResponses.some(x => x.status !== 200);
  const noUpstreamImages = upstreamImageCount === 0;
  if (imageProxyIssues || noUpstreamImages) console.warn("TOKEN IMAGES NOT VERIFIED: HTTP errors or initials-only fallback detected; loaded SVG placeholders are not real token pictures.");
  if (failures.some(x => x.startsWith("pageerror:"))) throw new Error("Browser JavaScript runtime error");
  if (status === "Solana markets" || status.includes("Connecting")) throw new Error("Feed startup did not progress beyond its initial state");
  if (!rows) throw new Error("No live Solana token rows rendered; feed status: " + status);
  if (images.total && !images.loaded) throw new Error("Token images failed to load; image stats: " + JSON.stringify(images));
  // Exercise every primary navigation destination and ensure each screen really opens.
  for (const [screen, selector] of [["trending",'[data-screen="trending"]'],["standings",'[data-screen="standings"]'],["perps",'[data-screen="perps"]'],["coins",'[data-screen="coins"]']]) {
    await page.locator(selector + ":visible").first().click();
    await page.waitForFunction(id => document.querySelector("#"+id+"Screen")?.classList.contains("active"), screen, { timeout: 5000 });
    if (screen === "perps") {
      await page.waitForFunction(() => {
        const status = document.querySelector("#perpsStatus")?.textContent || "";
        const rows = document.querySelector("#perpsMarketRows")?.textContent || "";
        return rows.includes("-PERP") || /unavailable|HTTP [45]\d\d/i.test(status);
      }, null, { timeout: 20000 });
      const hasLiveMarket = await page.locator("#perpsMarketRows .perps-market-head span").count() > 0;
      if (process.env.POKOBOT_REQUIRE_PERPS_DATA === "true" && !hasLiveMarket) {
        throw new Error("Jupiter Perps API returned no verified live market cards: " + await page.locator("#perpsStatus").innerText());
      }
    } else if (screen === "trending") {
      await page.waitForFunction(() => document.querySelectorAll("#trendingRows .coin-row").length > 0, null, { timeout: 20000 });
    } else if (screen === "standings") {
      await page.waitForFunction(() => document.querySelectorAll("#standingsRows .coin-row").length > 0, null, { timeout: 20000 });
    } else if (screen === "callouts") {
      await page.waitForFunction(() => /Callouts provider status|Callout service unavailable/.test(document.querySelector("#calloutsRows")?.textContent || ""), null, { timeout: 15000 });
    } else if (screen === "coins") {
      await page.waitForFunction(() => document.querySelectorAll("#coinRows .coin-row").length > 0, null, { timeout: 20000 });
    }
    await page.screenshot({ path: demoDir + "/" + screen + ".png", fullPage: true });
  }
  // Exercise every live discovery and standings ranking filter.
  for (const [scope, labels, host] of [["trending",["Trending","New","Movers","Most holders"],"#trendingRows"],["standings",["Movers","Trending","Most holders","New"],"#standingsRows"]]) {
    await page.locator('[data-screen="'+(scope==="trending"?"trending":"standings")+'"]').last().click();
    for (const label of labels) {
      await page.locator('[data-sort-scope="'+scope+'"] [data-local-sort="'+label+'"]').click();
      if (!(await page.locator('[data-sort-scope="'+scope+'"] [data-local-sort="'+label+'"]').evaluate(node => node.classList.contains("active")))) throw new Error(scope+" sort tab did not activate: "+label);
      if (!(await page.locator(host+" .coin-row").count())) throw new Error(scope+" sort tab returned no live rows: "+label);
    }
  }
  await page.locator('[data-screen="coins"]').last().click();
  // Exercise every live coin-feed filter.
  for (const label of ["New","Trending","Movers","Most holders","Recently launched"]) {
    await page.locator('[data-feed-tab="'+label+'"]').click();
    if (!(await page.locator('[data-feed-tab="'+label+'"]').evaluate(node => node.classList.contains("active")))) throw new Error("Coin feed tab did not activate: "+label);
    if (!(await page.locator("#coinRows .coin-row").count())) throw new Error("Coin feed tab returned no live rows: "+label);
  }
  await page.locator("#coinRows .coin-row").first().click();
  await page.waitForFunction(() => document.querySelector("#detailScreen")?.classList.contains("active"), null, { timeout: 12000 });
  const detailTitle = (await page.locator("#detailTitle").innerText()).trim();
  if (!detailTitle) throw new Error("Coin detail page did not render a token title");
  // Every coin-detail tab must switch to its corresponding panel.
  for (const tab of ["Holders","About","Intel","Pairs"]) {
    await page.locator('[data-detail-tab="'+tab+'"]').click();
    const panel = page.locator('[data-detail-panel="'+tab+'"]');
    if (!(await panel.isVisible())) throw new Error("Coin detail tab did not display its panel: "+tab);
    if (tab === "Holders") {
      try {
        await page.waitForFunction(() => {
          const text = document.querySelector('[data-detail-panel="Holders"]')?.textContent || "";
          return text.includes("Unique holders") || text.includes("Largest accounts") || /200,000-account safety limit|Too many subrequests|Holder page could not be fetched|page request limit reached|HTTP [45]\d\d|No estimated or partial totals are shown|not a complete holder count/i.test(text);
        }, null, { timeout: process.env.POKOBOT_ALLOW_LEGACY_HOLDER_LIMIT === "true" ? 20000 : 120000 });
      } catch (error) {
        const panelText = await panel.evaluate(node => node.textContent || "");
        const holderResponseDetails = await Promise.all(holderResponses.map(async item => ({
          status: item.status,
          body: String(await item.body || "").slice(0, 1200)
        })));
        console.error("Holder panel failed to reach a verified terminal state:", JSON.stringify({
          error: String(error),
          panel: panelText.slice(0, 1000),
          requests: holderRequests,
          responses: holderResponseDetails
        }));
        throw new Error("Holder panel did not reach a verified success or explicit unavailable state; the tab is not considered tested.");
      }
      const fullScan = page.locator('[data-holder-scan="full"]');
      if (await fullScan.count()) {
        await fullScan.click();
        await page.waitForFunction(() => {
          const text = document.querySelector('[data-detail-panel="Holders"]')?.textContent || "";
          if (text.includes("Unique holders")) return true;
          if (text.includes("Scanning complete on-chain holders")) return false;
          return /safety limit|Too many subrequests|Holder page could not be fetched|page request limit reached|Token supply unavailable|Holder page unavailable/i.test(text);
        }, null, { timeout: 180000 });
      }
      const fundingButton = page.locator('[data-detail-panel="Holders"] [data-wallet-funding]').first();
      if (await fundingButton.count()) {
        await fundingButton.click();
        await page.waitForFunction(() => {
          const text = document.querySelector('#walletFundingEvidence')?.textContent || "";
          return /Funding path|Funding trace unavailable|No funding-path fields returned/.test(text);
        }, null, { timeout: 20000 });
        const fundingText = await page.locator('#walletFundingEvidence').innerText();
        console.log("Wallet funding intelligence terminal state:", fundingText.slice(0,500));
      } else {
        throw new Error("Holder rows did not expose the on-demand wallet funding intelligence control.");
      }
    }
    if (tab === "Intel") {
      await page.waitForFunction(() => /Risk signals:|UNAVAILABLE/.test(document.querySelector("#coinBrief")?.textContent || ""), null, { timeout: 30000 });
    }
    if (tab === "About") {
      await page.waitForFunction(() => (document.querySelector('[data-detail-panel="About"]')?.textContent || "").includes("Token information"), null, { timeout: 10000 });
    }
    if (tab === "Pairs") {
      try {
        await page.waitForFunction(() => /Verified trading pairs|No additional pairs|No valid Solana pair records|Pair data is temporarily unavailable|Additional pair lookup unavailable/.test(document.querySelector('[data-detail-panel="Pairs"]')?.textContent || ""), null, { timeout: 20000 });
      } catch (error) {
        const panelText = await page.locator('[data-detail-panel="Pairs"]').evaluate(node => node.textContent || "");
        throw new Error("Pairs tab did not reach a verified success or unavailable state: " + JSON.stringify({error:String(error),panel:panelText.slice(0,1000),requests:holderRequests}));
      }
      const pairsText = await page.locator('[data-detail-panel="Pairs"]').evaluate(node => node.textContent || "");
      if (pairsText.includes("Additional pair lookup unavailable")) { pairLookupFallback = true; console.warn("Pairs tab reached its explicit primary-pool fallback; additional pairs are NOT live-verified:", pairsText.slice(0,240)); }
    }
    await page.screenshot({ path: demoDir + "/detail-" + tab.toLowerCase() + ".png", fullPage: true });
  }
  await page.locator('[data-detail-tab="Intel"]').click();
  // Use a deterministic OHLCV fixture for chart rendering; provider availability is audited separately.
  // The production chart now tries mint-keyed PumpData HTTP candles first.\n  // Return an empty provider result here so this test deterministically exercises the GeckoTerminal fallback below.\n  await page.route("**/api/free/pumpdata/candles**", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, data: { candles: [] } }) }));\n  await page.route("**/ohlcv**", route => {
    const url = route.request().url();
    // Force the known fresh-pool edge case: no hourly aggregate yet, but
    // minute candles are available. The UI must fall back and label it.
    if (/timeframe=hour|\/ohlcv\/hour/.test(url)) return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ errors: [{ status: "404", title: "Not Found" }] }) });
    const now = Math.floor(Date.now()/1000);
    const candles = [0,1,2,3].map(i => [now - (3-i)*60, 0.0001, 0.0002, 0.00009, 0.00015, 1000]);
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { attributes: { ohlcv_list: candles } } })
    });
  });
  await page.locator('[data-range="1h"]').click();
  await page.waitForFunction(() => (document.querySelector(".chart-placeholder .chart-readout")?.textContent || "").includes("1h view · 1m fallback"), null, { timeout: 12000 });
  console.log("Fresh-pool hourly fallback verified:", await page.locator(".chart-placeholder .chart-readout").first().innerText());
  // Every chart timeframe control must respond and remain selected.
  for (const range of ["1s","1m","5m","15m","30m","1h","1d"]) {
    await page.locator('[data-range="'+range+'"]').click();
    if (!(await page.locator('[data-range="'+range+'"]').evaluate(node => node.classList.contains("active")))) throw new Error("Chart timeframe did not activate: "+range);
  }
  await page.locator('[data-range="1h"]').click();
  await page.waitForFunction(() => !!document.querySelector(".chart-placeholder .chart-readout"), null, { timeout: 15000 });
  const historicalChart = await page.locator(".chart-placeholder").first().evaluate(node => ({ html: node.innerHTML.slice(0, 1600), hasSvg: !!node.querySelector("svg"), readout: node.querySelector(".chart-readout")?.textContent || "" }));
  console.log(JSON.stringify({ historicalRange: "1h", historicalChart, ohlcvRequests, ohlcvResponses: await Promise.all(ohlcvResponses.map(async item => ({ status: item.status, url: item.url, body: await item.body }))) }, null, 2));
  if (!historicalChart.hasSvg || !/\d+ candles/.test(historicalChart.readout)) throw new Error("Historical 1h chart rendered no SVG/readout candle count; inspect GeckoTerminal request/response diagnostics above");
  await page.screenshot({ path: demoDir + "/detail-overview.png", fullPage: true });
  await page.locator('[data-range="1s"]').click();
  await page.waitForTimeout(16000);
  console.log(JSON.stringify({ mobileViewport: "390x844", detailTitle, shrineSocketOpened, shrineFramesReceived, shrineFrames: shrineFrames.slice(0, 8), holderRequests, holderResponses, failures: failures.slice(-30) }, null, 2));
  if (!shrineSocketOpened) throw new Error("POKOBOT did not open the shared Shrine market WebSocket");
  if (!shrineOhlcvRequestSent) throw new Error("The selected-token 1-second chart did not subscribe over the shared market socket");
  const shrineAck = shrineFrames.find(frame => frame.startsWith("43")) || "";
  const shrineHasCandles = shrineFrames.some(frame => frame.includes('"ohlcv"'));
  const shrineFreeLimit = shrineFrames.some(frame => frame.includes('"limit_exceeded"') && frame.includes('"plan":"free"'));
  const shrineSubscribed = shrineFrames.some(frame => frame.includes('"ok":true') && frame.includes('"room":"ohlcv:'));
  const shrineSocketRejected = shrineFrames.some(frame => frame.startsWith("44") && frame.includes('"limit_exceeded"') && frame.includes('"plan":"free"'));
  if (shrineFramesReceived < 2 || (!shrineAck && !shrineSocketRejected) || (!shrineHasCandles && !shrineFreeLimit && !shrineSubscribed && !shrineSocketRejected)) throw new Error("Shrine did not acknowledge a live OHLCV subscription or return a documented Free-plan socket limit: " + JSON.stringify(shrineFrames));
  if (shrineFreeLimit || shrineSocketRejected) console.warn("Shrine relay is responding, but the Free-plan shared socket quota is occupied. This is recorded as provider capacity, not a successful live-candle test.");
  else if (shrineSubscribed && !shrineHasCandles) console.warn("Shrine subscription is healthy; no initial candle update was available for this pool during the smoke-test window.");
  const aiBriefDiagnostics = await Promise.all(coinBriefResponses.map(async item => ({ status: item.status, body: await item.body })));
  console.log("AI brief diagnostics:", JSON.stringify(aiBriefDiagnostics.map(item => ({status:item.status,ok:item.body?.ok===true,model:item.body?.model||null,riskLevel:item.body?.ai?.riskLevel||null,confidence:item.body?.ai?.confidence||null,error:item.body?.error||null}))));
  const hasVerifiedAiBrief = aiBriefDiagnostics.some(item => item.status === 200 && item.body?.ok === true && typeof item.body.ai?.summary === "string" && item.body.ai.summary.length > 0);
  if (!hasVerifiedAiBrief) {
    const diagnostic = JSON.stringify(aiBriefDiagnostics.map(item => ({status:item.status,ok:item.body?.ok,error:item.body?.error||null})));
    if (process.env.POKOBOT_REQUIRE_AI_BRIEF === "true") {
      throw new Error("POKOBOT AI brief did not return a verified structured analysis: " + diagnostic);
    }
    console.warn("AI brief provider is degraded; the UI must show its explicit unavailable state. This PR run does not count AI as live-verified: " + diagnostic);
  }
  const holderResults = await Promise.all(holderResponses.map(async item => ({ status: item.status, body: await item.body })));
  if (!holderResults.length) throw new Error("Quick holder snapshot request did not reach the Worker");
  const holderDiagnostics = holderResults.map(item => {
    try {
      const data = JSON.parse(item.body);
      return {status:item.status,success:data.success===true,mode:data.mode||(data.done!==undefined?"page":"full"),complete:data.complete===true,done:data.done===true,error:data.error||null,detail:data.detail||null,sample_accounts:data.sample_account_count??null,sample_wallets:data.sample_wallet_count??null,account_count:data.account_count??null,page_holders:Array.isArray(data.holders)?data.holders.length:null,full_holders:data.holder_count??null,program_index:data.program_index??null,decimals:data.decimals??null,next_cursor:!!data.next_cursor,top_holders:Array.isArray(data.top_holders)?data.top_holders.length:null,supply_amount:data.supply_amount??null,top10_percent:data.top10_percent??data.sample_top10_percent??null};
    } catch { return {status:item.status,body:"non-JSON response"}; }
  });
  console.log("Holder endpoint diagnostics:", JSON.stringify(holderDiagnostics));
  const hasRealHolderSample = holderResults.some(item => {
    if (item.status !== 200) return false;
    try {
      const data = JSON.parse(item.body);
      return (data.success === true && (
        (Array.isArray(data.sample_holders) && data.sample_holders.length > 0 && data.sample_account_count > 0) ||
        (Array.isArray(data.holders) && data.holders.length > 0 && data.account_count > 0)
      ));
    } catch { return false; }
  });
  if (!hasRealHolderSample) throw new Error("Live holder endpoint returned no verified non-empty on-chain sample or page: " + JSON.stringify(holderDiagnostics));
  const holderPanelText = await page.locator('[data-detail-panel="Holders"]').evaluate(node => node.textContent || "");
  const holderPagePayloads = holderResults.filter(item => item.status === 200).map(item => {
    try { return JSON.parse(item.body); } catch { return null; }
  }).filter(data => data && data.success === true && data.program_index !== undefined);
  const hasPageStartEvidence = holderPagePayloads.some(data =>
    typeof data.supply_amount === "string" && /^\d+$/.test(data.supply_amount) &&
    Number.isInteger(data.decimals)
  );
  const hasFinalPageEvidence = holderPagePayloads.some(data =>
    data.done === true && Number(data.account_count) > 0
  );
  const hasCompletePageEvidence = hasPageStartEvidence && hasFinalPageEvidence;
  const hasCompleteHolderScan = holderPanelText.includes("Unique holders") &&
    holderPanelText.includes("Top 10 supply") && hasCompletePageEvidence;
  if (!hasCompleteHolderScan && process.env.POKOBOT_REQUIRE_FULL_HOLDER_SCAN === "true") {
    throw new Error("Full holder scan is NOT verified. A rendered summary alone is insufficient: require a successful final paginated RPC page plus complete holder totals. " +
      JSON.stringify({panel:holderPanelText.slice(0,700),pageEvidence:hasCompletePageEvidence,diagnostics:holderDiagnostics}));
  }
  if (process.env.POKOBOT_REQUIRE_FULL_HOLDER_SCAN === "true" && hasCompleteHolderScan) {
    console.log("Verified complete holder scan: final page reached, on-chain supply and account count present, and holder summary rendered.");
  } else if (hasCompleteHolderScan) {
    console.log("Complete holder scan verified with final-page evidence.");
  } else {
    console.warn("Quick holder sample verified; complete holder scan is explicitly UNVERIFIED.");
  }

  // Validate desktop and landscape layouts after the mobile interaction pass.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(300);
  const desktopLayout = await page.evaluate(() => ({
    viewport: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    detailActive: document.querySelector("#detailScreen")?.classList.contains("active") === true,
    visibleRows: document.querySelectorAll("#detailScreen .coin-row").length
  }));
  if (desktopLayout.documentWidth > desktopLayout.viewport + 2 || !desktopLayout.detailActive) {
    throw new Error("Desktop detail layout failed: " + JSON.stringify(desktopLayout));
  }
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(300);
  const landscapeLayout = await page.evaluate(() => ({
    viewport: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    detailActive: document.querySelector("#detailScreen")?.classList.contains("active") === true
  }));
  if (landscapeLayout.documentWidth > landscapeLayout.viewport + 2 || !landscapeLayout.detailActive) {
    throw new Error("Landscape detail layout failed: " + JSON.stringify(landscapeLayout));
  }
  console.log("Responsive layouts verified:", JSON.stringify({ desktopLayout, landscapeLayout }));
  // Deterministic regression: New and Trending must remain isolated.
  const feedPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const makePool = (mint, pool, symbol, created) => ({
    id: "solana_" + pool, type: "pool",
    attributes: { address: pool, name: symbol + " / SOL", pool_created_at: created, reserve_in_usd: "25000", base_token_price_usd: "0.0001", volume_usd: { h24: "1200" }, price_change_percentage: { h24: "8" }, transactions: { h24: { buys: 12, sells: 3 } } },
    relationships: { base_token: { data: { id: "solana_" + mint, type: "token" } } }
  });
  const newMint = "NewPairMint111111111111111111111111111111111";
  const trendingMint = "TrendingMint1111111111111111111111111111111";
  const newPool = makePool(newMint, "NewPool1111111111111111111111111111111111", "NEW", new Date().toISOString());
  const trendingPool = makePool(trendingMint, "TrendingPool111111111111111111111111111111", "TREND", new Date(Date.now() - 86400000).toISOString());
  const token = (mint, name, symbol) => ({ id: "solana_" + mint, type: "token", attributes: { address: mint, name, symbol, image_url: null } });
  await feedPage.route("**/networks/solana/new_pools*", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: [newPool], included: [token(newMint, "New Feed Coin", "NEW")] }) }));
  await feedPage.route("**/networks/solana/trending_pools*", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: [trendingPool], included: [token(trendingMint, "Trending Feed Coin", "TREND")] }) }));
  await feedPage.route("**/tokens/v1/solana/**", route => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await feedPage.addInitScript(() => {
    const created = new Date().toISOString();
    const fresh = { mint: "NewPairMint111111111111111111111111111111111", name: "New Feed Coin", symbol: "NEW", created, price: 0.0001, liquidity: 25000, volume: 1200, change: 8, marketCap: 100000, fdv: 100000, txns: { buys: 12, sells: 3 }, image: null, pool: "NewPool1111111111111111111111111111111111" };
    const trending = { mint: "TrendingMint1111111111111111111111111111111", name: "Trending Feed Coin", symbol: "TREND", created: new Date(Date.now() - 86400000).toISOString(), price: 0.0002, liquidity: 50000, volume: 5000, change: 15, marketCap: 200000, fdv: 200000, txns: { buys: 25, sells: 4 }, image: null, pool: "TrendingPool111111111111111111111111111111" };
    const migrated = { mint: "MigratedPairMint111111111111111111111111111111", name: "Migrated Feed Coin", symbol: "MIGRATED", created: new Date(Date.now() - 3600000).toISOString(), price: 0.0003, liquidity: 75000, volume: 8000, change: 20, marketCap: 300000, fdv: 300000, txns: { buys: 30, sells: 5 }, image: null, pool: "MigratedPool11111111111111111111111111111111", migrationPool: "MigratedPool11111111111111111111111111111111", migrated: true, source: "PumpData migration" };
    localStorage.setItem("pokobot.livefeed.v2", JSON.stringify({ at: Date.now(), coins: [fresh, trending, migrated], newPools: [fresh], trendingPools: [trending], migratedPools: [migrated] }));
  });
  await feedPage.goto(target, { waitUntil: "domcontentloaded" });
  await feedPage.waitForFunction(() => document.querySelector("#coinRows .coin-row")?.textContent?.includes("NEW"), null, { timeout: 20000 });
  const newFeedText = await feedPage.locator("#coinRows").evaluate(node => node.textContent || "");
  if (!newFeedText.includes("NEW") || newFeedText.includes("TREND")) throw new Error("New Pairs contains mixed feed data: " + newFeedText);
  await feedPage.locator('[data-feed-tab="Trending"]').click();
  await feedPage.waitForFunction(() => document.querySelector("#coinRows .coin-row")?.textContent?.includes("TREND"), null, { timeout: 10000 });
  const trendingFeedText = await feedPage.locator("#coinRows").evaluate(node => node.textContent || "");
  if (!trendingFeedText.includes("TREND") || trendingFeedText.includes("NEW")) throw new Error("Trending contains mixed feed data: " + trendingFeedText);
  await feedPage.locator('[data-feed-tab="Migrated"]').click();
  await feedPage.waitForFunction(() => document.querySelector("#coinRows .coin-row")?.textContent?.includes("MIGRATED"), null, { timeout: 10000 });
  const migratedFeedText = await feedPage.locator("#coinRows").evaluate(node => node.textContent || "");
  if (!migratedFeedText.includes("MIGRATED") || migratedFeedText.includes("TREND")) throw new Error("Migrated feed contains mixed feed data: " + migratedFeedText);
  await feedPage.locator('[data-feed-tab="New"]').click();
  await feedPage.locator('#coinRows .coin-row [data-watch]').first().click();
  await feedPage.locator('[data-feed-tab="Watch"]').click();
  await feedPage.waitForFunction(() => document.querySelector("#coinRows .coin-row")?.textContent?.includes("NEW"), null, { timeout: 10000 });
  await feedPage.locator('#coinRows .coin-row [data-watch]').first().click();
  await feedPage.waitForFunction(() => document.querySelector("#coinRows .empty-note")?.textContent?.includes("No saved coins yet"), null, { timeout: 10000 });
  console.log(JSON.stringify({ feedIsolation: "passed", migratedFeed: migratedFeedText.slice(0, 120), savedAndUnsave: "passed", newFeed: newFeedText.slice(0, 120), trendingFeed: trendingFeedText.slice(0, 120) }));
  await feedPage.close();
  const productionBlockers = [];
  if (imageProxyIssues || noUpstreamImages) productionBlockers.push("Real token images remain unverified: the live image proxy must return upstream image responses, not HTTP errors or SVG initials.");
  if (pairLookupFallback) console.log("Selected new token has no additional DexScreener pair records; primary-pool fallback is the expected safe state. The separate wrapped-SOL probe verified the Worker token-pairs endpoint.");
  if (productionBlockers.length) throw new Error("POKOBOT production-readiness blockers: " + productionBlockers.join(" | "));
} finally {
  if (browser) await browser.close();
  if (server) server.kill("SIGTERM");
}
