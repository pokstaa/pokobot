const NEW_POOLS_URL = "https://api.geckoterminal.com/api/v2/networks/solana/new_pools?page=1&include=base_token";
const TRENDING_POOLS_URL = "https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?page=1&include=base_token";
const FEED_FRESH_MS = 8_000;
const FEED_STALE_MS = 90_000;
const POOL_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const feedCache = { at: 0, body: null };
let feedInflight = null;
const candleCache = new Map();
const candleInflight = new Map();

function num(value) { const n = Number(value); return Number.isFinite(n) ? n : 0; }

export function coinsFromGecko(payload) {
  if (!payload || !Array.isArray(payload.data)) return [];
  const tokenMap = Object.fromEntries((payload.included || []).map(item => [item.id, item]));
  return payload.data.map(pool => {
    const a = pool?.attributes || {};
    const relation = pool?.relationships?.base_token?.data?.id || "";
    const mint = relation.includes("_") ? relation.split("_").slice(1).join("_") : "";
    const token = tokenMap[relation] || tokenMap["solana_" + mint] || {};
    const ta = token.attributes || {};
    const change = Number(a.price_change_percentage?.h24);
    return {
      mint, pool: a.address || String(pool?.id || "").split("_").slice(1).join("_") || "",
      name: ta.name || a.name?.split(" / ")[0] || "Unknown token", symbol: ta.symbol || "",
      price: num(a.base_token_price_usd), priceNative: num(a.base_token_price_native_currency),
      quoteSymbol: "SOL", liquidity: num(a.reserve_in_usd), volume: num(a.volume_usd?.h24),
      change: Number.isFinite(change) ? change : null, created: a.pool_created_at || a.created_at || null,
      source: "GeckoTerminal", image: ta.image_url || ta.image || null,
      marketCap: num(a.market_cap_usd), fdv: num(a.fdv_usd), txns: a.transactions?.h24 || null,
      socials: [], description: typeof ta.description === "string" ? ta.description : ""
    };
  }).filter(coin => coin.mint && coin.pool);
}

function reply(body, status, cors, cacheControl) {
  return new Response(JSON.stringify(body), { status, headers: {
    "Content-Type": "application/json; charset=utf-8", "Cache-Control": cacheControl, ...cors
  }});
}

async function readGecko(url, fetchImpl) {
  const response = await fetchImpl(url, {
    headers: { Accept: "application/json" }, signal: AbortSignal.timeout(7_000),
    cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 8, "300-399": 0, "400-499": 5, "500-599": 0 } }
  });
  if (!response.ok) { const error = new Error("GeckoTerminal HTTP " + response.status); error.status = response.status; throw error; }
  return response.json();
}

async function loadFeed(fetchImpl) {
  const [newResult, trendingResult] = await Promise.allSettled([
    readGecko(NEW_POOLS_URL, fetchImpl), readGecko(TRENDING_POOLS_URL, fetchImpl)
  ]);
  const newPairs = newResult.status === "fulfilled" ? coinsFromGecko(newResult.value) : [];
  const trending = trendingResult.status === "fulfilled" ? coinsFromGecko(trendingResult.value) : [];
  if (!newPairs.length && !trending.length) {
    const status = newResult.status === "rejected" ? newResult.reason?.status : trendingResult.reason?.status;
    const error = new Error("GeckoTerminal market feed unavailable"); error.status = status || 502; throw error;
  }
  return { ok: true, source: "GeckoTerminal", partial: !newPairs.length || !trending.length, newPairs, trending };
}

export async function handleMarketFeed(request, cors, fetchImpl = fetch, now = Date.now()) {
  if (request.method !== "GET") return reply({ ok: false, error: "GET only" }, 405, cors, "no-store");
  if (feedCache.body && now - feedCache.at < FEED_FRESH_MS) {
    return reply({ ...feedCache.body, cached: true, stale: false, ageMs: now - feedCache.at, fetchedAt: new Date(feedCache.at).toISOString() }, 200, cors, "public, max-age=8, stale-while-revalidate=30");
  }
  if (!feedInflight) feedInflight = loadFeed(fetchImpl).finally(() => { feedInflight = null; });
  try {
    const body = await feedInflight;
    feedCache.at = now; feedCache.body = body;
    return reply({ ...body, cached: false, stale: false, ageMs: 0, fetchedAt: new Date(now).toISOString() }, 200, cors, "public, max-age=8, stale-while-revalidate=30");
  } catch (error) {
    if (feedCache.body && now - feedCache.at < FEED_STALE_MS) {
      return reply({ ...feedCache.body, cached: true, stale: true, ageMs: now - feedCache.at, fetchedAt: new Date(feedCache.at).toISOString(), staleReason: String(error.message || "upstream unavailable").slice(0, 140) }, 200, cors, "public, max-age=5, stale-while-revalidate=30");
    }
    const status = error.status === 429 ? 429 : 503;
    return reply({ ok: false, source: "GeckoTerminal", error: "Market feed unavailable" }, status, cors, "no-store");
  }
}

const CANDLE_FRESH_MS = 15_000;
const CANDLE_STALE_MS = 180_000;
const TIMEFRAMES = new Set(["minute", "hour", "day"]);
const AGGREGATES = new Set([1, 5, 15, 30]);

export async function handleOhlcv(request, cors, fetchImpl = fetch, now = Date.now()) {
  if (request.method !== "GET") return reply({ ok: false, error: "GET only" }, 405, cors, "no-store");
  const url = new URL(request.url);
  const pool = String(url.searchParams.get("pool") || "").trim();
  const timeframe = String(url.searchParams.get("timeframe") || "");
  const aggregate = Number(url.searchParams.get("aggregate") || "");
  if (!POOL_RE.test(pool) || !TIMEFRAMES.has(timeframe) || !AGGREGATES.has(aggregate)) {
    return reply({ ok: false, error: "Valid pool, timeframe and aggregate are required" }, 400, cors, "no-store");
  }

  const key = pool + "|" + timeframe + "|" + aggregate;
  const hit = candleCache.get(key);
  if (hit && now - hit.at < CANDLE_FRESH_MS) {
    return reply({ ok: true, source: "GeckoTerminal", cached: true, stale: false, ageMs: now - hit.at, data: hit.data }, 200, cors, "public, max-age=15, stale-while-revalidate=45");
  }

  if (!candleInflight.has(key)) {
    const upstream = "https://api.geckoterminal.com/api/v2/networks/solana/pools/" +
      encodeURIComponent(pool) + "/ohlcv/" + timeframe +
      "?aggregate=" + aggregate + "&limit=100&currency=usd&token=base";
    const task = (async () => {
      const response = await fetchImpl(upstream, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(8_000),
        cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 15, "404": 10, "429": 5, "500-599": 0 } }
      });
      if (!response.ok) {
        const error = new Error("GeckoTerminal candles HTTP " + response.status);
        error.status = response.status;
        throw error;
      }
      const payload = await response.json();
      const data = payload?.data;
      if (!Array.isArray(data?.attributes?.ohlcv_list)) throw new Error("GeckoTerminal candles were empty");
      return data;
    })().finally(() => candleInflight.delete(key));
    candleInflight.set(key, task);
  }

  try {
    const data = await candleInflight.get(key);
    candleCache.set(key, { at: now, data });
    if (candleCache.size > 200) candleCache.delete(candleCache.keys().next().value);
    return reply({ ok: true, source: "GeckoTerminal", cached: false, stale: false, ageMs: 0, data }, 200, cors, "public, max-age=15, stale-while-revalidate=45");
  } catch (error) {
    if (hit && now - hit.at < CANDLE_STALE_MS) {
      return reply({ ok: true, source: "GeckoTerminal", cached: true, stale: true, ageMs: now - hit.at, data: hit.data, staleReason: String(error.message || "upstream unavailable").slice(0, 140) }, 200, cors, "public, max-age=5, stale-while-revalidate=30");
    }
    const status = error.status === 404 ? 404 : error.status === 429 ? 429 : 503;
    return reply({ ok: false, source: "GeckoTerminal", error: "Historical candles unavailable" }, status, cors, "no-store");
  }
}
