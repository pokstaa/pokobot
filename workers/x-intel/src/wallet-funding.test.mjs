import test from "node:test";
import assert from "node:assert/strict";
import { handleWalletFunding } from "./wallet-funding.mjs";

const cors = { "Access-Control-Allow-Origin": "https://pokstaa.github.io" };
const wallet = "So11111111111111111111111111111111111111112";
const walletForCoalescing = "Vote111111111111111111111111111111111111111";

test("rejects invalid wallet before RPC use", async () => {
  const response = await handleWalletFunding(new Request("https://worker.test/api/wallet-funding?address=bad"), {});
  assert.equal(response.status, 400);
});

test("returns an explicit bounded partial trace from parsed incoming SOL transfer", async () => {
  const originalFetch = globalThis.fetch;
  let methods = [];
  globalThis.fetch = async (_url, init) => {
    const request = JSON.parse(init.body);
    methods.push(request.method);
    const result = request.method === "getSignaturesForAddress"
      ? [{ signature: "sig-one", err: null }]
      : { blockTime: 1700000000, transaction: { message: { instructions: [{ program: "system", parsed: { type: "transfer", info: { source: "11111111111111111111111111111111", destination: wallet, lamports: 2000000000 } } }] } }, meta: { innerInstructions: [] } };
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), { status: 200 });
  };
  try {
    const response = await handleWalletFunding(new Request("https://worker.test/api/wallet-funding?address=" + wallet), { SOLANA_RPC_URL: "https://rpc.example" }, cors);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.data.status, "partial_recent_window");
    assert.equal(body.data.hops[0].wallet, "11111111111111111111111111111111");
    assert.equal(body.data.hops[0].sol, 2);
    assert.deepEqual(methods.sort(), ["getSignaturesForAddress", "getTransaction"].sort());
  } finally { globalThis.fetch = originalFetch; }
});

test("coalesces concurrent identical wallet traces", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (_url, init) => {
    calls++;
    const request = JSON.parse(init.body);
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: request.method === "getSignaturesForAddress" ? [] : null }), { status: 200 });
  };
  try {
    const url = "https://worker.test/api/wallet-funding?address=" + walletForCoalescing;
    const [a, b] = await Promise.all([
      handleWalletFunding(new Request(url), { SOLANA_RPC_URL: "https://rpc.example" }, cors),
      handleWalletFunding(new Request(url), { SOLANA_RPC_URL: "https://rpc.example" }, cors)
    ]);
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    assert.equal(calls, 1);
  } finally { globalThis.fetch = originalFetch; }
});
