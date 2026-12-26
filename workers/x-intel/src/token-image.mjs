const ALLOWED_IMAGE_HOSTS = [
  "cdn.dexscreener.com",
  "dd.dexscreener.com",
  "assets.geckoterminal.com",
  "coin-images.coingecko.com",
  "ipfs.io",
  "cf-ipfs.com",
  "gateway.pinata.cloud",
  "pump.mypinata.cloud",
  "metadata.pumployer.fun",
  "arweave.net",
];

export function allowedTokenImageUrl(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "https:" || url.username || url.password) return "";
    const host = url.hostname.toLowerCase();
    if (!ALLOWED_IMAGE_HOSTS.some(item => host === item || host.endsWith("." + item))) return "";
    return url.href;
  } catch {
    return "";
  }
}

export function tokenImageCandidates(mint, source) {
  const list = [];
  const verified = allowedTokenImageUrl(source);
  if (verified) list.push(verified);
  list.push("https://dd.dexscreener.com/ds-data/tokens/solana/" + encodeURIComponent(mint) + ".png");
  return [...new Set(list)];
}

export function initialsSvg(symbol) {
  const label = String(symbol || "?").replace(/[^a-zA-Z0-9]/g, "").slice(0, 3).toUpperCase() || "?";
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="24" fill="#171717"/><text x="64" y="75" text-anchor="middle" font-family="Arial,sans-serif" font-size="42" font-weight="700" fill="#b7b7b7">' + label + "</text></svg>";
}

export async function fetchAllowlistedImage(startUrl, fetchImpl = fetch) {
  let current = allowedTokenImageUrl(startUrl);
  if (!current) return null;
  for (let hop = 0; hop < 3; hop++) {
    const response = await fetchImpl(current, {
      headers: { Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8" },
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });
    if (response.status >= 300 && response.status < 400) {
      const next = allowedTokenImageUrl(new URL(response.headers.get("location") || "", current).href);
      if (!next) return null;
      current = next;
      continue;
    }
    const type = (response.headers.get("content-type") || "").toLowerCase();
    const length = Number(response.headers.get("content-length") || 0);
    if (!response.ok || !type.startsWith("image/") || type.includes("svg") || (length > 0 && length > 2_000_000)) return null;
    return { response, type: type.split(";")[0] };
  }
  return null;
}
