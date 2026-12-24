import { chromium } from "playwright";
import { spawn } from "node:child_process";

const target = process.env.POKOBOT_BASE_URL || "http://127.0.0.1:4173/";
const local = new URL(target).hostname === "127.0.0.1" || new URL(target).hostname === "localhost";
const server = local ? spawn("python3", ["-m", "http.server", "4173", "--bind", "127.0.0.1"], { stdio: "ignore" }) : null;
const failures = [];
let browser;
try {
  if (server) await new Promise(resolve => setTimeout(resolve, 800));
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  let shrineSocketOpened = false;
  let shrineFramesReceived = 0;
  const shrineFrames = [];
  page.on("websocket", socket => {
    if (socket.url().includes("/api/shrine-stream/socket.io/")) {
      shrineSocketOpened = true;
      socket.on("framereceived", frame => { shrineFramesReceived++; shrineFrames.push(String(frame.payload || "")); });
    }
  });
  const holderResponses = [];
  const holderRequests = [];
  page.on("request", request => {
    if (request.url().includes("/api/holder-profile")) holderRequests.push(request.url());
  });
  page.on("response", response => {
    if (response.url().includes("/api/holder-profile")) holderResponses.push({ status: response.status(), body: response.text().then(text => text.slice(0, 700)) });
  });
  await page.addInitScript(() => {
    window.confirm = () => true;
    window.solana = {
      isPhantom: true,
      publicKey: null,
      async connect() { this.publicKey = "11111111111111111111111111111111"; return { publicKey: this.publicKey }; },
      on() {},
      async signTransaction(transaction) { return transaction; }
    };
    window.__walletStandardMock = {
      name: "Test Wallet Standard",
      chains: ["solana:mainnet"],
      accounts: [],
      features: {
        "standard:connect": { async connect() { const account = { address: "11111111111111111111111111111111", chains: ["solana:mainnet"] }; return { accounts: [account] }; } },
        "standard:events": { on() {} },
        "solana:signTransaction": { async signTransaction({ transaction }) { return [{ signedTransaction: transaction }]; } }
      }
    };
  });
  await page.route("**/@wallet-standard/app@1.1.1*", async route => {
    await route.fulfill({ status: 200, contentType: "application/javascript", body: "export function getWallets(){return {get(){return [window.__walletStandardMock]}}}" });
  });
  await page.route("**/@solana/web3.js@1.98.4*", async route => {
    await route.fulfill({ status: 200, contentType: "application/javascript", body: "export class VersionedTransaction{constructor(bytes){this.bytes=bytes}static deserialize(bytes){return new VersionedTransaction(bytes)}serialize(){return this.bytes}}" });
  });
  await page.route("**/api/swap/execute", async route => {
    const payload = route.request().postDataJSON();
    if (!payload.signedTransaction || payload.requestId !== "browser-smoke-order") throw new Error("Swap execute payload was incomplete");
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ status: "Success", signature: "5".repeat(88) }) });
  });
  await page.route("**/api/watchtower**", async route => {
    await route.fulfill({ status: 503, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ ok: false, configured: false, error: "D1 disabled in deterministic browser fixture" }) });
  });
  await page.route("**/api/coin-brief", async route => {
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({
      ok: true, mint: "So11111111111111111111111111111111111111112", model: "POKOBOT AI fixture", scannedAt: new Date().toISOString(),
      ai: { summary: "AI smoke analysis based only on supplied test evidence.", marketRead: "Fixture market data only.", historicalComparison: "Insufficient archive history.", strengths: ["Test fixture"], risks: ["Test fixture"], missing: ["Live provider credentials"], nextChecks: ["Verify real provider response"], confidence: "LOW", riskLevel: "UNKNOWN" }
    }) });
  });
  const cloudWatchItems = new Map();
  await page.route("**/api/watchtower**", async route => {
    const request = route.request();
    if (request.method() === "POST") {
      const payload = request.postDataJSON();
      if (payload.action === "add") cloudWatchItems.set(payload.mint, { mint: payload.mint, name: payload.name, symbol: payload.symbol, added_at: Date.now(), last_checked_at: Date.now(), last_risk: 18, last_liquidity: 80000, last_price: 0.000009, last_volume24: 200000 });
      if (payload.action === "remove") cloudWatchItems.delete(payload.mint);
      await route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ ok: true, action: payload.action }) });
      return;
    }
    const items = [...cloudWatchItems.values()];
    const alerts = items.map(item => ({ id: 1, mint: item.mint, created_at: Date.now(), severity: "critical", title: "Liquidity dropped materially", detail: "Fixture liquidity change detected by the scheduled Watchtower.", ai_summary: "AI interpretation: liquidity has materially declined in the fixture evidence; verify the pool and source freshness." }));
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ ok: true, configured: true, items, alerts }) });
  });
  let watchScanCount = 0;
  await page.route("**/api/token-intelligence**", async route => {
    const requestUrl = new URL(route.request().url());
    const watch = requestUrl.searchParams.get("mode") === "watch";
    const activity = requestUrl.searchParams.get("activity") === "1";
    const activityCursor = requestUrl.searchParams.get("cursor");
    if (watch) watchScanCount++;
    const changed = watch && watchScanCount > 1;
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({
      ok: true, mint: "So11111111111111111111111111111111111111112", fetchedAt: new Date().toISOString(),
      providers: { rugcheck: { status: "available", configured: true }, helius: { status: watch ? "skipped" : "available", configured: true }, birdeye: { status: "available", configured: true }, solscan: { status: watch ? "skipped" : "not_configured", configured: false } },
      rugcheck: { score: changed ? 4500 : 900, scoreNormalised: changed ? 45 : 18, lpLockedPct: 100, risks: [{ name: changed ? "Elevated Risk" : "Low Liquidity", level: "warn", description: "Fixture-only risk report", score: 400 }] },
      helius: watch ? null : (activity ? { creators: [{ address: "11111111111111111111111111111111", verified: true }], activityStatus: "available", activityCursor: activityCursor ? null : "100:1", creatorActivity: activityCursor ? [{ signature: "6".repeat(88), type: "TRANSFER", source: "SYSTEM" }] : [{ signature: "5".repeat(88), type: "SWAP", source: "JUPITER" }] } : { creators: [{ address: "11111111111111111111111111111111", verified: true }], activityStatus: "not_requested", creatorActivity: [] }), birdeye: { price: changed ? 0.000009 : 0.000012, liquidity: changed ? 80000 : 125000, volume24h: changed ? 200000 : 48000, fdv: 250000, holder: 1200 }, solscan: null
    }) });
  });
  await page.route("**/solana-rpc.publicnode.com**", async route => {
    const request = route.request();
    const payload = request.postDataJSON();
    let result = {};
    if (payload.method === "getBalance") result = { value: 5000000000 };
    if (payload.method === "getTokenSupply") result = { value: { amount: "1000000000000000", decimals: 6, uiAmountString: "1000000000" } };
    if (payload.method === "getTokenAccountsByOwner") result = { value: [{ account: { data: { parsed: { info: { tokenAmount: { uiAmountString: "125.5" } } } } } }] };
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ jsonrpc: "2.0", id: payload.id, result }) });
  });
  await page.route("**/api/swap/order**", async route => {
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({
      transaction: "AQID", requestId: "browser-smoke-order", outAmount: "1000000", feeBps: 50,
      priceImpactPct: 0.001, router: "Jupiter fixture", prioritizationFeeLamports: 5000, lastValidBlockHeight: 999999999
    }) });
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
  await page.locator("#coinRows .coin-row").first().click();
  await page.waitForSelector("#coinIntelSources .intel-card", { timeout: 20000 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.mobile-chart [data-chart-action="zoom-in"]').click();
  await page.locator('.mobile-chart [data-chart-action="zoom-out"]').click();
  await page.setViewportSize({ width: 844, height: 390 });
  await page.locator('.desktop-side [data-chart-action="zoom-in"]').click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('[data-range="30m"]').click();
  await page.waitForFunction(() => document.querySelector('[data-range="30m"]')?.classList.contains("active"));
  await page.locator('[data-range="1s"]').click();
  await page.waitForTimeout(16000);
  await page.locator('.desktop-side [data-chart-action="zoom-in"]').click();
  await page.locator('.desktop-side [data-chart-action="zoom-out"]').click();
  await page.locator('.desktop-side [data-chart-action="reset"]').click();
  const intelText = await page.locator("#coinIntelSources").innerText();
  if (!intelText.includes("RugCheck risk score") || !intelText.includes("Birdeye")) throw new Error("Token intelligence provider cards did not render");
  await page.locator("#heliusActivityScan").click();
  await page.waitForSelector("#heliusActivityNext", { timeout: 10000 });
  await page.locator("#heliusActivityNext").click();
  await page.waitForFunction(() => document.querySelectorAll('#coinIntelSources a[href*="solscan.io/tx"]').length === 2);
  await page.locator('[data-detail-tab="AI"]').click();
  await page.waitForFunction(() => (document.querySelector("#coinAiBrief")?.innerText || "").includes("AI smoke analysis"));
  await page.locator('[data-detail-tab="Watchtower"]').click();
  await page.locator("#watchToggle").click();
  await page.waitForFunction(() => document.querySelector("#watchToggle")?.textContent.includes("Remove"));
  const watchCount = await page.evaluate(() => JSON.parse(localStorage.getItem("pokobot.watchtower.v1") || "[]").length);
  if (!watchCount) throw new Error("Watchtower did not persist the local watchlist");
  await page.waitForFunction(() => (document.querySelector("#watchtowerTokenStatus")?.innerText || "").includes("Last scan:"));
  await page.locator("#watchCheckNow").click();
  await page.waitForFunction(() => (document.querySelector("#watchtowerFeed")?.innerText || "").includes("AI interpretation:"), null, { timeout: 20000 });
  const watchAlerts = await page.locator("#watchtowerFeed").innerText();
  if (!watchAlerts.includes("Liquidity dropped materially")) throw new Error("Watchtower did not detect the fixture liquidity drop");
  await page.locator('[data-detail-tab="Trade"]').click();
  await page.locator("#tradeConnect").click();
  await page.waitForFunction(() => (document.querySelector("#coinTradePanel")?.innerText || "").includes("Test Wallet Standard"));
  await page.locator("#tradeAmount").fill("0.1");
  await page.locator("#quoteTrade").click();
  await page.waitForFunction(() => (document.querySelector("#tradeQuote")?.innerText || "").includes("Live quote"));
  await page.locator("#executeTrade").click();
  await page.waitForFunction(() => (document.querySelector("#coinTradePanel")?.innerText || "").includes("Swap confirmed by Jupiter"));
  const responsive = [];
  for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(150);
    const layout = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, detailVisible: getComputedStyle(document.querySelector("#detailScreen")).display !== "none" }));
    if (layout.scrollWidth > layout.width + 2 || !layout.detailVisible) throw new Error("Responsive detail layout failed at " + viewport.width + "x" + viewport.height + ": " + JSON.stringify(layout));
    responsive.push(viewport.width + "x" + viewport.height);
  }
  console.log(JSON.stringify({ integrationSmoke: { intelCards: await page.locator("#coinIntelSources .intel-card").count(), watchlistCount: watchCount, walletStandardConnected: true, aiBriefRendered: true, watchtowerAlerts: true, quoteRendered: true, mockedSignAndExecuteFlow: true, responsiveViewports: responsive } }, null, 2));

  console.log(JSON.stringify({ mobileViewport: "390x844", shrineSocketOpened, shrineFramesReceived, shrineFrames: shrineFrames.slice(0, 8), holderRequests, failures: failures.slice(-30) }, null, 2));
  if (!shrineSocketOpened) throw new Error("Coin detail did not open the Shrine one-second WebSocket");
  const shrineAck = shrineFrames.find(frame => frame.startsWith("43")) || "";
  const shrineHasCandles = shrineFrames.some(frame => frame.includes('"ohlcv"'));
  const shrineFreeLimit = shrineFrames.some(frame => frame.includes('"limit_exceeded"') && frame.includes("Live candles: 1 socket per key on Free"));
  if (shrineFramesReceived < 2 || !shrineAck || (!shrineHasCandles && !shrineFreeLimit)) throw new Error("Shrine returned neither live OHLCV nor the documented Free-plan socket-limit acknowledgement: " + JSON.stringify(shrineFrames));
  if (shrineFreeLimit) console.warn("Shrine relay is healthy; the single Free-plan live-candle socket is already in use.");
  const holderResults = await Promise.all(holderResponses.map(async item => ({ status: item.status, body: await item.body })));
  if (!holderResults.length) throw new Error("Quick holder snapshot request did not reach the Worker");
  if (!holderResults.some(item => item.status === 200)) console.warn("Holder snapshot is reachable but unavailable until a dedicated RPC URL is configured: " + JSON.stringify(holderResults));

} finally {
  if (browser) await browser.close();
  if (server) server.kill("SIGTERM");
}
