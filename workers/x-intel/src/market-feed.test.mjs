import test from "node:test";
import assert from "node:assert/strict";
import { coinsFromGecko, geckoCoin, handleMarketFeed, handleOhlcv } from "./market-feed.mjs";

const POOL = "EQR3KxqM525CFW3UfBfkiHNbPJvrw5peQz9kGEwJpJoE";
const MINT = "2SxmwakLzY2zZ3x2r3nqdEHHzaf1QDvg9qVpW381cJ7n";

function geckoPayload() {
  return {
    data: [{
      id: "solana_" + POOL,
      attributes: {
        address: POOL,
        name: "Sample / SOL",
        base_token_price_usd: "0.00000125",
        base_token_price_native_currency: "0.00000001",
        fdv_usd: "1479.94",
        market_cap_usd: null,
        reserve_in_usd: "820.5",
        pool_created_at: "2026-12-26T06:53:24Z",
        price_change_percentage: { h24: "12.5" },
        volume_usd: { h24: "440" },
        transactions: { h24: { buys: 3, sells: 1 } }
      },
      relationships: { base_token: { data: { id: "solana_" + MINT } } }
    }],
    included: [{ id: "solana_" + MINT, attributes: { name: "Sample", symbol: "SAMP", image_url: "https://assets.geckoterminal.com/samp.png", description: "A sample." } }]
  };
}

test("keeps GeckoTerminal FDV instead of zeroing it", () => {
  const [coin] = coinsFromGecko(geckoPayload());
  assert.equal(coin.mint, MINT);
  assert.equal(coin.pool, POOL);
  assert.equal(coin.fdv, 1479.94);
  assert.equal(coin.marketCap, 0);
  assert.equal(coin.price, 0.00000125);
  assert.equal(coin.priceNative, 0.00000001);
  assert.equal(coin.liquidity, 820.5);
  assert.equal(coin.symbol, "SAMP");
  assert.equal(coin.description, "A sample.");
  assert.equal("raw" in coin, false);
});

test("ignores a pool row without a mint", () => {
  assert.equal(geckoCoin({ attributes: { address: POOL } }).mint, "");
  assert.deepEqual(coinsFromGecko({ data: [{ attributes: {} }] }), []);
});

test("serves one upstream feed to concurrent callers, then cache, then stale", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    await new Promise(resolve => setTimeout(resolve, 15));
    return new Response(JSON.stringify(geckoPayload()), { status: 200, headers: { "content-type": "application/json" } });
  };
  const cors = {};
  const first = await Promise.all([
    handleMarketFeed(new Request("https://pokobot.test/api/market-feed"), cors, fetchImpl, 1_000),
    handleMarketFeed(new Request("https://pokobot.test/api/market-feed"), cors, fetchImpl, 1_000)
  ]);
  const bodies = await Promise.all(first.map(response => response.json()));
  assert.equal(bodies[0].newPairs[0].fdv, 1479.94);
  assert.equal(bodies[1].newPairs[0].fdv, 1479.94);
  assert.equal(calls, 2);
  const cached = await handleMarketFeed(new Request("https://pokobot.test/api/market-feed"), cors, fetchImpl, 2_000);
  assert.equal((await cached.json()).cached, true);
  assert.equal(calls, 2);
  const limited = await handleMarketFeed(new Request("https://pokobot.test/api/market-feed"), cors, async () => new Response("no", { status: 429 }), 20_000);
  const stale = await limited.json();
  assert.equal(limited.status, 200);
  assert.equal(stale.stale, true);
  assert.equal(stale.newPairs[0].mint, MINT);
});

test("caches pool candles and rejects a bad pool address", async () => {
  const bad = await handleOhlcv(new Request("https://pokobot.test/api/ohlcv?pool=nope&timeframe=minute&aggregate=1"), {}, fetch, 1);
  assert.equal(bad.status, 400);
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return new Response(JSON.stringify({ data: { attributes: { ohlcv_list: [[1, 2, 3, 1, 2, 4]] } } }), { status: 200 });
  };
  const url = "https://pokobot.test/api/ohlcv?pool=" + POOL + "&timeframe=minute&aggregate=1";
  const live = await handleOhlcv(new Request(url), {}, fetchImpl, 100);
  const again = await handleOhlcv(new Request(url), {}, fetchImpl, 200);
  assert.equal((await live.json()).cached, false);
  assert.equal((await again.json()).cached, true);
  assert.equal(calls, 1);
});
