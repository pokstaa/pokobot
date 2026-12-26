import test from "node:test";
import assert from "node:assert/strict";
import { coinsFromGecko, handleMarketFeed, handleOhlcv } from "./market-feed.mjs";

const MINT = "2SxmwakLzY2zZ3x2r3nqdEHHzaf1QDvg9qVpW381cJ7n";
const POOL = "EQR3KxqM525CFW3UfBfkiHNbPJvrw5peQz9kGEwJpJoE";
function payload() {
  return { data: [{ id: "solana_" + POOL, attributes: {
    address: POOL, name: "Sample / SOL", base_token_price_usd: "0.00000125",
    base_token_price_native_currency: "0.00000001", fdv_usd: "1479.94",
    market_cap_usd: null, reserve_in_usd: "820.5", pool_created_at: "2026-12-26T06:53:24Z",
    price_change_percentage: { h24: "12.5" }, volume_usd: { h24: "440" },
    transactions: { h24: { buys: 3, sells: 1 } }
  }, relationships: { base_token: { data: { id: "solana_" + MINT } } } }],
  included: [{ id: "solana_" + MINT, attributes: { name: "Sample", symbol: "SAMP", image_url: "https://assets.geckoterminal.com/samp.png", description: "A sample." } }] };
}
test("normalizes GeckoTerminal FDV, price, liquidity and token metadata", () => {
  const [coin] = coinsFromGecko(payload());
  assert.equal(coin.mint, MINT); assert.equal(coin.pool, POOL);
  assert.equal(coin.fdv, 1479.94); assert.equal(coin.marketCap, 0);
  assert.equal(coin.price, 0.00000125); assert.equal(coin.priceNative, 0.00000001);
  assert.equal(coin.liquidity, 820.5); assert.equal(coin.symbol, "SAMP");
  assert.equal(coin.description, "A sample."); assert.equal("raw" in coin, false);
});
test("ignores rows without a mint or pool", () => {
  assert.deepEqual(coinsFromGecko({ data: [{ attributes: {} }] }), []);
});
test("coalesces concurrent feed loads and serves the short edge cache", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; await new Promise(resolve => setTimeout(resolve, 10)); return new Response(JSON.stringify(payload()), { status: 200, headers: { "content-type": "application/json" } }); };
  const req = () => new Request("https://pokobot.test/api/market-feed");
  const responses = await Promise.all([handleMarketFeed(req(), {}, fetchImpl, 1000), handleMarketFeed(req(), {}, fetchImpl, 1000)]);
  const bodies = await Promise.all(responses.map(response => response.json()));
  assert.equal(bodies[0].newPairs[0].fdv, 1479.94); assert.equal(bodies[1].trending[0].mint, MINT);
  assert.equal(calls, 2);
  const cached = await handleMarketFeed(req(), {}, async () => { throw new Error("should not fetch"); }, 2000);
  assert.equal((await cached.json()).cached, true); assert.equal(calls, 2);
});
test("serves stale verified feed when both upstream requests fail", async () => {
  const req = () => new Request("https://pokobot.test/api/market-feed");
  const stale = await handleMarketFeed(req(), {}, async () => new Response("unavailable", { status: 503 }), 80000);
  const body = await stale.json();
  assert.equal(stale.status, 200); assert.equal(body.stale, true); assert.equal(body.newPairs[0].mint, MINT);
});

test("rejects invalid pool candle requests before upstream work", async () => {
  const response = await handleOhlcv(
    new Request("https://pokobot.test/api/ohlcv?pool=bad&timeframe=minute&aggregate=1"),
    {},
    async () => { throw new Error("must not fetch"); },
    1
  );
  assert.equal(response.status, 400);
});

test("coalesces concurrent candle requests and serves cached OHLCV", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    await new Promise(resolve => setTimeout(resolve, 10));
    return new Response(JSON.stringify({ data: { attributes: { ohlcv_list: [[1, 2, 3, 1, 2, 4]] } } }), { status: 200 });
  };
  const url = "https://pokobot.test/api/ohlcv?pool=" + POOL + "&timeframe=minute&aggregate=1";
  const [first, concurrent] = await Promise.all([
    handleOhlcv(new Request(url), {}, fetchImpl, 1000),
    handleOhlcv(new Request(url), {}, fetchImpl, 1000)
  ]);
  const [a, b] = await Promise.all([first.json(), concurrent.json()]);
  assert.equal(a.ok, true);
  assert.equal(a.cached, false);
  assert.deepEqual(a.data.attributes.ohlcv_list, [[1, 2, 3, 1, 2, 4]]);
  assert.equal(b.ok, true);
  assert.equal(calls, 1);
  const cached = await handleOhlcv(new Request(url), {}, async () => { throw new Error("should not fetch"); }, 2000);
  assert.equal((await cached.json()).cached, true);
  assert.equal(calls, 1);
});

test("serves stale verified candles when GeckoTerminal is temporarily unavailable", async () => {
  const url = "https://pokobot.test/api/ohlcv?pool=" + POOL + "&timeframe=minute&aggregate=1";
  const response = await handleOhlcv(
    new Request(url),
    {},
    async () => new Response("temporarily unavailable", { status: 503 }),
    20000
  );
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.stale, true);
  assert.deepEqual(body.data.attributes.ohlcv_list, [[1, 2, 3, 1, 2, 4]]);
});
