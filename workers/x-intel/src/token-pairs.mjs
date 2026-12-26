const cache = new Map();
const inFlight = new Map();
const CACHE_TTL_MS = 20_000;
const CACHE_LIMIT = 200;
const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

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

export async function handleTokenPairsRequest(request, cors) {
  if (request.method !== "GET") return json({ ok: false, error: "GET only" }, 405, cors, { Allow: "GET" });
  const url = new URL(request.url);
  const pathMatch = url.pathname.match(/^\/token-pairs\/v1\/solana\/([^/]+)$/);
  const mint = String(pathMatch?.[1] || url.searchParams.get("mint") || "").trim();
  if (!MINT_RE.test(mint)) return json({ ok: false, error: "Valid Solana mint required" }, 400, cors);
  const now = Date.now();
  const hit = cache.get(mint);
  if (hit && now - hit.at < CACHE_TTL_MS) return json(hit.rows, 200, cors, { "X-POKOBOT-CACHE": "HIT" });
  if (inFlight.has(mint)) {
    try { return json(await inFlight.get(mint), 200, cors, { "X-POKOBOT-CACHE": "COALESCED" }); }
    catch (error) { return json({ ok: false, error: String(error.message || "Pair provider unavailable").slice(0, 160) }, 502, cors); }
  }
  const task = (async () => {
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
    return rows.filter(row => row && row.chainId === "solana" && typeof row.pairAddress === "string" && MINT_RE.test(row.pairAddress)).slice(0, 30);
  })();
  inFlight.set(mint, task);
  try {
    const rows = await task;
    cache.set(mint, { at: Date.now(), rows });
    if (cache.size > CACHE_LIMIT) {
      const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at).slice(0, 40);
      for (const [key] of oldest) cache.delete(key);
    }
    return json(rows, 200, cors, { "X-POKOBOT-CACHE": "MISS" });
  } catch (error) {
    return json({ ok: false, error: String(error.message || "Pair provider unavailable").slice(0, 160) }, 502, cors);
  } finally {
    inFlight.delete(mint);
  }
}
