import test from "node:test";
import assert from "node:assert/strict";
import { handleTokenPairsRequest } from "./token-pairs.mjs";

const cors = { "Access-Control-Allow-Origin": "https://pokstaa.github.io" };
const mint = "So11111111111111111111111111111111111111112";
const pair = "11111111111111111111111111111111";

test("rejects invalid token mints before upstream access", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("must not fetch"); };
  try {
    const response = await handleTokenPairsRequest(new Request("https://worker.test/api/token-pairs?mint=bad"), cors);
    assert.equal(response.status, 400);
    assert.equal(calls, 0);
  } finally { globalThis.fetch = original; }
});

test("proxies verified Solana pair records and filters non-Solana or malformed rows", async () => {
  const original = globalThis.fetch;
  let requested = "";
  globalThis.fetch = async url => {
    requested = String(url);
    return new Response(JSON.stringify([
      { chainId: "solana", pairAddress: pair, dexId: "pump", liquidity: { usd: 1000 } },
      { chainId: "ethereum", pairAddress: pair, dexId: "uniswap" },
      { chainId: "solana", pairAddress: "not-an-address", dexId: "bad" }
    ]), { status: 200 });
  };
  try {
    const response = await handleTokenPairsRequest(new Request("https://worker.test/token-pairs/v1/solana/" + mint), cors);
    const rows = await response.json();
    assert.equal(response.status, 200);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].pairAddress, pair);
    assert.equal(requested, "https://api.dexscreener.com/token-pairs/v1/solana/" + mint);
  } finally { globalThis.fetch = original; }
});

test("caches repeated pair lookups to reduce provider requests", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  const uniqueMint = "22222222222222222222222222222222";
  globalThis.fetch = async () => {
    calls++;
    return new Response(JSON.stringify([{ chainId: "solana", pairAddress: pair }]), { status: 200 });
  };
  try {
    const request = () => new Request("https://worker.test/api/token-pairs?mint=" + uniqueMint);
    const first = await handleTokenPairsRequest(request(), cors);
    const second = await handleTokenPairsRequest(request(), cors);
    assert.equal(first.status, 200);
    assert.equal(second.headers.get("X-POKOBOT-CACHE"), "HIT");
    assert.equal(calls, 1);
  } finally { globalThis.fetch = original; }
});

test("coalesces concurrent identical requests", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  const uniqueMint = "33333333333333333333333333333333";
  globalThis.fetch = async () => {
    calls++;
    await new Promise(resolve => setTimeout(resolve, 15));
    return new Response(JSON.stringify([{ chainId: "solana", pairAddress: pair }]), { status: 200 });
  };
  try {
    const request = () => new Request("https://worker.test/api/token-pairs?mint=" + uniqueMint);
    const [a,b] = await Promise.all([handleTokenPairsRequest(request(), cors),handleTokenPairsRequest(request(), cors)]);
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    assert.equal(calls, 1);
  } finally { globalThis.fetch = original; }
});

test("treats an upstream 404 as an empty verified-pairs result", async () => {
  const original = globalThis.fetch;
  const uniqueMint = "44444444444444444444444444444444";
  globalThis.fetch = async () => new Response("not found", { status: 404 });
  try {
    const response = await handleTokenPairsRequest(new Request("https://worker.test/api/token-pairs?mint=" + uniqueMint), cors);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), []);
  } finally { globalThis.fetch = original; }
});

test("fails safely on provider errors and oversized or malformed responses", async () => {
  const original = globalThis.fetch;
  const cases = [
    async () => new Response("unavailable", { status: 503 }),
    async () => new Response("{bad json", { status: 200 }),
    async () => new Response("x".repeat(1_500_001), { status: 200 })
  ];
  try {
    for (let i = 0; i < cases.length; i++) {
      globalThis.fetch = cases[i];
      const uniqueMint = ["55555555555555555555555555555555","66666666666666666666666666666666","77777777777777777777777777777777"][i];
      const response = await handleTokenPairsRequest(new Request("https://worker.test/api/token-pairs?mint=" + uniqueMint), cors);
      assert.equal(response.status, 502);
      assert.equal((await response.json()).ok, false);
    }
  } finally { globalThis.fetch = original; }
});


test("falls back to GeckoTerminal when DexScreener is throttled", async () => {
  const original = globalThis.fetch;
  const uniqueMint = "88888888888888888888888888888888";
  const quoteMint = "So11111111111111111111111111111111111111112";
  const poolAddress = "99999999999999999999999999999999";
  const requested = [];
  globalThis.fetch = async url => {
    requested.push(String(url));
    if (String(url).startsWith("https://api.dexscreener.com/")) return new Response("rate limited", { status: 429 });
    return new Response(JSON.stringify({
      data: [{
        id: "solana_" + poolAddress,
        attributes: {
          address: poolAddress, dex_id: "pump", reserve_in_usd: "9500",
          volume_usd: { h24: "4200" }, price_change_percentage: { h24: "12.5" }
        },
        relationships: {
          base_token: { data: { id: "solana_" + uniqueMint } },
          quote_token: { data: { id: "solana_" + quoteMint } }
        }
      }],
      included: [
        { id: "solana_" + uniqueMint, attributes: { address: uniqueMint, name: "Fallback Coin", symbol: "FALL" } },
        { id: "solana_" + quoteMint, attributes: { address: quoteMint, name: "Wrapped SOL", symbol: "SOL" } }
      ]
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const response = await handleTokenPairsRequest(new Request("https://worker.test/token-pairs/v1/solana/" + uniqueMint), cors);
    const rows = await response.json();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("X-POKOBOT-SOURCE"), "GeckoTerminal");
    assert.equal(rows.length, 1);
    assert.equal(rows[0].pairAddress, poolAddress);
    assert.equal(rows[0].baseToken.address, uniqueMint);
    assert.equal(rows[0].baseToken.symbol, "FALL");
    assert.equal(rows[0].quoteToken.symbol, "SOL");
    assert.equal(rows[0].liquidity.usd, 9500);
    assert.equal(requested.length, 2);
    assert.ok(requested[1].includes("/tokens/" + uniqueMint + "/pools"));
  } finally { globalThis.fetch = original; }
});

test("serves a recently verified pair list when both providers are unavailable", async () => {
  const originalFetch = globalThis.fetch;
  const originalNow = Date.now;
  const uniqueMint = "ABCD22222222222222222222222222222222";
  const poolAddress = "ABCD33333333333333333333333333333333";
  try {
    Date.now = () => 1_000_000;
    globalThis.fetch = async () => new Response(JSON.stringify([{ chainId: "solana", pairAddress: poolAddress }]), { status: 200 });
    const first = await handleTokenPairsRequest(new Request("https://worker.test/token-pairs/v1/solana/" + uniqueMint), cors);
    assert.equal(first.status, 200);
    assert.equal((await first.json())[0].pairAddress, poolAddress);

    Date.now = () => 1_021_001;
    globalThis.fetch = async () => new Response("temporarily unavailable", { status: 503 });
    const stale = await handleTokenPairsRequest(new Request("https://worker.test/token-pairs/v1/solana/" + uniqueMint), cors);
    assert.equal(stale.status, 200);
    assert.equal(stale.headers.get("X-POKOBOT-CACHE"), "STALE");
    assert.equal((await stale.json())[0].pairAddress, poolAddress);
  } finally {
    Date.now = originalNow;
    globalThis.fetch = originalFetch;
  }
});


test("returns explicit provider diagnostics when both pair providers fail", async () => {
  const original = globalThis.fetch;
  const uniqueMint = "CDEF22222222222222222222222222222222";
  globalThis.fetch = async url => String(url).startsWith("https://api.dexscreener.com/")
    ? new Response("busy", { status: 429 })
    : new Response("unavailable", { status: 503 });
  try {
    const response = await handleTokenPairsRequest(new Request("https://worker.test/token-pairs/v1/solana/" + uniqueMint), cors);
    const body = await response.json();
    assert.equal(response.status, 502);
    assert.equal(body.code, "PAIR_PROVIDERS_UNAVAILABLE");
    assert.equal(body.retryable, true);
    assert.equal(body.providers.dexscreener.status, 429);
    assert.equal(body.providers.geckoterminal.status, 503);
  } finally { globalThis.fetch = original; }
});

test("keeps a verified empty DexScreener result when GeckoTerminal is unavailable", async () => {
  const original = globalThis.fetch;
  const uniqueMint = "CDEF33333333333333333333333333333333";
  globalThis.fetch = async url => String(url).startsWith("https://api.dexscreener.com/")
    ? new Response("[]", { status: 200 })
    : new Response("unavailable", { status: 503 });
  try {
    const response = await handleTokenPairsRequest(new Request("https://worker.test/token-pairs/v1/solana/" + uniqueMint), cors);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), []);
    assert.equal(response.headers.get("X-POKOBOT-SOURCE"), "DexScreener");
  } finally { globalThis.fetch = original; }
});
