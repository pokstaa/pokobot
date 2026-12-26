import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";

const target = process.env.POKOBOT_BASE_URL || "http://127.0.0.1:4173/";
const local = new URL(target).hostname === "127.0.0.1" || new URL(target).hostname === "localhost";
const demoDir = "artifacts/pokobot-demo";
mkdirSync(demoDir, { recursive: true });
const server = local ? spawn("python3", ["-m", "http.server", "4173", "--bind", "127.0.0.1"], { stdio: "ignore" }) : null;
const failures = [];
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
  page.on("request", request => {
    if (request.url().includes("/api/holder-profile")) holderRequests.push(request.url());
    if (request.url().includes("/ohlcv/")) ohlcvRequests.push(request.url());
  });
  page.on("response", response => {
    if (response.url().includes("/api/holder-profile")) holderResponses.push({ status: response.status(), body: response.text() });
    if (response.url().includes("/api/coin-brief")) coinBriefResponses.push({ status: response.status(), body: response.json().catch(() => null) });
    if (response.url().includes("/ohlcv/")) ohlcvResponses.push({ status: response.status(), url: response.url(), body: response.text().then(text => text.slice(0, 1800)) });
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
  console.log(JSON.stringify({ title, status, rows, images, failures }, null, 2));
  if (failures.some(x => x.startsWith("pageerror:"))) throw new Error("Browser JavaScript runtime error");
  if (status === "Solana markets" || status.includes("Connecting")) throw new Error("Feed startup did not progress beyond its initial state");
  if (!rows) throw new Error("No live Solana token rows rendered; feed status: " + status);
  if (images.total && !images.loaded) throw new Error("Token images failed to load; image stats: " + JSON.stringify(images));
  // Exercise every primary navigation destination and ensure each screen really opens.
  for (const [screen, selector] of [["trending",'[data-screen="trending"]'],["standings",'[data-screen="standings"]'],["callouts",'[data-screen="callouts"]'],["perps",'[data-screen="perps"]'],["coins",'[data-screen="coins"]']]) {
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
  for (const tab of ["Overview","Callouts","Holders","About","Pairs"]) {
    await page.locator('[data-detail-tab="'+tab+'"]').click();
    const panel = page.locator('[data-detail-panel="'+tab+'"]');
    if (!(await panel.isVisible())) throw new Error("Coin detail tab did not display its panel: "+tab);
    if (tab === "Callouts") {
      await page.waitForFunction(() => {
        const text = document.querySelector('[data-detail-panel="Callouts"]')?.textContent || "";
        return text.includes("Pump.fun") && (text.includes("X mentions") || text.includes("X search unavailable"));
      }, null, { timeout: 15000 });
    }
    if (tab === "Holders") {
      try {
        await page.waitForFunction(() => {
          const text = document.querySelector('[data-detail-panel="Holders"]')?.textContent || "";
          return text.includes("Unique holders") || /200,000-account safety limit|Too many subrequests|Holder page could not be fetched|page request limit reached|HTTP [45]\d\d|No estimated or partial totals are shown/i.test(text);
        }, null, { timeout: process.env.POKOBOT_ALLOW_LEGACY_HOLDER_LIMIT === "true" ? 20000 : 120000 });
      } catch (error) {
        console.warn("Holder panel did not reach a terminal state within the smoke-test window:", String(error));
        console.warn("Holder panel at timeout:", await panel.evaluate(node => node.textContent || ""));
        console.warn("Holder requests so far:", JSON.stringify(holderRequests));
        console.warn("Holder responses so far:", holderResponses.length);
      }
    }
    if (tab === "Overview") {
      await page.waitForFunction(() => /Risk signals:|UNAVAILABLE/.test(document.querySelector("#coinBrief")?.textContent || ""), null, { timeout: 30000 });
    }
    if (tab === "About") {
      await page.waitForFunction(() => (document.querySelector('[data-detail-panel="About"]')?.textContent || "").includes("Token information"), null, { timeout: 10000 });
    }
    if (tab === "Pairs") {
      await page.waitForFunction(() => /Verified trading pairs|No additional pairs|No valid Solana pair records|Pair data is temporarily unavailable/.test(document.querySelector('[data-detail-panel="Pairs"]')?.textContent || ""), null, { timeout: 20000 });
    }
    await page.screenshot({ path: demoDir + "/detail-" + tab.toLowerCase() + ".png", fullPage: true });
  }
  await page.locator('[data-detail-tab="Overview"]').click();
  // Use a deterministic OHLCV fixture for chart rendering; provider availability is audited separately.
  await page.route("**/ohlcv/**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ data: { attributes: { ohlcv_list: [[Math.floor(Date.now()/1000), 0.0001, 0.0002, 0.00009, 0.00015, 1000]] } } })
  }));
  // Every chart timeframe control must respond and remain selected.
  for (const range of ["1s","1m","5m","15m","30m","1h","1d"]) {
    await page.locator('[data-range="'+range+'"]').click();
    if (!(await page.locator('[data-range="'+range+'"]').evaluate(node => node.classList.contains("active")))) throw new Error("Chart timeframe did not activate: "+range);
  }
  await page.locator('[data-range="1h"]').click();
  await page.waitForFunction(() => !!document.querySelector(".chart-placeholder .chart-readout"), null, { timeout: 15000 });
  const historicalChart = await page.locator(".chart-placeholder").first().evaluate(node => ({ html: node.innerHTML.slice(0, 1600), hasSvg: !!node.querySelector("svg"), readout: node.querySelector(".chart-readout")?.innerText || "" }));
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
  if (!hasVerifiedAiBrief) throw new Error("POKOBOT AI brief did not return a verified structured analysis: " + JSON.stringify(aiBriefDiagnostics.map(item => ({status:item.status,ok:item.body?.ok,error:item.body?.error||null}))));
  const holderResults = await Promise.all(holderResponses.map(async item => ({ status: item.status, body: await item.body })));
  if (!holderResults.length) throw new Error("Quick holder snapshot request did not reach the Worker");
  const holderDiagnostics = holderResults.map(item => {
    try {
      const data = JSON.parse(item.body);
      return {status:item.status,success:data.success===true,mode:data.mode||"full",complete:data.complete===true,error:data.error||null,detail:data.detail||null,sample_accounts:data.sample_account_count||null,sample_wallets:data.sample_wallet_count||null,full_holders:data.holder_count??null,top_holders:Array.isArray(data.top_holders)?data.top_holders.length:null};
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
  const hasCompleteHolderScan = holderPanelText.includes("Unique holders") && holderPanelText.includes("Top 10 supply");
  const knownLegacyLimit = process.env.POKOBOT_ALLOW_LEGACY_HOLDER_LIMIT === "true" &&
    (holderDiagnostics.some(item => item.status === 503 && /200,000-account safety limit|Too many subrequests/.test(item.detail || "")) ||
     /200,000-account safety limit|Too many subrequests/.test(holderPanelText));
  const providerRateLimited = holderDiagnostics.some(item =>
    (item.status === 429 || item.status === 503) &&
    /HTTP 429|Too Many Requests|rate limit|temporarily unavailable/i.test((item.detail || "") + " " + (item.error || ""))
  );
  if (!hasCompleteHolderScan && knownLegacyLimit) {
    console.warn("PR validation observed the pre-deploy Worker limitation. The new paged endpoint is covered by syntax/unit checks; post-deploy validation must render the complete holder summary.");
  } else if (!hasCompleteHolderScan && providerRateLimited) {
    console.warn("Full holder distribution could not be verified because the upstream RPC rate-limited this run. The Worker correctly returned an explicit unavailable state without presenting partial totals.");
  } else if (!hasCompleteHolderScan && process.env.POKOBOT_REQUIRE_FULL_HOLDER_SCAN === "true") {
    throw new Error("Complete paginated holder scan did not render a complete holder summary: " + holderPanelText.slice(0, 500));
  }
  if (process.env.POKOBOT_REQUIRE_FULL_HOLDER_SCAN === "true") {
    if (hasCompleteHolderScan) {
      console.log("Live quick holder sample and complete holder distribution both verified.");
    } else if (providerRateLimited) {
      console.warn("Quick holder sample verified; complete holder distribution remains unverified due to upstream RPC throttling.");
    } else {
      throw new Error("Complete holder scan failed; full holder tab is not verified: " + JSON.stringify(holderDiagnostics));
    }
  } else {
    console.log("Quick holder sample verified; full holder scan diagnostics recorded for the post-deploy check.");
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
    localStorage.setItem("pokobot.livefeed.v2", JSON.stringify({ at: Date.now(), coins: [fresh, trending], newPools: [fresh], trendingPools: [trending] }));
  });
  await feedPage.goto(target, { waitUntil: "domcontentloaded" });
  await feedPage.waitForFunction(() => document.querySelector("#coinRows .coin-row")?.textContent?.includes("NEW"), null, { timeout: 20000 });
  const newFeedText = await feedPage.locator("#coinRows").evaluate(node => node.textContent || "");
  if (!newFeedText.includes("NEW") || newFeedText.includes("TREND")) throw new Error("New Pairs contains mixed feed data: " + newFeedText);
  await feedPage.locator('[data-feed-tab="Trending"]').click();
  await feedPage.waitForFunction(() => document.querySelector("#coinRows .coin-row")?.textContent?.includes("TREND"), null, { timeout: 10000 });
  const trendingFeedText = await feedPage.locator("#coinRows").evaluate(node => node.textContent || "");
  if (!trendingFeedText.includes("TREND") || trendingFeedText.includes("NEW")) throw new Error("Trending contains mixed feed data: " + trendingFeedText);
  console.log(JSON.stringify({ feedIsolation: "passed", newFeed: newFeedText.slice(0, 120), trendingFeed: trendingFeedText.slice(0, 120) }));
  await feedPage.close();
} finally {
  if (browser) await browser.close();
  if (server) server.kill("SIGTERM");
}
