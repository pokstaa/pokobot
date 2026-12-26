const providerState = new Map();
const inflightRpc = new Map();
let healthSnapshot = { at: 0, providers: [] };

function safeUrl(value) {
  if (typeof value !== "string" || !value.startsWith("https://")) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

export function rpcProviderConfig(env = {}) {
  const heliusUrl = env.HELIUS_RPC_URL || (env.HELIUS_API_KEY ? "https://mainnet.helius-rpc.com/?api-key=" + encodeURIComponent(env.HELIUS_API_KEY) : null);
  const primaryUrl = heliusUrl || env.SOLANA_RPC_URL;
  const primaryName = /(^|\\.)helius-rpc\\.com$/i.test(safeUrl(primaryUrl)?.hostname || "") ? "helius" : "primary";
  const candidates = [
    [primaryName, primaryUrl],
    ["alchemy", env.ALCHEMY_RPC_URL],
    ["backup", env.SOLANA_RPC_BACKUP_URL]
  ];
  const seen = new Set();
  return candidates.flatMap(([name, raw]) => {
    const url = safeUrl(raw);
    if (!url || seen.has(url.href)) return [];
    seen.add(url.href);
    return [{ name, url: url.href, host: url.host }];
  });
}

function stateFor(provider) {
  let state = providerState.get(provider.url);
  if (!state) {
    state = { failures: 0, openUntil: 0, lastSuccessAt: null, lastError: null, latencyMs: null };
    providerState.set(provider.url, state);
  }
  return state;
}

function markFailure(provider, error, retryAfterMs) {
  const state = stateFor(provider);
  state.failures += 1;
  state.lastError = String(error?.message || error || "Provider unavailable").slice(0, 140);
  const cooldown = retryAfterMs ?? Math.min(30000, 1500 * (2 ** Math.min(state.failures - 1, 4)));
  state.openUntil = Date.now() + cooldown;
}

function markSuccess(provider, latencyMs) {
  const state = stateFor(provider);
  state.failures = 0;
  state.openUntil = 0;
  state.lastError = null;
  state.lastSuccessAt = new Date().toISOString();
  state.latencyMs = latencyMs;
}

function retryableRpcError(error) {
  const message = String(error?.message || error || "").toLowerCase();
  const code = Number(error?.code);
  return code === -32005 || code === -32004 || /rate.?limit|too many requests|temporarily unavailable|node is behind|service unavailable|gateway|timeout|fetch failed|http 429|http 5\d\d/.test(message);
}

function retryDelay(response, error) {
  if (response?.status === 401 || response?.status === 403) return 60000;
  const retryAfter = Number(response?.headers?.get("Retry-After"));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.min(60000, retryAfter * 1000);
  return retryableRpcError(error) ? undefined : 5000;
}

async function callSolanaRpcUnshared(method, params, timeout = 12000, env = {}) {
  const providers = rpcProviderConfig(env);
  if (!providers.length) throw new Error("No private Solana RPC provider configured. Set SOLANA_RPC_URL (Helius) and ALCHEMY_RPC_URL (backup).");
  const now = Date.now();
  const available = providers.filter(provider => stateFor(provider).openUntil <= now);
  const ordered = [...available, ...providers.filter(provider => !available.includes(provider))];
  const failures = [];

  for (const provider of ordered) {
    const state = stateFor(provider);
    if (state.openUntil > Date.now()) {
      failures.push(provider.name + " circuit open");
      continue;
    }
    const started = Date.now();
    let response;
    try {
      response = await fetch(provider.url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(timeout)
      });
      if (!response.ok) {
        const error = new Error("HTTP " + response.status + " (" + provider.name + ")");
        markFailure(provider, error, retryDelay(response, error));
        failures.push(error.message);
        if (![401, 403, 429].includes(response.status) && response.status < 500) break;
        continue;
      }
      const payload = await response.json();
      if (payload?.error) {
        const error = new Error((payload.error.message || "JSON-RPC error") + " (" + provider.name + ")");
        error.code = payload.error.code;
        if (!retryableRpcError(error)) {
          failures.push(error.message);
          break;
        }
        markFailure(provider, error);
        failures.push(error.message);
        continue;
      }
      markSuccess(provider, Date.now() - started);
      return payload.result;
    } catch (error) {
      markFailure(provider, error);
      failures.push(String(error?.message || error).slice(0, 180));
    }
  }
  throw new Error(failures.join("; ") || "All configured Solana RPC providers are unavailable");
}


export async function callSolanaRpc(method, params, timeout = 12000, env = {}) {
  const providers = rpcProviderConfig(env);
  const key = JSON.stringify([method, params, timeout, providers.map(provider => provider.url)]);
  const existing = inflightRpc.get(key);
  if (existing) return existing;
  const task = (async () => {
    try {
      return await callSolanaRpcUnshared(method, params, timeout, env);
    } finally {
      inflightRpc.delete(key);
    }
  })();
  inflightRpc.set(key, task);
  return task;
}

export async function rpcProviderHealth(env = {}, force = false) {
  if (!force && Date.now() - healthSnapshot.at < 15000) return healthSnapshot;
  const providers = rpcProviderConfig(env);
  const results = await Promise.all(providers.map(async provider => {
    const state = stateFor(provider);
    if (state.openUntil > Date.now()) {
      return { name: provider.name, configured: true, healthy: false, circuitOpen: true, retryInMs: state.openUntil - Date.now(), lastSuccessAt: state.lastSuccessAt, lastError: state.lastError };
    }
    const started = Date.now();
    try {
      const response = await fetch(provider.url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getHealth", params: [] }),
        signal: AbortSignal.timeout(3500)
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const payload = await response.json();
      if (payload?.error || payload?.result !== "ok") throw new Error(payload?.error?.message || "Health probe did not return ok");
      markSuccess(provider, Date.now() - started);
      return { name: provider.name, configured: true, healthy: true, latencyMs: Date.now() - started, lastSuccessAt: stateFor(provider).lastSuccessAt };
    } catch (error) {
      markFailure(provider, error);
      return { name: provider.name, configured: true, healthy: false, latencyMs: Date.now() - started, lastSuccessAt: state.lastSuccessAt, lastError: String(error?.message || error).slice(0, 140) };
    }
  }));
  healthSnapshot = { at: Date.now(), configured: providers.length, healthy: results.filter(x => x.healthy).length, providers: results };
  return healthSnapshot;
}
