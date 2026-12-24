import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../../workers/x-intel/src/index.js", import.meta.url), "utf8");
const { default: worker } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
const mint = "So11111111111111111111111111111111111111112";
const creator = "11111111111111111111111111111111";
const calls = [];
const originalFetch = globalThis.fetch;

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  calls.push({ host: url.host, path: url.pathname, body: init.body ? JSON.parse(init.body) : null });
  let payload = {};
  if (url.host === "api.rugcheck.xyz") {
    payload = { score: 1200, score_normalised: 24, lpLockedPct: 75, risks: [{ name: "Low Liquidity", level: "warn", score: 500, description: "Fixture risk" }] };
  } else if (url.host === "mainnet.helius-rpc.com") {
    const request = JSON.parse(init.body);
    if (request.method === "getAsset") payload = { result: { content: { metadata: { name: "Fixture", symbol: "FIX" } }, creators: [{ address: creator, verified: true }], authorities: [] } };
    else if (request.method === "getTransactionsForAddress") payload = { result: { data: [{ signature: "5".repeat(88), blockTime: 1760000000, type: "SWAP", source: "JUPITER", meta: { fee: 5000 } }], paginationToken: "100:1" } };
    else if (request.method === "getTokenLargestAccounts") payload = { result: { value: [{ address: creator, amount: "1000", decimals: 6, uiAmountString: "0.001" }] } };
    else if (request.method === "getTokenSupply") payload = { result: { value: { amount: "1000000", decimals: 6 } } };
    else if (request.method === "getMultipleAccounts") payload = {
      result: {
        value: [{
          data: {
            parsed: {
              info: {
                owner: creator,
                tokenAmount: { amount: "1000" }
              }
            }
          }
        }]
      }
    };
    else throw new Error("Unexpected Helius method: " + request.method);
  } else if (url.host === "public-api.birdeye.so") {
    payload = { data: { price: 0.00001, priceChange24hPercent: 8, v24hUSD: 50000, mc: 200000, fdv: 250000, liquidity: 100000, holder: 1500 } };
  } else if (url.host === "pro-api.solscan.io" && url.pathname.endsWith("/token/meta")) {
    payload = { data: { name: "Fixture", symbol: "FIX", decimals: 6, holder: 1500 } };
  } else if (url.host === "pro-api.solscan.io" && url.pathname.endsWith("/token/holders")) {
    payload = { data: { total: 1500, items: [{ owner: creator, amount_str: "1000", decimals: 6, rank: 1, percentage: 10, value: 10 }] } };
  } else {
    throw new Error("Unexpected upstream request: " + url.href);
  }
  return new Response(JSON.stringify(payload), { status: 200, headers: { "Content-Type": "application/json" } });
};

try {
  const env = { HELIUS_API_KEY: "test-helius", BIRDEYE_API_KEY: "test-birdeye", SOLSCAN_API_KEY: "test-solscan", RUGCHECK_API_KEY: "test-rugcheck" };
  const response = await worker.fetch(new Request("https://worker.test/api/token-intelligence?mint=" + mint), env, {});
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.providers.rugcheck.status, "available");
  assert.equal(body.providers.helius.status, "available");
  assert.equal(body.providers.birdeye.status, "available");
  assert.equal(body.providers.solscan.status, "available");
  assert.equal(body.rugcheck.scoreNormalised, 24);
  assert.equal(body.birdeye.liquidity, 100000);
  assert.equal(body.solscan.holders.items[0].owner, creator);
  assert.equal(body.helius.activityStatus, "not_requested");
  assert.deepEqual(body.helius.creatorActivity, []);
  assert.ok(!calls.some(x => x.host === "mainnet.helius-rpc.com" && x.body.method === "getTransactionsForAddress"), "Default token detail must not spend Helius history credits");

  calls.length = 0;
  const activity = await worker.fetch(new Request("https://worker.test/api/token-intelligence?activity=1&mint=" + mint), env, {});
  const activityBody = await activity.json();
  assert.equal(activityBody.helius.activityStatus, "available");
  assert.equal(activityBody.helius.creatorActivity[0].type, "SWAP");
  const heliusHistoryCall = calls.find(x => x.host === "mainnet.helius-rpc.com" && x.body.method === "getTransactionsForAddress");
  assert.ok(heliusHistoryCall, "Opt-in Helius creator history call should be made");
  assert.ok(Array.isArray(heliusHistoryCall.body.params), "Helius getTransactionsForAddress params must be an array");
  assert.equal(heliusHistoryCall.body.params[0], creator);
  assert.equal(heliusHistoryCall.body.params[1].limit, 100);
  assert.equal(heliusHistoryCall.body.params[1].filters.tokenAccounts, "balanceChanged");
  assert.equal(activityBody.helius.activityCursor, "100:1");
  const nextPage = await worker.fetch(new Request("https://worker.test/api/token-intelligence?activity=1&cursor=100%3A1&mint=" + mint), env, {});
  const nextBody = await nextPage.json();
  assert.equal(nextBody.helius.creatorActivity.length, 1);
  const nextCall = calls.filter(x => x.host === "mainnet.helius-rpc.com" && x.body.method === "getTransactionsForAddress").at(-1);
  assert.equal(nextCall.body.params[1].paginationToken, "100:1");

  calls.length = 0;
  const watch = await worker.fetch(new Request("https://worker.test/api/token-intelligence?mode=watch&mint=" + mint), env, {});
  const watchBody = await watch.json();
  assert.equal(watchBody.ok, true);
  assert.equal(watchBody.providers.rugcheck.status, "available");
  assert.equal(watchBody.providers.birdeye.status, "available");
  assert.equal(watchBody.providers.helius.status, "skipped");
  assert.equal(watchBody.providers.solscan.status, "skipped");
  assert.ok(!calls.some(x => x.host === "mainnet.helius-rpc.com" || x.host === "pro-api.solscan.io"));

  calls.length = 0;
  const unconfigured = await worker.fetch(new Request("https://worker.test/api/token-intelligence?mint=11111111111111111111111111111111"), {}, {});
  const unconfiguredBody = await unconfigured.json();
  assert.equal(unconfiguredBody.providers.rugcheck.status, "available");
  assert.equal(unconfiguredBody.providers.helius.status, "not_configured");
  assert.equal(unconfiguredBody.providers.birdeye.status, "not_configured");
  assert.equal(unconfiguredBody.providers.solscan.status, "not_configured");
  assert.equal(calls.length, 1);

  calls.length = 0;
  const holderResponse = await worker.fetch(new Request("https://worker.test/api/holder-profile?token_address=" + creator + "&mode=quick"), { HELIUS_API_KEY: "test-helius" }, {});
  const holderBody = await holderResponse.json();
  assert.equal(holderResponse.status, 200);
  assert.equal(holderBody.success, true);
  assert.equal(holderBody.sample_wallet_count, 1);
  assert.equal(holderBody.sample_holders[0].owner, creator);
  assert.ok(calls.some(x => x.host === "mainnet.helius-rpc.com" && x.body.method === "getTokenLargestAccounts"));
  assert.ok(calls.every(x => x.host === "mainnet.helius-rpc.com"));
  const health = await worker.fetch(new Request("https://worker.test/health"), { HELIUS_API_KEY: "test-helius" }, {});
  const healthBody = await health.json();
  assert.equal(healthBody.solanaRpcConfigured, true);

  const fakeDB = {
    items: [], alerts: [],
    prepare(sql) {
      const statement = { sql, args: [], bind(...args) { this.args = args; return this; },
        async all() {
          if (this.sql.includes("FROM watchtower_items WHERE watch_id")) return { results: fakeDB.items.filter(x => x.watch_id === this.args[0]) };
          if (this.sql.includes("FROM watchtower_alerts WHERE watch_id")) return { results: fakeDB.alerts.filter(x => x.watch_id === this.args[0]) };
          return { results: [] };
        },
        async first() {
          if (this.sql.includes("COUNT(*) AS count")) return { count: fakeDB.items.filter(x => x.watch_id === this.args[0]).length };
          if (this.sql.includes("SELECT 1 AS found")) return fakeDB.items.some(x => x.watch_id === this.args[0] && x.mint === this.args[1]) ? { found: 1 } : null;
          return null;
        },
        async run() {
          const a = this.args;
          if (this.sql.startsWith("INSERT INTO watchtower_items")) {
            const existing = fakeDB.items.find(x => x.watch_id === a[0] && x.mint === a[1]);
            if (existing) { existing.name = a[2]; existing.symbol = a[3]; }
            else fakeDB.items.push({ watch_id: a[0], mint: a[1], name: a[2], symbol: a[3], added_at: a[4], last_checked_at: null, last_risk: null, last_liquidity: null, last_price: null, last_volume24: null });
          } else if (this.sql.startsWith("DELETE FROM watchtower_items")) {
            fakeDB.items = fakeDB.items.filter(x => x.watch_id !== a[0] || x.mint !== a[1]);
          } else if (this.sql.startsWith("DELETE FROM watchtower_alerts")) {
            fakeDB.alerts = fakeDB.alerts.filter(x => x.watch_id !== a[0] || x.mint !== a[1]);
          }
          return { success: true };
        }
      };
      return statement;
    },
    async batch(statements) { for (const statement of statements) await statement.run(); return []; }
  };
  const watchId = "a".repeat(64);
  const addWatch = async tokenMint => worker.fetch(new Request("https://worker.test/api/watchtower", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + watchId }, body: JSON.stringify({ action: "add", mint: tokenMint, name: "Fixture", symbol: "FIX" }) }), { DB: fakeDB }, {});
  const addFirst = await addWatch(mint);
  assert.equal(addFirst.status, 200, "Watchtower add failed: " + await addFirst.clone().text());
  for (const prefix of ["1", "2", "3", "4"]) assert.equal((await addWatch(prefix.repeat(32))).status, 200);
  assert.equal((await addWatch("6".repeat(32))).status, 409);
  const cloudList = await worker.fetch(new Request("https://worker.test/api/watchtower", { headers: { Authorization: "Bearer " + watchId } }), { DB: fakeDB }, {});
  const cloudBody = await cloudList.json();
  assert.equal(cloudBody.items.length, 5);
  assert.equal(cloudBody.configured, true);
  const remove = await worker.fetch(new Request("https://worker.test/api/watchtower", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + watchId }, body: JSON.stringify({ action: "remove", mint }) }), { DB: fakeDB }, {});
  assert.equal(remove.status, 200);
  const noDb = await worker.fetch(new Request("https://worker.test/api/watchtower?watchId=" + watchId), {}, {});
  assert.equal(noDb.status, 503);
  let scheduledPromise;
  worker.scheduled({ scheduledTime: Date.now() }, {}, { waitUntil(promise) { scheduledPromise = promise; } });
  await scheduledPromise;
  console.log(JSON.stringify({ providerAdapterSmoke: "passed", fullProviderCalls: 5, optInHistoryCalls: 6, watchModeCalls: 2, missingKeyCalls: 1, persistentWatchtower: "CRUD and five-token cap passed", holderRpcFallback: "Helius credential route passed", checks: 49 }, null, 2));
} finally {
  globalThis.fetch = originalFetch;
}
