const cache = new Map();
const inFlight = new Map();
const CACHE_TTL_MS = 20_000;
const STALE_TTL_MS = 5 * 60_000;
const CACHE_LIMIT = 200;
const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const POOL_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function json(body, status, cors, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": status === 200 ? "public, max-age=10, stale-while-revalidate=20" : "no-store",
      ...cors,
      ...headers
    }
  });
}

function tokenAddress(id, item) {
  const address = item?.attributes?.address;
  if (typeof address === "string" && MINT_RE.test(address)) return address;
  const value = String(id || "");
  const candidate = value.startsWith("solana_") ? value.slice(7) : "";
  return MINT_RE.test(candidate) ? candidate : "";
}

function coinsFromGeckoPools(payload, mint) {
  if (!Array.isArray(payload?.data)) return [];
  const included = new Map((payload.included || []).map(item => [item.id, item]));
  const rows = [];
  for (const pool of payload.data) {
    const attributes = pool?.attributes || {};
    const address = String(attributes.address || "");
    if (!POOL_RE.test(address)) continue;
    const relationships = pool?.relationships || {};
    const baseId = relationships.base_token?.data?.id || "";
    const quoteId = relationships.quote_token?.data?.id || "";
    const baseItem = included.get(baseId);
    const quoteItem = included.get(quoteId);
    const baseAddress = tokenAddress(baseId, baseItem);
    const quoteAddress = tokenAddress(quoteId, quoteItem);
    if (baseAddress !== mint && quoteAddress !== mint) continue;

    const targetIsBase = baseAddress === mint;
    const target = targetIsBase ? baseItem : quoteItem;
    const other = targetIsBase ? quoteItem : baseItem;
    const targetAttributes = target?.attributes || {};
    const otherAttributes = other?.attributes || {};
    const numeric = value => {
      const parsed = Number(value);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    };
    rows.push({
      chainId: "solana",
      pairAddress: address,
      dexId: attributes.dex_id || "GeckoTerminal",
      url: "https://www.geckoterminal.com/solana/pools/" + encodeURIComponent(address),
      baseToken: {
        address: mint,
        name: targetAttributes.name || "Unknown token",
        symbol: targetAttributes.symbol || "TOKEN"
      },
      quoteToken: {
        address: targetIsBase ? quoteAddress : baseAddress,
        name: otherAttributes.name || "Unknown token",
        symbol: otherAttributes.symbol || "UNKNOWN"
      },
      liquidity: { usd: numeric(attributes.reserve_in_usd) },
      volume: { h24: numeric(attributes.volume_usd?.h24) },
      priceChange: { h24: targetIsBase ? Number(attributes.price_change_percentage?.h24) : null },
      info: { imageUrl: targetAttributes.image_url || null },
      source: "GeckoTerminal"
    });
  }
  return rows.sort((a, b) => (b.liquidity.usd || 0) - (a.liquidity.usd || 0)).slice(0, 30);
}

async function fetchDexPairs(mint) {
  const response = await fetch("https://api.dexscreener.com/token-pairs/v1/solana/" + encodeURIComponent(mint), {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000)
  });
  if (response.status === 404) return [];
  if (!response.ok) throw new Error("DexScreener token-pairs HTTP " + response.status);
  const raw = await response.text();
  if (raw.length > 1_500_000) throw new Error("DexScreener token-pairs response exceeded the 1.5 MB safety limit");
  let rows;
  try { rows = JSON.parse(raw); } catch { throw new Error("DexScreener token-pairs returned invalid JSON"); }
  if (!Array.isArray(rows)) throw new Error("DexScreener token-pairs returned an invalid response");
  return rows.filter(row => row && row.chainId === "solana" && typeof row.pairAddress === "string" && POOL_RE.test(row.pairAddress)).slice(0, 30);
}

async function fetchGeckoPairs(mint) {
  const endpoint = "https://api.geckoterminal.com/api/v2/networks/solana/tokens/" +
    encodeURIComponent(mint) + "/pools?page=1&include=base_token,quote_token";
  const response = await fetch(endpoint, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
    cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 15, "404": 10, "429": 5, "500-599": 0 } }
  });
  if (response.status === 404) return [];
  if (!response.ok) throw new Error("GeckoTerminal token-pools HTTP " + response.status);
  const raw = await response.text();
  if (raw.length > 1_500_000) throw new Error("GeckoTerminal token-pools response exceeded the 1.5 MB safety limit");
  let payload;
  try { payload = JSON.parse(raw); } catch { throw new Error("GeckoTerminal token-pools returned invalid JSON"); }
  return coinsFromGeckoPools(payload, mint);
}

function providerDiagnostic(error) {
  const message = String(error?.message || error || "Unknown provider error").slice(0, 160);
  const status = Number(message.match(/HTTP (\d{3})/)?.[1]) || null;
  return { ok: false, status, error: message };
}

async function loadPairs(mint) {
  let dexError = null;
  let dexVerifiedEmpty = false;
  try {
    const dexRows = await fetchDexPairs(mint);
    if (dexRows.length) return { rows: dexRows, source: "DexScreener" };
    dexVerifiedEmpty = true;
  } catch (error) {
    dexError = error;
  }

  try {
    const geckoRows = await fetchGeckoPairs(mint);
    if (geckoRows.length || !dexError) return { rows: geckoRows, source: "GeckoTerminal" };
  } catch (error) {
    if (dexVerifiedEmpty) return { rows: [], source: "DexScreener", degraded: { dexscreener: { ok: true, status: 200, error: null }, geckoterminal: providerDiagnostic(error) } };
    const diagnostics = {
      dexscreener: providerDiagnostic(dexError),
      geckoterminal: providerDiagnostic(error)
    };
    const combined = new Error("Pair providers unavailable");
    combined.code = "PAIR_PROVIDERS_UNAVAILABLE";
    combined.providers = diagnostics;
    throw combined;
  }
  if (dexVerifiedEmpty) return { rows: [], source: "DexScreener" };
  const unavailable = new Error("No pair provider returned a verified response");
  unavailable.code = "PAIR_PROVIDERS_UNAVAILABLE";
  unavailable.providers = { dexscreener: providerDiagnostic(dexError), geckoterminal: { ok: true, status: 200, error: null } };
  throw unavailable;
}

export async function handleTokenPairsRequest(request, cors) {
  if (request.method !== "GET") return json({ ok: false, error: "GET only" }, 405, cors, { Allow: "GET" });
  const url = new URL(request.url);
  const pathMatch = url.pathname.match(/^\/token-pairs\/v1\/solana\/([^/]+)$/);
  const mint = String(pathMatch?.[1] || url.searchParams.get("mint") || "").trim();
  if (!MINT_RE.test(mint)) return json({ ok: false, error: "Valid Solana mint required" }, 400, cors);
  const now = Date.now();
  const hit = cache.get(mint);
  if (hit && now - hit.at < CACHE_TTL_MS) {
    return json(hit.rows, 200, cors, { "X-POKOBOT-CACHE": "HIT", "X-POKOBOT-SOURCE": hit.source });
  }
  if (inFlight.has(mint)) {
    try {
      const result = await inFlight.get(mint);
      return json(result.rows, 200, cors, { "X-POKOBOT-CACHE": "COALESCED", "X-POKOBOT-SOURCE": result.source });
    } catch (error) {
      const stale = cache.get(mint);
      if (stale && now - stale.at < STALE_TTL_MS) {
        return json(stale.rows, 200, cors, { "X-POKOBOT-CACHE": "STALE", "X-POKOBOT-SOURCE": stale.source, "X-POKOBOT-STALE-AGE-MS": String(now - stale.at) });
      }
      return json({ ok: false, code: error.code || "PAIR_PROVIDERS_UNAVAILABLE", error: String(error.message || "Pair providers unavailable").slice(0, 200), providers: error.providers || null, retryable: true }, 502, cors);
    }
  }

  const task = loadPairs(mint);
  inFlight.set(mint, task);
  try {
    const result = await task;
    cache.set(mint, { at: Date.now(), rows: result.rows, source: result.source });
    if (cache.size > CACHE_LIMIT) {
      const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at).slice(0, 40);
      for (const [key] of oldest) cache.delete(key);
    }
    return json(result.rows, 200, cors, { "X-POKOBOT-CACHE": "MISS", "X-POKOBOT-SOURCE": result.source, ...(result.degraded ? { "X-POKOBOT-DEGRADED": "true" } : {}) });
  } catch (error) {
    const stale = cache.get(mint);
    if (stale && now - stale.at < STALE_TTL_MS) {
      return json(stale.rows, 200, cors, { "X-POKOBOT-CACHE": "STALE", "X-POKOBOT-SOURCE": stale.source, "X-POKOBOT-STALE-AGE-MS": String(now - stale.at) });
    }
    return json({ ok: false, code: error.code || "PAIR_PROVIDERS_UNAVAILABLE", error: String(error.message || "Pair providers unavailable").slice(0, 200), providers: error.providers || null, retryable: true }, 502, cors);
  } finally {
    inFlight.delete(mint);
  }
}
