import test from "node:test";
import assert from "node:assert/strict";
import { handleFreeProviderRequest } from "./free-providers.mjs";

const cors = { "Access-Control-Allow-Origin": "https://pokstaa.github.io" };

test("rejects malformed mint before contacting PumpData", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("must not fetch"); };
  try {
    const response = await handleFreeProviderRequest(new Request("https://worker.test/api/free/pumpdata/check?mint=bad"), {}, cors);
    assert.equal(response.status, 400);
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test("proxies free PumpData trending data and preserves provider timestamp", async () => {
  const originalFetch = globalThis.fetch;
  let requested = "";
  globalThis.fetch = async url => {
    requested = String(url);
    return new Response(JSON.stringify({ new: [{ mint: "So11111111111111111111111111111111111111112" }] }), {
      status: 200, headers: { "content-type": "application/json", "X-Data-As-Of": "2026-12-26T00:00:00Z" }
    });
  };
  try {
    const response = await handleFreeProviderRequest(new Request("https://worker.test/api/free/pumpdata/trending?window=6h"), {}, cors);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.provider, "PumpData");
    assert.equal(body.dataAsOf, "2026-12-26T00:00:00Z");
    assert.equal(requested, "https://pumpdata.fun/trending.json?window=6h");
  } finally { globalThis.fetch = originalFetch; }
});

test("uses the bounded free check endpoint and caches duplicate requests", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async url => {
    calls++;
    assert.match(String(url), /pumpdata\.fun\/free\/check\/So11111111111111111111111111111111111111112\.json$/);
    return new Response(JSON.stringify({ mint: "So11111111111111111111111111111111111111112", flags: [] }), { status: 200 });
  };
  try {
    const request = () => new Request("https://worker.test/api/free/pumpdata/check?mint=So11111111111111111111111111111111111111112");
    const first = await handleFreeProviderRequest(request(), {}, cors);
    const second = await handleFreeProviderRequest(request(), {}, cors);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal((await second.json()).cached, true);
    assert.equal(calls, 1);
  } finally { globalThis.fetch = originalFetch; }
});

test("enforces edge rate limit when the binding is present", async () => {
  let calls = 0;
  const env = { PUMPDATA_RATE_LIMITER: { limit: async () => ({ success: false }) } };
  const response = await handleFreeProviderRequest(new Request("https://worker.test/api/free/pumpdata/trending"), env, cors);
  assert.equal(response.status, 429);
  assert.equal(calls, 0);
});

test("rejects unknown provider routes", async () => {
  const response = await handleFreeProviderRequest(new Request("https://worker.test/api/free/pumpdata/not-a-route"), {}, cors);
  assert.equal(response.status, 404);
});

test("protects the shared keyless lookup budget before outbound requests", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("must not fetch"); };
  try {
    const env = { PUMPDATA_UPSTREAM_LIMITER: { limit: async () => ({ success: false }) } };
    const response = await handleFreeProviderRequest(new Request("https://worker.test/api/free/pumpdata/check?mint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"), env, cors);
    const body = await response.json();
    assert.equal(response.status, 429);
    assert.match(body.error, /shared PumpData free-tier budget/i);
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test("public PumpData feed routes bypass the keyless lookup budget", async () => {
  const originalFetch = globalThis.fetch;
  let budgetChecks = 0;
  let requested = "";
  globalThis.fetch = async url => {
    requested = String(url);
    return new Response(JSON.stringify({ new: [] }), { status: 200 });
  };
  try {
    const env = { PUMPDATA_UPSTREAM_LIMITER: { limit: async () => { budgetChecks++; return { success: false }; } } };
    const response = await handleFreeProviderRequest(new Request("https://worker.test/api/free/pumpdata/trending?window=12h"), env, cors);
    assert.equal(response.status, 200);
    assert.equal(requested, "https://pumpdata.fun/trending.json?window=12h");
    assert.equal(budgetChecks, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test("uses documented free wallet and funding paths", async () => {
  const originalFetch = globalThis.fetch;
  const requested = [];
  globalThis.fetch = async url => {
    requested.push(String(url));
    return new Response(JSON.stringify({ address: "So11111111111111111111111111111111111111112" }), { status: 200 });
  };
  try {
    const address = "So11111111111111111111111111111111111111112";
    const wallet = await handleFreeProviderRequest(new Request("https://worker.test/api/free/pumpdata/wallet?address=" + address), {}, cors);
    const funding = await handleFreeProviderRequest(new Request("https://worker.test/api/free/pumpdata/funding?address=" + address), {}, cors);
    assert.equal(wallet.status, 200);
    assert.equal(funding.status, 200);
    assert.equal(requested[0], "https://pumpdata.fun/free/wallet/" + address + ".json");
    assert.equal(requested[1], "https://pumpdata.fun/free/wallet/" + address + "/funding.json");
  } finally { globalThis.fetch = originalFetch; }
});

test("requests market-cap launch fields and default migration events from PumpData free paths", async () => {
  const originalFetch = globalThis.fetch;
  const requested = [];
  globalThis.fetch = async url => {
    requested.push(String(url));
    return new Response(JSON.stringify({ launches: [], events: [] }), { status: 200 });
  };
  try {
    const launches = await handleFreeProviderRequest(new Request("https://worker.test/api/free/pumpdata/launches"), {}, cors);
    const events = await handleFreeProviderRequest(new Request("https://worker.test/api/free/pumpdata/events"), {}, cors);
    assert.equal(launches.status, 200);
    assert.equal(events.status, 200);
    assert.equal(requested[0], "https://pumpdata.fun/launches/since.json?price=1&limit=500");
    assert.equal(requested[1], "https://pumpdata.fun/events/since.json?kinds=create%2Cgraduation%2Cmigration%2Cdev_sell&limit=2000");
  } finally { globalThis.fetch = originalFetch; }
});

test("uses authenticated PumpData paths and skips the shared keyless budget", async () => {
  const originalFetch = globalThis.fetch;
  let requested = "";
  let limiterCalls = 0;
  globalThis.fetch = async (url, init) => {
    requested = String(url);
    assert.equal(init.headers["x-api-key"], "test-key");
    return new Response(JSON.stringify({ new: [] }), { status: 200 });
  };
  try {
    const env = {
      PUMPDATA_API_KEY: "test-key",
      PUMPDATA_UPSTREAM_LIMITER: { limit: async () => { limiterCalls++; return { success: false }; } }
    };
    const response = await handleFreeProviderRequest(new Request("https://worker.test/api/free/pumpdata/trending?window=12h"), env, cors);
    assert.equal(response.status, 200);
    assert.equal(requested, "https://pumpdata.fun/trending.json?window=12h");
    assert.equal(limiterCalls, 0);
  } finally { globalThis.fetch = originalFetch; }
});


test("serves a clearly marked stale response after an upstream failure", async () => {
  const originalFetch = globalThis.fetch;
  const originalNow = Date.now;
  const mint = "22222222222222222222222222222222";
  const url = "https://worker.test/api/free/pumpdata/check?mint=" + mint;
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ price: "123" }), {
      status: 200, headers: { "X-Data-As-Of": "2026-12-26T01:00:00Z" }
    });
    const first = await handleFreeProviderRequest(new Request(url), {}, cors);
    assert.equal(first.status, 200);
    const firstBody = await first.json();
    globalThis.fetch = async () => new Response(JSON.stringify({ error: "upstream unavailable" }), { status: 503 });
    Date.now = () => originalNow() + 61000;
    const second = await handleFreeProviderRequest(new Request(url), {}, cors);
    const body = await second.json();
    assert.equal(second.status, 200);
    assert.equal(body.stale, true);
    assert.equal(body.data.price, "123");
    assert.ok(body.staleAgeMs >= 61000);
    assert.equal(body.dataAsOf, "2026-12-26T01:00:00Z");
    assert.equal(body.fetchedAt, firstBody.fetchedAt);
  } finally {
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
  }
});

test("coalesces concurrent identical PumpData requests", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  const window = "1h";
  globalThis.fetch = async () => {
    calls++;
    await new Promise(resolve => setTimeout(resolve, 20));
    return new Response(JSON.stringify({ new: [] }), { status: 200 });
  };
  try {
    const request = () => new Request("https://worker.test/api/free/pumpdata/trending?window=" + window);
    const [a,b] = await Promise.all([
      handleFreeProviderRequest(request(), {}, cors),
      handleFreeProviderRequest(request(), {}, cors)
    ]);
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    assert.equal(calls, 1);
  } finally { globalThis.fetch = originalFetch; }
});

test("proxies batched PumpData prices for up to fifty mints", async () => {
  const originalFetch = globalThis.fetch;
  let requested = "";
  globalThis.fetch = async url => {
    requested = String(url);
    return new Response(JSON.stringify({ prices: [{ mint: "So11111111111111111111111111111111111111112", market_cap_usd: 42000 }] }), { status: 200 });
  };
  try {
    const mint = "So11111111111111111111111111111111111111112";
    const response = await handleFreeProviderRequest(new Request("https://worker.test/api/free/pumpdata/price?mints=" + mint), {}, cors);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.provider, "PumpData");
    assert.equal(body.data.prices[0].market_cap_usd, 42000);
    assert.equal(requested, "https://pumpdata.fun/price.json?mints=" + mint);
  } finally { globalThis.fetch = originalFetch; }
});
