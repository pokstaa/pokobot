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
    assert.match(requested, /pumpdata\.fun\/trending\.json\?window=6h$/);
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

test("protects the shared keyless provider budget before outbound requests", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("must not fetch"); };
  try {
    const env = { PUMPDATA_UPSTREAM_LIMITER: { limit: async () => ({ success: false }) } };
    const response = await handleFreeProviderRequest(new Request("https://worker.test/api/free/pumpdata/trending?window=1h"), env, cors);
    const body = await response.json();
    assert.equal(response.status, 429);
    assert.match(body.error, /shared PumpData free-tier budget/i);
    assert.equal(calls, 0);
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
    assert.match(requested[0], /pumpdata\\.fun\\/wallet\\/So11111111111111111111111111111111111111112\\.json$/);
    assert.match(requested[1], /pumpdata\\.fun\\/wallet\\/So11111111111111111111111111111111111111112\\/funding\\.json$/);
  } finally { globalThis.fetch = originalFetch; }
});
