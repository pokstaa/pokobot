import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../../workers/x-intel/src/index.js", import.meta.url), "utf8");
const { default: worker } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
const watchId = "a".repeat(64);
const mint = "So11111111111111111111111111111111111111112";
const state = { items: [], alerts: [], nextAlert: 1 };
const aiCalls = [];
const db = {
  prepare(sql) {
    return { bind(...args) {
      return {
        async all() {
          if (sql.includes("SELECT mint,MAX(name)")) {
            const cutoff = args[0];
            const due = new Map();
            for (const row of state.items) if (row.last_checked_at == null || row.last_checked_at <= cutoff) due.set(row.mint, { mint: row.mint, name: row.name, symbol: row.symbol });
            return { results: [...due.values()].slice(0, 10) };
          }
          if (sql.includes("FROM watchtower_items WHERE watch_id=?")) return { results: state.items.filter(x => x.watch_id === args[0]) };
          if (sql.includes("FROM watchtower_alerts WHERE watch_id=?")) return { results: state.alerts.filter(x => x.watch_id === args[0]).sort((a,b) => b.created_at-a.created_at).slice(0,50) };
          if (sql.includes("FROM watchtower_items WHERE mint=?")) return { results: state.items.filter(x => x.mint === args[0]) };
          throw new Error("Unexpected D1 all query: " + sql);
        },
        async first() {
          if (sql.includes("COUNT(*) AS count")) return { count: state.items.filter(x => x.watch_id === args[0]).length };
          if (sql.includes("SELECT 1 AS found")) return state.items.some(x => x.watch_id === args[0] && x.mint === args[1]) ? { found: 1 } : null;
          throw new Error("Unexpected D1 first query: " + sql);
        },
        async run() {
          if (sql.startsWith("INSERT INTO watchtower_items")) {
            const [id, token, name, symbol, added] = args;
            const old = state.items.find(x => x.watch_id === id && x.mint === token);
            if (old) { old.name = name; old.symbol = symbol; }
            else state.items.push({ watch_id:id, mint:token, name, symbol, added_at:added, last_checked_at:null, last_risk:null, last_liquidity:null, last_price:null, last_volume24:null });
            return { success:true };
          }
          if (sql.startsWith("DELETE FROM watchtower_items")) { state.items = state.items.filter(x => !(x.watch_id===args[0]&&x.mint===args[1])); return { success:true }; }
          if (sql.startsWith("DELETE FROM watchtower_alerts")) { state.alerts = state.alerts.filter(x => !(x.watch_id===args[0]&&x.mint===args[1])); return { success:true }; }
          if (sql.startsWith("INSERT INTO watchtower_alerts")) {
            const [id,token,created,severity,title,detail,summary,evidence] = args;
            state.alerts.push({ id:state.nextAlert++,watch_id:id,mint:token,created_at:created,severity,title,detail,ai_summary:summary,evidence_json:evidence });
            return { success:true };
          }
          if (sql.startsWith("UPDATE watchtower_items")) {
            const [checked,risk,liquidity,price,volume,id,token] = args;
            const row=state.items.find(x=>x.watch_id===id&&x.mint===token);
            if(row){row.last_checked_at=checked;if(risk!=null)row.last_risk=risk;if(liquidity!=null)row.last_liquidity=liquidity;if(price!=null)row.last_price=price;if(volume!=null)row.last_volume24=volume;}
            return { success:true };
          }
          throw new Error("Unexpected D1 run query: " + sql);
        }
      };
    }};
  },
  async batch(statements) { for (const statement of statements) await statement.run(); return []; }
};
let market = { risk:18, liquidity:125000, price:0.000012, volume:48000 };
const originalFetch = globalThis.fetch;
globalThis.fetch = async input => {
  const url = new URL(typeof input === "string" ? input : input.url);
  let body = {};
  if (url.host === "api.rugcheck.xyz") body = { score: 900, score_normalised: market.risk, lpLockedPct: 75, risks: [] };
  else if (url.host === "public-api.birdeye.so") body = { data: { price:market.price, liquidity:market.liquidity, v24hUSD:market.volume, fdv:200000, holder:1200 } };
  else throw new Error("Unexpected scheduled upstream: " + url.href);
  return new Response(JSON.stringify(body), { status:200, headers:{"Content-Type":"application/json"} });
};
try {
  const aiCalls = [];
  const env = { DB:db, BIRDEYE_API_KEY:"fixture-birdeye", AI_MODEL:"fixture-model", AI:{ async run(model,input){ aiCalls.push({model,input}); return { response:"AI interpretation: liquidity and risk deteriorated in the supplied provider observations; verify source freshness." }; } } };
  const origin = "https://pokstaa.github.io";
  const add = await worker.fetch(new Request("https://worker.test/api/watchtower", { method:"POST", headers:{Origin:origin,"Content-Type":"application/json",Authorization:"Bearer "+watchId}, body:JSON.stringify({action:"add",mint,name:"Fixture",symbol:"FIX"}) }), env, {});
  assert.equal(add.status,200);
  const initial = await worker.fetch(new Request("https://worker.test/api/watchtower",{headers:{Origin:origin,Authorization:"Bearer "+watchId}}),env,{});
  assert.equal((await initial.json()).items.length,1);
  let pending;
  await worker.scheduled({scheduledTime:Date.now()},env,{waitUntil(p){pending=p}});
  await pending;
  assert.equal(state.items[0].last_risk,18);
  market = { risk:45, liquidity:80000, price:0.000009, volume:200000 };
  pending=null;
  await worker.scheduled({scheduledTime:Date.now()+61*60*1000},env,{waitUntil(p){pending=p}});
  await pending;
  assert.ok(state.alerts.some(x=>x.title==="Liquidity dropped materially"));
  assert.ok(state.alerts.some(x=>x.title==="RugCheck risk score increased"));
  assert.ok(state.alerts.every(x=>x.ai_summary?.includes("AI interpretation")));
  assert.equal(aiCalls.length,1,"one AI call should summarize all signals for the token scan");
  const result = await worker.fetch(new Request("https://worker.test/api/watchtower",{headers:{Origin:origin,Authorization:"Bearer "+watchId}}),env,{});
  const data = await result.json();
  assert.equal(data.items.length,1);
  assert.ok(data.alerts.length>=2);
  console.log(JSON.stringify({ persistentWatchtower:"passed",scheduledScans:2,alerts:data.alerts.length,aiInterpretations:true,checks:10 },null,2));
} finally { globalThis.fetch=originalFetch; }
