const RETRYABLE_HTTP = new Set([429, 503]);
const MAX_RETRIES = 2;
// Helius recommends 1,000–5,000 rows per page; smaller pages keep
// large filtered token-account responses below upstream response-size limits.
const DEFAULT_PAGE_SIZE = 5_000;
const DEFAULT_MAX_PAGES = 50;

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function retryDelay(response, attempt) {
  const retryAfter = Number(response.headers?.get?.("Retry-After"));
  if (Number.isFinite(retryAfter) && retryAfter > 0) {
    return Math.min(5_000, Math.max(250, retryAfter * 1_000));
  }
  return 500 * (2 ** attempt);
}

function quotaExhausted(body) {
  return /out of credits|credit balance|credits? exhausted|monthly credits|insufficient credits|quota exceeded/i.test(body);
}

function safeDetail(body) {
  return String(body || "").replace(/https:\/\/[^\s"']+/gi, "[upstream URL]").slice(0, 160);
}

export async function fetchProgramAccountsV2(program, mint, endpoint, options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const sleep = options.sleep || wait;
  const pageSize = options.pageSize || DEFAULT_PAGE_SIZE;
  const maxPages = options.maxPages || DEFAULT_MAX_PAGES;
  const accounts = [];
  const onPage = typeof options.onPage === "function" ? options.onPage : null;
  let accountCount = 0;
  let paginationKey = null;

  for (let pageNumber = 0; pageNumber < maxPages; pageNumber++) {
    const config = {
      commitment: "confirmed",
      encoding: "base64",
      dataSlice: { offset: 32, length: 40 },
      filters: [{ memcmp: { offset: 0, bytes: mint } }],
      limit: pageSize
    };
    if (paginationKey) config.paginationKey = paginationKey;

    let response;
    let responseBody = "";
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      response = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getProgramAccountsV2",
          params: [program, config]
        }),
        signal: AbortSignal.timeout(25_000)
      });

      if (response.ok) break;

      responseBody = await response.text();
      if (!RETRYABLE_HTTP.has(response.status) || quotaExhausted(responseBody) || attempt === MAX_RETRIES) {
        throw Error("Paginated token-account RPC HTTP " + response.status + (responseBody ? ": " + safeDetail(responseBody) : ""));
      }
      await sleep(retryDelay(response, attempt));
    }

    if (!response?.ok) {
      throw Error("Paginated token-account RPC did not recover after rate-limit retries" + (responseBody ? ": " + safeDetail(responseBody) : ""));
    }

    const payload = await response.json();
    if (payload.error) {
      throw Error("Paginated token-account RPC: " + String(payload.error.message || "RPC error").slice(0, 160));
    }

    const result = payload.result;
    if (!result || !Array.isArray(result.accounts)) {
      throw Error("RPC getProgramAccountsV2 returned an invalid page");
    }

    if (onPage) await onPage(result.accounts, pageNumber);
    else accounts.push(...result.accounts);
    accountCount += result.accounts.length;
    paginationKey = typeof result.paginationKey === "string" && result.paginationKey ? result.paginationKey : null;
    // Helius may return a final empty page with a non-null cursor. Its RPC
    // pagination guidance says to stop when no accounts are returned.
    if (result.accounts.length === 0 || !paginationKey) return onPage ? { accountCount } : accounts;
  }

  throw Error("Complete holder scan exceeded the " + (pageSize * maxPages).toLocaleString("en-US") + "-account safety limit; no partial totals were returned.");
}


export async function fetchProgramAccountsV2Page(program, mint, endpoint, paginationKey = null, options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const sleep = options.sleep || wait;
  const pageSize = options.pageSize || DEFAULT_PAGE_SIZE;
  const config = {
    commitment: "confirmed",
    encoding: "base64",
    dataSlice: { offset: 32, length: 40 },
    filters: [{ memcmp: { offset: 0, bytes: mint } }],
    limit: pageSize
  };
  if (paginationKey) config.paginationKey = paginationKey;
  let response;
  let responseBody = "";
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    response = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getProgramAccountsV2", params: [program, config] }),
      signal: AbortSignal.timeout(25_000)
    });
    if (response.ok) break;
    responseBody = await response.text();
    if (!RETRYABLE_HTTP.has(response.status) || quotaExhausted(responseBody) || attempt === MAX_RETRIES) {
      throw Error("Paginated token-account RPC HTTP " + response.status + (responseBody ? ": " + safeDetail(responseBody) : ""));
    }
    await sleep(retryDelay(response, attempt));
  }
  if (!response?.ok) throw Error("Paginated token-account RPC did not recover" + (responseBody ? ": " + safeDetail(responseBody) : ""));
  const payload = await response.json();
  if (payload.error) throw Error("Paginated token-account RPC: " + String(payload.error.message || "RPC error").slice(0, 160));
  const result = payload.result;
  if (!result || !Array.isArray(result.accounts)) throw Error("RPC getProgramAccountsV2 returned an invalid page");
  return {
    accounts: result.accounts,
    paginationKey: typeof result.paginationKey === "string" && result.paginationKey ? result.paginationKey : null
  };
}
