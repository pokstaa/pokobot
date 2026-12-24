import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../../workers/x-intel/src/index.js", import.meta.url), "utf8");
const { default: worker } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
const mintIn = "So11111111111111111111111111111111111111112";
const mintOut = "11111111111111111111111111111111";
const taker = "Vote111111111111111111111111111111111111111";
const calls = [];
const originalFetch = globalThis.fetch;

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  calls.push({ url: url.href, method: init.method || "GET", headers: init.headers || {}, body: init.body ? JSON.parse(init.body) : null });
  if (url.pathname.endsWith("/order")) {
    return new Response(JSON.stringify({ transaction: "base64-order-transaction", requestId: "jupiter-order-123", outAmount: "2500000", router: "Jupiter" }), { status: 200 });
  }
  if (url.pathname.endsWith("/execute")) {
    return new Response(JSON.stringify({ status: "Success", signature: "5".repeat(88) }), { status: 200 });
  }
  throw new Error("Unexpected Jupiter URL: " + url.href);
};

try {
  const env = { JUPITER_API_KEY: "test-jupiter-key" };
  const origin = "https://pokstaa.github.io";
  const orderUrl = "https://worker.test/api/swap/order?inputMint=" + mintIn + "&outputMint=" + mintOut + "&amount=10000000&taker=" + taker;
  const orderResponse = await worker.fetch(new Request(orderUrl, { headers: { Origin: origin } }), env, {});
  assert.equal(orderResponse.status, 200);
  const order = await orderResponse.json();
  assert.equal(order.requestId, "jupiter-order-123");
  assert.equal(calls[0].url.startsWith("https://api.jup.ag/swap/v2/order?"), true);
  assert.equal(calls[0].headers["x-api-key"], "test-jupiter-key");

  const invalidOrder = await worker.fetch(new Request("https://worker.test/api/swap/order?inputMint=bad&outputMint=" + mintOut + "&amount=0&taker=" + taker, { headers: { Origin: origin } }), env, {});
  assert.equal(invalidOrder.status, 400);

  const executeResponse = await worker.fetch(new Request("https://worker.test/api/swap/execute", {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ signedTransaction: "c2lnbmVkLXRyYW5zYWN0aW9uLWJ5dGVz", requestId: "jupiter-order-123", lastValidBlockHeight: 12345 })
  }), env, {});
  assert.equal(executeResponse.status, 200);
  const executed = await executeResponse.json();
  assert.equal(executed.status, "Success");
  assert.equal(calls[1].url, "https://api.jup.ag/swap/v2/execute");
  assert.equal(calls[1].headers["x-api-key"], "test-jupiter-key");
  assert.equal(calls[1].body.requestId, "jupiter-order-123");

  const invalidExecute = await worker.fetch(new Request("https://worker.test/api/swap/execute", {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ signedTransaction: "short", requestId: "x" })
  }), env, {});
  assert.equal(invalidExecute.status, 400);
  assert.equal(calls.length, 2);
  console.log(JSON.stringify({ jupiterProxySmoke: "passed", orderProxy: true, executeProxy: true, apiKeyServerSide: true, invalidPayloadsRejected: true, checks: 11 }, null, 2));
} finally {
  globalThis.fetch = originalFetch;
}
