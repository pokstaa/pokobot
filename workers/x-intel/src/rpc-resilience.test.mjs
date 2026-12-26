import test from "node:test";
import assert from "node:assert/strict";
import { callSolanaRpc, rpcProviderConfig, rpcProviderHealth } from "./rpc-resilience.mjs";

test("uses configured private providers only and deduplicates endpoints", () => {
  const providers = rpcProviderConfig({
    SOLANA_RPC_URL: "https://mainnet.helius-rpc.com/?api-key=primary",
    HELIUS_RPC_URL: "https://mainnet.helius-rpc.com/?api-key=primary",
    ALCHEMY_RPC_URL: "https://solana-mainnet.g.alchemy.com/v2/backup",
    SOLANA_RPC_BACKUP_URL: "http://insecure.example/rpc"
  });
  assert.deepEqual(providers.map(x => x.name), ["helius", "alchemy"]);
  assert.equal(providers.length, 2);
  assert.deepEqual(providers.map(x => x.host), ["mainnet.helius-rpc.com", "solana-mainnet.g.alchemy.com"]);
});

test("builds the Helius endpoint from the existing API-key secret when no URL is set", () => {
  const providers = rpcProviderConfig({ HELIUS_API_KEY: "private-test-key" });
  assert.equal(providers.length, 1);
  assert.equal(providers[0].name, "helius");
  assert.equal(providers[0].host, "mainnet.helius-rpc.com");
});

test("supports a Helius API key when no full RPC URL is configured", () => {
  const providers = rpcProviderConfig({ HELIUS_API_KEY: "helius-key-only", SOLANA_RPC_URL: "https://public-rpc.example" });
  assert.equal(providers[0].name, "helius");
  assert.equal(providers[0].host, "mainnet.helius-rpc.com");
  assert.equal(providers.length, 1);
});

test("fails over from a throttled primary to a healthy backup", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  const env = {
    SOLANA_RPC_URL: "https://helius.test/rpc?key=unique-failover-test",
    ALCHEMY_RPC_URL: "https://alchemy.test/rpc?key=unique-failover-test"
  };
  globalThis.fetch = async url => {
    calls.push(String(url));
    if (String(url).includes("helius.test")) return new Response("rate limited", { status: 429 });
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "ok" }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const result = await callSolanaRpc("getHealth", [], 1000, env);
    assert.equal(result, "ok");
    assert.equal(calls.length, 2);
    assert.match(calls[0], /helius\.test/);
    assert.match(calls[1], /alchemy\.test/);
  } finally { globalThis.fetch = originalFetch; }
});

test("coalesces concurrent identical RPC reads into one upstream request", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    await new Promise(resolve => setTimeout(resolve, 25));
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { value: 42 } }), {
      status: 200, headers: { "content-type": "application/json" }
    });
  };
  try {
    const env = { SOLANA_RPC_URL: "https://helius.test/rpc?key=unique-coalesce-test" };
    const [a, b] = await Promise.all([
      callSolanaRpc("getTokenSupply", ["mint"], 1000, env),
      callSolanaRpc("getTokenSupply", ["mint"], 1000, env)
    ]);
    assert.deepEqual(a, { value: 42 });
    assert.deepEqual(b, { value: 42 });
    assert.equal(calls, 1);
  } finally { globalThis.fetch = originalFetch; }
});

test("reports provider health without exposing endpoint URLs or credentials", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "ok" }), {
    status: 200, headers: { "content-type": "application/json" }
  });
  try {
    const result = await rpcProviderHealth({
      SOLANA_RPC_URL: "https://helius.test/rpc?api-key=do-not-leak",
      ALCHEMY_RPC_URL: "https://alchemy.test/rpc?key=do-not-leak"
    }, true);
    assert.equal(result.configured, 2);
    assert.equal(result.healthy, 2);
    assert.equal(result.providers.every(x => x.healthy), true);
    assert.equal(JSON.stringify(result).includes("do-not-leak"), false);
    assert.equal(JSON.stringify(result).includes("https://"), false);
  } finally { globalThis.fetch = originalFetch; }
});

test("fails closed when no private RPC endpoint is configured", async () => {
  await assert.rejects(() => callSolanaRpc("getHealth", [], 1000, {}), /No private Solana RPC provider configured/);
});
