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
    return new Response("[]", { status: 200 });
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
