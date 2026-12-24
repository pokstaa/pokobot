// Vercel serverless proxy for Birdeye's Solana holder-profile endpoint.
// Configure BIRDEYE_API_KEY in Vercel Project Settings -> Environment Variables.
// The key is only read server-side and is never sent to the browser.
const CACHE_TTL_MS = 45_000;
const MIN_REQUEST_GAP_MS = 1_000;
const MAX_REQUESTS_PER_MINUTE = 20;
const cache = new Map();
const recent = new Map();
let lastUpstreamAt = 0;

function reply(res, status, body) {
  res.status(status).setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "private, max-age=15, stale-while-revalidate=30");
  return res.end(JSON.stringify(body));
}

function validMint(value) {
  return typeof value === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return reply(res, 405, { error: "Method not allowed" });
  }

  const mint = String(req.query?.token_address || "");
  if (!validMint(mint)) return reply(res, 400, { error: "A valid Solana token_address is required" });

  const apiKey = process.env.BIRDEYE_API_KEY;
  if (!apiKey) return reply(res, 503, { error: "Holder profile provider is not configured" });

  const now = Date.now();
  const cached = cache.get(mint);
  if (cached && now - cached.at < CACHE_TTL_MS) {
    res.setHeader("X-POKOBOT-Cache", "HIT");
    return reply(res, 200, cached.data);
  }

  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
  const bucket = recent.get(ip) || [];
  const active = bucket.filter(t => now - t < 60_000);
  if (active.length >= MAX_REQUESTS_PER_MINUTE) return reply(res, 429, { error: "Rate limit exceeded; retry shortly" });
  active.push(now);
  recent.set(ip, active);

  const wait = Math.max(0, MIN_REQUEST_GAP_MS - (now - lastUpstreamAt));
  if (wait) await new Promise(resolve => setTimeout(resolve, wait));
  lastUpstreamAt = Date.now();

  try {
    const url = new URL("https://public-api.birdeye.so/token/v1/holder-profile");
    url.searchParams.set("token_address", mint);
    url.searchParams.set("interval", "1h");
    url.searchParams.set("ui_amount_mode", "scaled");
    url.searchParams.set("include_zero_balance", "false");
    const upstream = await fetch(url, {
      headers: { "X-API-KEY": apiKey, "x-chain": "solana", "accept": "application/json" },
      signal: AbortSignal.timeout(10_000)
    });
    const payload = await upstream.json().catch(() => null);
    if (!upstream.ok) {
      const status = upstream.status === 401 || upstream.status === 403 ? 502 : upstream.status;
      return reply(res, status, { error: "Birdeye holder profile request failed", provider_status: upstream.status });
    }
    if (!payload || typeof payload !== "object" || payload.success === false) {
      return reply(res, 502, { error: "Birdeye returned an invalid holder profile response" });
    }
    cache.set(mint, { at: Date.now(), data: payload });
    if (cache.size > 250) {
      const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at).slice(0, 50);
      for (const [key] of oldest) cache.delete(key);
    }
    return reply(res, 200, payload);
  } catch (error) {
    return reply(res, 502, { error: "Unable to reach Birdeye holder profile" });
  }
};
