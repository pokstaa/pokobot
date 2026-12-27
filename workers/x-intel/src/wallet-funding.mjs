import { callSolanaRpc } from "./rpc-resilience.mjs";

const ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const cache = new Map();
const inflight = new Map();
const TTL_MS = 120000;
const MAX_SIGNATURES = 12;
const MAX_TRANSACTIONS = 8;

function json(body, status, cors) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors } });
}

function transferInstructions(transaction, wallet) {
  const message = transaction?.transaction?.message;
  const instructions = [
    ...(Array.isArray(message?.instructions) ? message.instructions : []),
    ...(Array.isArray(transaction?.meta?.innerInstructions) ? transaction.meta.innerInstructions.flatMap(group => group.instructions || []) : [])
  ];
  const transfers = [];
  for (const ix of instructions) {
    const parsed = ix?.parsed;
    if (ix?.program !== "system" || parsed?.type !== "transfer") continue;
    const info = parsed.info || {};
    if (info.destination !== wallet || !ADDRESS_RE.test(String(info.source || ""))) continue;
    const lamports = Number(info.lamports);
    if (!Number.isFinite(lamports) || lamports <= 0) continue;
    transfers.push({ wallet: info.source, lamports, sol: lamports / 1e9, signature: transaction.signature || null, blockTime: transaction.blockTime || null, evidence: "parsed_system_transfer" });
  }
  return transfers;
}

async function trace(wallet, env) {
  const signatures = await callSolanaRpc("getSignaturesForAddress", [wallet, { limit: MAX_SIGNATURES, commitment: "confirmed" }], 9000, env);
  if (!Array.isArray(signatures)) throw new Error("Solana RPC returned an invalid signature list");
  const candidates = signatures.filter(item => item?.signature && !item.err).slice(0, MAX_TRANSACTIONS);
  const transactions = await Promise.all(candidates.map(async item => {
    try {
      const tx = await callSolanaRpc("getTransaction", [item.signature, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 }], 9000, env);
      return tx ? { ...tx, signature: item.signature } : null;
    } catch { return null; }
  }));
  const transfers = transactions.filter(Boolean).flatMap(tx => transferInstructions(tx, wallet));
  transfers.sort((a, b) => Number(a.blockTime || 0) - Number(b.blockTime || 0));
  const first = transfers[0] || null;
  return {
    provider: "Solana RPC",
    wallet,
    status: first ? "partial_recent_window" : "no_verified_transfer_in_recent_window",
    scope: { signaturesRequested: MAX_SIGNATURES, transactionsInspected: candidates.length, transactionLimit: MAX_TRANSACTIONS, window: "most recent confirmed transactions only" },
    hops: first ? [{ wallet: first.wallet, direction: "incoming_sol", sol: first.sol, lamports: first.lamports, signature: first.signature, blockTime: first.blockTime, evidence: first.evidence }] : [],
    evidence: first ? [first] : [],
    caveat: "This bounded scan only inspects recent confirmed transactions and parsed System Program transfers. It is not a complete first-funder history and does not establish common ownership."
  };
}

export async function handleWalletFunding(request, env, cors) {
  if (request.method !== "GET") return json({ ok: false, error: "GET only" }, 405, cors);
  const url = new URL(request.url);
  const wallet = String(url.searchParams.get("address") || "").trim();
  if (!ADDRESS_RE.test(wallet)) return json({ ok: false, error: "Valid Solana wallet address required" }, 400, cors);
  const cached = cache.get(wallet);
  if (cached && Date.now() - cached.at < TTL_MS) return json({ ok: true, cached: true, data: cached.data }, 200, cors);
  if (!inflight.has(wallet)) {
    const task = trace(wallet, env).then(data => {
      cache.set(wallet, { at: Date.now(), data });
      if (cache.size > 200) for (const [key, value] of cache) if (Date.now() - value.at > TTL_MS) cache.delete(key);
      return data;
    }).finally(() => inflight.delete(wallet));
    inflight.set(wallet, task);
  }
  try { return json({ ok: true, cached: false, data: await inflight.get(wallet) }, 200, cors); }
  catch (error) { return json({ ok: false, provider: "Solana RPC", error: String(error?.message || "RPC funding scan unavailable").slice(0, 200) }, 503, cors); }
}
