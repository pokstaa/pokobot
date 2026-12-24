// Keyless on-chain holder profile for Solana SPL Token + Token-2022 mints.
// Uses public shared RPC endpoints; no Birdeye/Helius key or paid subscription.
const CACHE_TTL_MS = 60_000;
const MAX_REQUESTS_PER_MINUTE = 8;
const TOKEN_PROGRAMS = [
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
];
const RPC_ENDPOINTS = [
  "https://solana-rpc.publicnode.com",
  "https://api.mainnet.solana.com"
];
const cache = new Map();
const recent = new Map();

function reply(res, status, body) {
  res.status(status);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=30, stale-while-revalidate=30");
  return res.end(JSON.stringify(body));
}
function validMint(value) {
  return typeof value === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
}
async function rpc(method, params) {
  let lastError;
  for (const endpoint of RPC_ENDPOINTS) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(18_000)
      });
      if (!response.ok) throw new Error("RPC HTTP " + response.status);
      const payload = await response.json();
      if (payload.error) throw new Error(payload.error.message || "RPC error");
      return payload.result;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("All public RPC endpoints failed");
}
function tokenAccounts(programId, mint) {
  return rpc("getProgramAccounts", [programId, {
    commitment: "confirmed",
    encoding: "jsonParsed",
    filters: [{ memcmp: { offset: 0, bytes: mint } }]
  }]);
}
function uiAmount(raw, decimals) {
  const value = BigInt(raw || "0");
  const base = 10n ** BigInt(decimals);
  const whole = value / base;
  const fraction = (value % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  return fraction ? whole.toString() + "." + fraction : whole.toString();
}
module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return reply(res, 405, { error: "Method not allowed" });
  }
  const mint = String(req.query?.token_address || "");
  if (!validMint(mint)) return reply(res, 400, { error: "A valid Solana token_address is required" });

  const now = Date.now();
  const cached = cache.get(mint);
  if (cached && now - cached.at < CACHE_TTL_MS) {
    res.setHeader("X-POKOBOT-Cache", "HIT");
    return reply(res, 200, cached.data);
  }
  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
  const active = (recent.get(ip) || []).filter(t => now - t < 60_000);
  if (active.length >= MAX_REQUESTS_PER_MINUTE) {
    return reply(res, 429, { error: "Holder scan limit reached. Retry in a minute." });
  }
  active.push(now);
  recent.set(ip, active);

  try {
    const [classic, token2022, supplyResult] = await Promise.all([
      tokenAccounts(TOKEN_PROGRAMS[0], mint),
      tokenAccounts(TOKEN_PROGRAMS[1], mint),
      rpc("getTokenSupply", [mint, { commitment: "confirmed" }])
    ]);
    if (!Array.isArray(classic) || !Array.isArray(token2022)) {
      throw new Error("RPC did not return complete token-account scans");
    }
    const supplyInfo = supplyResult?.value;
    if (!supplyInfo?.amount || !Number.isInteger(supplyInfo.decimals)) {
      throw new Error("Token supply is unavailable");
    }
    const supply = BigInt(supplyInfo.amount);
    const wallets = new Map();
    let scannedAccounts = 0;
    for (const account of [...classic, ...token2022]) {
      const info = account?.account?.data?.parsed?.info;
      const owner = info?.owner;
      const raw = info?.tokenAmount?.amount;
      if (!owner || !raw) continue;
      scannedAccounts++;
      const amount = BigInt(raw);
      if (amount <= 0n) continue;
      wallets.set(owner, (wallets.get(owner) || 0n) + amount);
    }
    const ranked = [...wallets.entries()].sort((a, b) => a[1] === b[1] ? 0 : a[1] > b[1] ? -1 : 1);
    const pct = amount => supply > 0n ? Number((amount * 100000n) / supply) / 1000 : null;
    const top10 = ranked.slice(0, 10).reduce((sum, item) => sum + item[1], 0n);
    const data = {
      success: true,
      source: "Solana public RPC · on-chain",
      coverage: "complete-visible-token-accounts",
      holder_count: wallets.size,
      top10_percent: pct(top10),
      scanned_accounts: scannedAccounts,
      decimals: supplyInfo.decimals,
      top_holders: ranked.slice(0, 20).map(([owner, amount]) => ({
        owner,
        amount: uiAmount(amount.toString(), supplyInfo.decimals),
        percent_of_supply: pct(amount)
      })),
      fetched_at: new Date().toISOString()
    };
    cache.set(mint, { at: Date.now(), data });
    if (cache.size > 100) {
      const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at).slice(0, 25);
      for (const [key] of oldest) cache.delete(key);
    }
    return reply(res, 200, data);
  } catch (error) {
    return reply(res, 503, {
      error: "Public RPC could not complete this holder scan. No partial holder totals were returned.",
      detail: String(error?.message || "RPC unavailable")
    });
  }
};
