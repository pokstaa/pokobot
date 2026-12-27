const cache = new Map();
const inFlight = new Map();
const CACHE_LIMIT = 160;
const MAX_STALE_MS = 5 * 60 * 1000;
const CIRCUIT_FAILURE_THRESHOLD = 3;
const CIRCUIT_OPEN_MS = 15 * 1000;
const circuit = { failures: 0, openUntil: 0, probeInFlight: false };
const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function reply(body, status, cors, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...cors,
      ...extra
    }
  });
}

function cached(key, ttl) {
  const hit = cache.get(key);
  if (!hit || Date.now() - hit.at > ttl) return null;
  return { body: hit.body, cachedAt: hit.at, dataAsOf: hit.dataAsOf || null, remaining: hit.remaining || null };
}

function staleCached(key) {
  const hit = cache.get(key);
  if (!hit || Date.now() - hit.at > MAX_STALE_MS) return null;
  return {
    body: hit.body,
    cachedAt: hit.at,
    dataAsOf: hit.dataAsOf || null,
    remaining: hit.remaining || null,
    ageMs: Date.now() - hit.at
  };
}

function remember(key, body, metadata = {}) {
  cache.set(key, { at: Date.now(), body, dataAsOf: metadata.dataAsOf || null, remaining: metadata.remaining || null });
  if (cache.size > CACHE_LIMIT) {
    const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at).slice(0, 32);
    for (const [key] of oldest) cache.delete(key);
  }
}

function queryValue(url, key, fallback, max = 80) {
  return String(url.searchParams.get(key) || fallback || "").trim().slice(0, max);
}

async function upstream(path, key, ttl, env) {
  const hit = cached(key, ttl);
  if (hit) return { ...hit, cached: true, stale: false, status: 200 };

  const staleResult = reason => {
    const previous = staleCached(key);
    return previous ? {
      body: previous.body,
      cached: true,
      stale: true,
      staleAgeMs: previous.ageMs,
      cachedAt: previous.cachedAt,
      dataAsOf: previous.dataAsOf,
      remaining: previous.remaining,
      staleReason: reason ? String(reason).slice(0, 120) : null,
      status: 200
    } : null;
  };

  if (Date.now() < circuit.openUntil) {
    const fallback = staleResult("Provider circuit breaker open");
    if (fallback) return fallback;
    const error = new Error("PumpData circuit breaker is open; no fresh or safely cached response is available.");
    error.status = 503;
    error.retryAfter = Math.max(1, Math.ceil((circuit.openUntil - Date.now()) / 1000));
    throw error;
  }
  if (inFlight.has(key)) return inFlight.get(key);
  if (circuit.probeInFlight) {
    const fallback = staleResult("Provider recovery probe in progress");
    if (fallback) return fallback;
    const error = new Error("PumpData recovery probe is already in progress.");
    error.status = 503;
    error.retryAfter = 5;
    throw error;
  }

  const task = (async () => {
    if (!env.PUMPDATA_API_KEY && env.PUMPDATA_UPSTREAM_LIMITER) {
      const allowed = await env.PUMPDATA_UPSTREAM_LIMITER.limit({ key: "pumpdata-shared-egress" });
      if (!allowed.success) {
        const error = new Error("Shared PumpData free-tier budget reached; cached responses remain available. Retry shortly.");
        error.status = 429;
        error.retryAfter = 60;
        throw error;
      }
    }
    const headers = { Accept: "application/json" };
    if (env.PUMPDATA_API_KEY) headers["x-api-key"] = env.PUMPDATA_API_KEY;
    // PumpData requires the explicit /free prefix for unauthenticated free-tier calls.
    // With a configured key, use the normal endpoint and authenticate via x-api-key.
    const upstreamPath = env.PUMPDATA_API_KEY ? path : "/free" + path;
    const response = await fetch("https://pumpdata.fun" + upstreamPath, {
      headers,
      signal: AbortSignal.timeout(8500)
    });
    const text = await response.text();
    let body;
    try { body = JSON.parse(text); }
    catch { throw new Error("PumpData returned non-JSON data (HTTP " + response.status + ")"); }
    if (!response.ok) {
      const error = new Error(body?.error || body?.message || "PumpData HTTP " + response.status);
      error.status = response.status;
      error.providerCode = body?.code || null;
      error.retryAfter = response.headers.get("Retry-After") || body?.retry_after_s || null;
      throw error;
    }
    const dataAsOf = response.headers.get("X-Data-As-Of") || null;
    const remaining = response.headers.get("X-RateLimit-Remaining") || null;
    remember(key, body, { dataAsOf, remaining });
    circuit.failures = 0;
    circuit.openUntil = 0;
    return {
      body,
      cached: false,
      stale: false,
      status: 200,
      cachedAt: Date.now(),
      dataAsOf,
      remaining
    };
  })();

  inFlight.set(key, task);
  if (circuit.openUntil > 0) circuit.probeInFlight = true;
  try {
    return await task;
  } catch (error) {
    if (error.status !== 429) {
      circuit.failures += 1;
      if (circuit.failures >= CIRCUIT_FAILURE_THRESHOLD) circuit.openUntil = Date.now() + CIRCUIT_OPEN_MS;
    }
    const fallback = staleResult(error.message || "Provider unavailable");
    if (fallback) return fallback;
    throw error;
  } finally {
    inFlight.delete(key);
    circuit.probeInFlight = false;
  }
}

export async function handleFreeProviderRequest(request, env, cors) {
  const url = new URL(request.url);
  if (request.method !== "GET") return reply({ ok: false, error: "GET only" }, 405, cors, { Allow: "GET" });

  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (env.PUMPDATA_RATE_LIMITER) {
    const limit = await env.PUMPDATA_RATE_LIMITER.limit({ key: ip });
    if (!limit.success) return reply({ ok: false, error: "Free-provider request limit reached. Retry shortly." }, 429, cors, { "Retry-After": "60" });
  }

  const route = url.pathname.replace(/^\/api\/free\/pumpdata\/?/, "");
  let path, key, ttl = 15000;

  if (route === "trending") {
    const window = queryValue(url, "window", "6h", 3);
    if (!["1h", "6h", "12h"].includes(window)) return reply({ ok: false, error: "window must be 1h, 6h or 12h" }, 400, cors);
    path = "/trending.json?window=" + encodeURIComponent(window);
    key = "trending:" + window;
    ttl = 20000;
  } else if (route === "launches") {
    const since = queryValue(url, "t", "", 40);
    const params = new URLSearchParams();
    params.set("price", "1");
    if (since) params.set("t", since);
    path = "/launches/since.json?" + params.toString();
    key = "launches:" + since;
    ttl = 5000;
  } else if (route === "events") {
    const since = queryValue(url, "since", "", 40);
    const kinds = queryValue(url, "kinds", "create,graduation,migration,dev_sell", 80);
    path = "/events/since.json" + (since ? "?since=" + encodeURIComponent(since) + "&kinds=" + encodeURIComponent(kinds) : "?kinds=" + encodeURIComponent(kinds));
    key = "events:" + since + ":" + kinds;
    ttl = 3000;
  } else if (route === "check") {
    const mint = queryValue(url, "mint", "", 44);
    if (!MINT_RE.test(mint)) return reply({ ok: false, error: "Valid Solana mint required" }, 400, cors);
    path = "/check/" + encodeURIComponent(mint) + ".json";
    key = "check:" + mint;
    ttl = 60000;
  } else if (route === "wallet" || route === "funding") {
    const address = queryValue(url, "address", "", 44);
    if (!ADDRESS_RE.test(address)) return reply({ ok: false, error: "Valid Solana wallet address required" }, 400, cors);
    path = route === "wallet"
      ? "/wallet/" + encodeURIComponent(address) + ".json"
      : "/wallet/" + encodeURIComponent(address) + "/funding.json";
    key = route + ":" + address;
    ttl = 120000;
  } else if (route === "price") {
    const mints = queryValue(url, "mints", "", 2400).split(",").map(x => x.trim()).filter(Boolean);
    if (!mints.length || mints.length > 50 || mints.some(x => !MINT_RE.test(x))) return reply({ ok: false, error: "Supply 1–50 valid comma-separated Solana mints" }, 400, cors);
    path = "/price.json?mints=" + encodeURIComponent(mints.join(","));
    key = "price:" + mints.join(",");
    ttl = 3000;
  } else if (route === "candles") {
    const mint = queryValue(url, "mint", "", 44);
    const res = queryValue(url, "res", "1m", 3);
    if (!MINT_RE.test(mint)) return reply({ ok: false, error: "Valid Solana mint required" }, 400, cors);
    if (!["1s", "1m", "5m", "1h"].includes(res)) return reply({ ok: false, error: "res must be 1s, 1m, 5m or 1h" }, 400, cors);
    const from = queryValue(url, "from", "", 20), to = queryValue(url, "to", "", 20);
    const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit")) || 500));
    const params = new URLSearchParams({ res, limit: String(limit) });
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    path = "/candles/" + encodeURIComponent(mint) + ".json?" + params.toString();
    key = "candles:" + mint + ":" + params.toString();
    ttl = 10000;
  } else {
    return reply({ ok: false, error: "Unknown free PumpData route" }, 404, cors);
  }

  try {
    const result = await upstream(path, key, ttl, env);
    return reply({
      ok: true,
      provider: "PumpData",
      endpoint: route,
      cached: result.cached,
      stale: result.stale === true,
      staleAgeMs: result.staleAgeMs || null,
      staleReason: result.staleReason || null,
      fetchedAt: result.cachedAt ? new Date(result.cachedAt).toISOString() : new Date().toISOString(),
      dataAsOf: result.dataAsOf || null,
      rateLimitRemaining: result.remaining || null,
      data: result.body
    }, 200, cors, { "Cache-Control": "public, max-age=2, stale-while-revalidate=8" });
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : 502;
    return reply({
      ok: false,
      provider: "PumpData",
      endpoint: route,
      error: String(error.message || "Provider unavailable").slice(0, 200),
      providerCode: error.providerCode || null,
      retryAfter: error.retryAfter || null
    }, status, cors, error.retryAfter ? { "Retry-After": String(error.retryAfter) } : {});
  }
}

export async function freeProviderHealth(env) {
  const checks = await Promise.all([
    (async () => {
      const started = Date.now();
      try {
        const response = await fetch("https://pumpdata.fun/status.json", { signal: AbortSignal.timeout(5000) });
        const body = response.ok ? await response.json() : null;
        return { provider: "PumpData", ok: response.ok, status: response.status, latencyMs: Date.now() - started, dataAsOf: body?.data_as_of || body?.dataAsOf || null };
      } catch (error) {
        return { provider: "PumpData", ok: false, latencyMs: Date.now() - started, error: String(error.message || "unavailable").slice(0, 120) };
      }
    })(),
    (async () => {
      const started = Date.now();
      try {
        const response = await fetch("https://solana-rpc.publicnode.com", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSlot", params: [{ commitment: "processed" }] }),
          signal: AbortSignal.timeout(5000)
        });
        const body = response.ok ? await response.json() : null;
        const ok = response.ok && Number.isFinite(Number(body?.result));
        return { provider: "PublicNode Solana RPC", ok, status: response.status, slot: ok ? body.result : null, latencyMs: Date.now() - started };
      } catch (error) {
        return { provider: "PublicNode Solana RPC", ok: false, latencyMs: Date.now() - started, error: String(error.message || "unavailable").slice(0, 120) };
      }
    })(),
    (async () => {
      const started = Date.now();
      try {
        const response = await fetch("https://api.dexscreener.com/token-profiles/latest/v1", { signal: AbortSignal.timeout(5000) });
        const body = response.ok ? await response.json() : null;
        const count = Array.isArray(body) ? body.filter(item => item?.chainId === "solana").length : 0;
        return { provider: "DexScreener", ok: response.ok && Array.isArray(body), status: response.status, solanaProfiles: count, latencyMs: Date.now() - started };
      } catch (error) {
        return { provider: "DexScreener", ok: false, latencyMs: Date.now() - started, error: String(error.message || "unavailable").slice(0, 120) };
      }
    })()
  ]);
  return { ok: checks.some(check => check.ok), checkedAt: new Date().toISOString(), freeProviders: checks, pumpDataKeyConfigured: !!env.PUMPDATA_API_KEY };
}
