// Fast two-stage, keyless Solana holder endpoint.
// ?mode=quick returns a clearly-labelled top-account sample.
// Default mode performs a complete token-account scan with compact binary data.
const CACHE_TTL_MS = 60_000;
const QUICK_CACHE_TTL_MS = 20_000;
const MAX_FULL_SCANS_PER_MINUTE = 4;
const MAX_QUICK_REQUESTS_PER_MINUTE = 20;
const TOKEN_PROGRAMS = [
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
];
const RPC_ENDPOINTS = ["https://solana-rpc.publicnode.com", "https://api.mainnet.solana.com"];
const cache = new Map();
const quickCache = new Map();
const recent = new Map();

function reply(res, status, body) {
  res.status(status);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=15, stale-while-revalidate=30");
  return res.end(JSON.stringify(body));
}
function validMint(value) {
  return typeof value === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
}
async function rpcAt(endpoint, method, params, timeoutMs = 10000) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) throw new Error("RPC HTTP " + response.status);
  const payload = await response.json();
  if (payload.error) throw new Error(payload.error.message || "RPC error");
  return payload.result;
}
async function rpc(method, params, timeoutMs = 10000) {
  let lastError;
  for (const endpoint of RPC_ENDPOINTS) {
    try { return await rpcAt(endpoint, method, params, timeoutMs); }
    catch (error) { lastError = error; }
  }
  throw lastError || new Error("All public RPC endpoints failed");
}
function base58(bytes) {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  const digits = [];
  for (let i = zeros; i < bytes.length; i++) {
    let carry = bytes[i];
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j] * 256;
      digits[j] = carry % 58;
      carry = Math.floor(carry / 58);
    }
    while (carry) { digits.push(carry % 58); carry = Math.floor(carry / 58); }
  }
  return "1".repeat(zeros) + digits.reverse().map(d => alphabet[d]).join("");
}
function uiAmount(raw, decimals) {
  const value = BigInt(raw || "0"), base = 10n ** BigInt(decimals);
  const whole = value / base;
  const fraction = (value % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  return fraction ? whole.toString() + "." + fraction : whole.toString();
}
function pct(amount, supply) {
  return supply > 0n ? Number((amount * 100000n) / supply) / 1000 : null;
}
function rateLimit(ip, now, quick) {
  const limit = quick ? MAX_QUICK_REQUESTS_PER_MINUTE : MAX_FULL_SCANS_PER_MINUTE;
  const key = (quick ? "q:" : "f:") + ip;
  const active = (recent.get(key) || []).filter(t => now - t < 60_000);
  if (active.length >= limit) return false;
  active.push(now); recent.set(key, active); return true;
}
function trimCache(map, max) {
  if (map.size <= max) return;
  for (const [key] of [...map.entries()].sort((a,b) => a[1].at - b[1].at).slice(0, Math.ceil(max/4))) map.delete(key);
}
async function quickProfile(mint) {
  const [largest, supplyResult] = await Promise.all([
    rpc("getTokenLargestAccounts", [mint, { commitment: "confirmed" }], 7000),
    rpc("getTokenSupply", [mint, { commitment: "confirmed" }], 7000)
  ]);
  const accounts = largest?.value || [];
  const supplyInfo = supplyResult?.value;
  if (!accounts.length || !supplyInfo?.amount || !Number.isInteger(supplyInfo.decimals)) {
    throw new Error("Largest-account sample or token supply unavailable");
  }
  const details = await rpc("getMultipleAccounts", [
    accounts.map(a => a.address),
    { commitment: "confirmed", encoding: "jsonParsed" }
  ], 7000);
  const wallets = new Map();
  (details?.value || []).forEach((account, index) => {
    const info = account?.data?.parsed?.info;
    const owner = info?.owner, raw = info?.tokenAmount?.amount;
    if (!owner || !raw) return;
    const amount = BigInt(raw);
    wallets.set(owner, (wallets.get(owner) || 0n) + amount);
  });
  const supply = BigInt(supplyInfo.amount);
  const ranked = [...wallets.entries()].sort((a,b) => a[1] === b[1] ? 0 : a[1] > b[1] ? -1 : 1);
  const top10Sample = ranked.slice(0,10).reduce((sum, item) => sum + item[1], 0n);
  return {
    success: true, mode: "quick", complete: false,
    source: "Solana public RPC · largest-account sample",
    sample_account_count: accounts.length, sample_wallet_count: wallets.size,
    sample_top10_percent: pct(top10Sample, supply),
    decimals: supplyInfo.decimals,
    sample_holders: ranked.slice(0,20).map(([owner, amount]) => ({
      owner, amount: uiAmount(amount.toString(), supplyInfo.decimals),
      percent_of_supply: pct(amount, supply)
    })),
    fetched_at: new Date().toISOString()
  };
}
async function fullProfile(mint) {
  const [classic, token2022, supplyResult] = await Promise.all([
    ...TOKEN_PROGRAMS.map(programId => rpc("getProgramAccounts", [programId, {
      commitment: "confirmed", encoding: "base64",
      dataSlice: { offset: 32, length: 40 },
      filters: [{ memcmp: { offset: 0, bytes: mint } }, { tokenAccountState: {} }]
    }], 15000)),
    rpc("getTokenSupply", [mint, { commitment: "confirmed" }], 10000)
  ]);
  if (!Array.isArray(classic) || !Array.isArray(token2022)) throw new Error("RPC did not return complete token-account scans");
  const supplyInfo = supplyResult?.value;
  if (!supplyInfo?.amount || !Number.isInteger(supplyInfo.decimals)) throw new Error("Token supply unavailable");
  const wallets = new Map();
  let scannedAccounts = 0;
  for (const account of [...classic, ...token2022]) {
    const encoded = account?.account?.data?.[0];
    if (typeof encoded !== "string") throw new Error("RPC returned an incomplete account data slice");
    const bytes = Buffer.from(encoded, "base64");
    if (bytes.length !== 40) throw new Error("Unexpected token account data slice length");
    const owner = base58(bytes.subarray(0,32));
    const amount = bytes.readBigUInt64LE(32);
    scannedAccounts++;
    if (amount > 0n) wallets.set(owner, (wallets.get(owner) || 0n) + amount);
  }
  const supply = BigInt(supplyInfo.amount);
  const ranked = [...wallets.entries()].sort((a,b) => a[1] === b[1] ? 0 : a[1] > b[1] ? -1 : 1);
  const top10 = ranked.slice(0,10).reduce((sum,item) => sum + item[1], 0n);
  return {
    success: true, mode: "full", complete: true,
    source: "Solana public RPC · complete on-chain account scan",
    coverage: "complete-visible-token-accounts",
    holder_count: wallets.size, top10_percent: pct(top10,supply),
    scanned_accounts: scannedAccounts, decimals: supplyInfo.decimals,
    top_holders: ranked.slice(0,20).map(([owner,amount]) => ({
      owner, amount: uiAmount(amount.toString(),supplyInfo.decimals),
      percent_of_supply: pct(amount,supply)
    })),
    fetched_at: new Date().toISOString()
  };
}
module.exports = async function handler(req,res) {
  if (req.method !== "GET") { res.setHeader("Allow","GET"); return reply(res,405,{error:"Method not allowed"}); }
  const mint = String(req.query?.token_address || "");
  if (!validMint(mint)) return reply(res,400,{error:"A valid Solana token_address is required"});
  const quick = req.query?.mode === "quick";
  const now = Date.now(), store = quick ? quickCache : cache, ttl = quick ? QUICK_CACHE_TTL_MS : CACHE_TTL_MS;
  const cached = store.get(mint);
  if (cached && now-cached.at < ttl) {
    res.setHeader("X-POKOBOT-Cache","HIT");
    return reply(res,200,cached.data);
  }
  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
  if (!rateLimit(ip,now,quick)) return reply(res,429,{error:"Holder request limit reached. Retry shortly."});
  try {
    const data = quick ? await quickProfile(mint) : await fullProfile(mint);
    store.set(mint,{at:Date.now(),data}); trimCache(store,quick?200:100);
    return reply(res,200,data);
  } catch(error) {
    return reply(res,503,{
      error: quick ? "Quick holder sample is temporarily unavailable." : "Complete holder scan could not finish. No partial totals were returned.",
      detail: String(error?.message || "Public RPC unavailable")
    });
  }
};
