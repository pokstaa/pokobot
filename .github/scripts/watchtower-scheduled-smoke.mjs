import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../../workers/x-intel/src/index.js", import.meta.url), "utf8");
const { default: worker } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
const mint = "So11111111111111111111111111111111111111112";
const watchId = "a".repeat(64);
const secondWatchId = "b".repeat(64);
const writes = [];
const aiCalls = [];
const originalFetch = globalThis.fetch;

const item = {
  watch_id: watchId, mint, name: "Fixture", symbol: "FIX",
  last_risk: 10, last_liquidity: 100000, last_price: 1, last_volume24: 1000
};
const secondItem = {
  watch_id: secondWatchId, mint, name: "Fixture", symbol: "FIX",
  last_risk: 12, last_liquidity: 110000, last_price: 1.1, last_volume24: 1200
};
const db = {
  prepare(sql) {
    let args = [];
    return {
      bind(...values) { args = values; return this; },
      async all() {
        if (sql.includes("SELECT mint,MAX(name)")) return { results: [{ mint, name: "Fixture", symbol: "FIX" }] };
        if (sql.includes("SELECT * FROM watchtower_items")) {
          const selectedWatchId = sql.includes("watch_id=?") ? args[1] : null;
          return { results: [item, secondItem].filter(row => !selectedWatchId || row.watch_id === selectedWatchId) };
        }
        return { results: [] };
      },
      async first() { return null; },
      async run() { writes.push({ sql, args }); return { success: true, meta: { changes: 1 } }; }
    };
  },
  async batch() { return []; }
};

globalThis.fetch = async input => {
  const url = new URL(typeof input === "string" ? input : input.url);
  let body = {};
  if (url.host === "api.rugcheck.xyz") {
    body = { score: 2200, score_normalised: 40, lpLockedPct: 70, risks: [{ name: "Fixture risk", level: "danger", description: "Scheduled test signal" }] };
  } else if (url.host === "public-api.birdeye.so") {
    body = { data: { price: 0.7, v24hUSD: 5000, liquidity: 70000, holder: 1200 } };
  } else {
    throw new Error("Unexpected scheduled upstream: " + url.href);
  }
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
};

try {
  const env = {
    DB: db,
    RUGCHECK_API_KEY: "test-rugcheck",
    BIRDEYE_API_KEY: "test-birdeye",
    AI_MODEL: "fixture-model",
    AI: { async run(model, input) { aiCalls.push({ model, input }); return { response: "AI interpretation based on fixture evidence." }; } }
  };
  const tasks = [];
  await worker.scheduled({ scheduledTime: Date.now() }, env, { waitUntil(promise) { tasks.push(promise); } });
  await Promise.all(tasks);
  const inserts = writes.filter(x => x.sql.includes("INSERT INTO watchtower_alerts"));
  const updates = writes.filter(x => x.sql.includes("UPDATE watchtower_items"));
  assert.equal(inserts.length, 8, "four threshold signals should be persisted for each watching device");
  assert.equal(updates.length, 2, "each device snapshot should be updated");
  assert.equal(aiCalls.length, 1, "one AI summary should cover all critical signals for a token scan");
  assert.ok(inserts.every(x => [watchId, secondWatchId].includes(x.args[0]) && x.args[1] === mint));
  assert.ok(inserts.every(x => x.args[6] === "AI interpretation based on fixture evidence."));
  assert.ok(inserts.every(x => JSON.parse(x.args[7]).sources.rugcheck.status === "available"));

  const beforeManual = writes.length;
  const manual = await worker.fetch(new Request("https://worker.test/api/watchtower", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + watchId },
    body: JSON.stringify({ action: "scan" })
  }), env, {});
  const manualBody = await manual.json();
  assert.equal(manual.status, 200);
  assert.equal(manualBody.action, "scan");
  assert.equal(writes.filter(x => x.sql.includes("INSERT INTO watchtower_alerts")).length, 12);
  assert.ok(writes.length > beforeManual);
  assert.ok(writes.some(x => x.sql.includes("DELETE FROM watchtower_alerts WHERE created_at<?")), "old Watchtower alerts should be pruned");
  console.log(JSON.stringify({ watchtowerScheduleSmoke: "passed", scheduledAlerts: inserts.length, aiInterpretations: aiCalls.length, manualScan: "passed", checks: 12 }, null, 2));
} finally {
  globalThis.fetch = originalFetch;
}
