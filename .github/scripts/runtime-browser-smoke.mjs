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
  const page = await browser.newPage();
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

  // Deterministic regression: New must contain only new pools, while Trending
  // must contain only the trending-pool feed.
  const feedPage = await browser.newPage();
  const makePool = (mint, pool, name, symbol, created) => ({
    id: "solana_" + pool,
    type: "pool",
    attributes: {
      address: pool,
      name: symbol + " / SOL",
      pool_created_at: created,
      reserve_in_usd: "25000",
      base_token_price_usd: "0.0001",
      volume_usd: { h24: "1200" },
      price_change_percentage: { h24: "8" },
      transactions: { h24: { buys: 12, sells: 3 } }
    },
    relationships: { base_token: { data: { id: "solana_" + mint, type: "token" } } }
  });
  const newMint = "NewPairMint111111111111111111111111111111111";
  const trendingMint = "TrendingMint1111111111111111111111111111111";
  const newPool = makePool(newMint, "NewPool1111111111111111111111111111111111", "New Feed Coin", "NEW", new Date().toISOString());
  const trendingPool = makePool(trendingMint, "TrendingPool111111111111111111111111111111", "Trending Feed Coin", "TREND", new Date(Date.now() - 86400000).toISOString());
  const token = (mint, name, symbol) => ({ id: "solana_" + mint, type: "token", attributes: { address: mint, name, symbol, image_url: null } });
  await feedPage.route("**/networks/solana/new_pools*", route => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify({ data: [newPool], included: [token(newMint, "New Feed Coin", "NEW")] })
  }));
  await feedPage.route("**/networks/solana/trending_pools*", route => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify({ data: [trendingPool], included: [token(trendingMint, "Trending Feed Coin", "TREND")] })
  }));
  await feedPage.route("**/tokens/v1/solana/**", route => route.fulfill({
    status: 200, contentType: "application/json", body: "[]"
  }));
  await feedPage.goto(target, { waitUntil: "domcontentloaded" });
  await feedPage.waitForFunction(() => document.querySelector("#coinRows .coin-row")?.textContent?.includes("NEW"), null, { timeout: 20000 });
  const newFeedText = await feedPage.locator("#coinRows").innerText();
  if (!newFeedText.includes("NEW") || newFeedText.includes("TREND")) {
    throw new Error("New Pairs contains mixed feed data: " + newFeedText);
  }
  await feedPage.locator('[data-feed-tab="Trending"]').click();
  await feedPage.waitForFunction(() => document.querySelector("#coinRows .coin-row")?.textContent?.includes("TREND"), null, { timeout: 10000 });
  const trendingFeedText = await feedPage.locator("#coinRows").innerText();
  if (!trendingFeedText.includes("TREND") || trendingFeedText.includes("NEW")) {
    throw new Error("Trending contains mixed feed data: " + trendingFeedText);
  }
  console.log(JSON.stringify({ feedIsolation: "passed", newFeed: newFeedText.slice(0, 160), trendingFeed: trendingFeedText.slice(0, 160) }));
  await feedPage.close();
} finally {
  if (browser) await browser.close();
  if (server) server.kill("SIGTERM");
}
