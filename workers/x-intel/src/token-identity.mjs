const metadataCache = new Map();

function readBorshString(data, offset) {
  if (offset + 4 > data.length) return null;
  const len = data[offset] | (data[offset + 1] << 8) | (data[offset + 2] << 16) | (data[offset + 3] << 24);
  const start = offset + 4;
  if (len < 0 || len > 512 || start + len > data.length) return null;
  const text = new TextDecoder().decode(data.subarray(start, start + len)).replace(/\0/g, "").trim();
  return { text, next: start + len };
}

// Token-2022 metadata extension (type 19): 32-byte update authority, 32-byte mint, then Borsh strings.
export function parseToken2022Identity(bytes) {
  if (!bytes || bytes.length < 170 || bytes[165] !== 1) return null;
  let offset = 166;
  while (offset + 4 <= bytes.length) {
    const type = bytes[offset] | (bytes[offset + 1] << 8);
    const len = bytes[offset + 2] | (bytes[offset + 3] << 8);
    const start = offset + 4;
    if (len < 0 || start + len > bytes.length) return null;
    if (type === 19) {
      const name = readBorshString(bytes, start + 64);
      if (!name || !name.text) return null;
      const symbol = readBorshString(bytes, name.next);
      if (!symbol) return null;
      const uri = readBorshString(bytes, symbol.next);
      return { name: name.text.slice(0, 64), symbol: symbol.text.slice(0, 16), uri: uri?.text || "" };
    }
    offset = start + len;
  }
  return null;
}

function publicHttps(value) {
  let url;
  try { url = new URL(String(value || "").trim()); }
  catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return null;
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.|\[::1\])/.test(host)) return null;
  return url.href;
}

export function metadataGateway(uri) {
  const raw = String(uri || "").trim();
  if (raw.startsWith("ipfs://")) return publicHttps("https://ipfs.io/ipfs/" + raw.slice(7));
  return publicHttps(raw.replace(/^https:\/\/gateway\.pinata\.cloud\/ipfs\//, "https://ipfs.io/ipfs/"));
}

function socialUrl(value) {
  const href = publicHttps(value);
  if (!href) return "";
  try {
    const host = new URL(href).hostname.replace(/^www\./, "").toLowerCase();
    if (host === "x.com" || host === "twitter.com" || host.endsWith(".x.com") || host === "t.me" || host === "telegram.me") return href;
    return href;
  } catch { return ""; }
}

export function normalizeTokenMetadata(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const description = typeof body.description === "string" ? body.description.replace(/\s+/g, " ").trim().slice(0, 600) : "";
  const image = publicHttps(body.image || body.image_uri || "") || "";
  const twitter = socialUrl(body.twitter || body.extensions?.twitter || "");
  const telegram = socialUrl(body.telegram || body.extensions?.telegram || "");
  const website = socialUrl(body.website || body.external_url || body.extensions?.website || "");
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 64) : "";
  const symbol = typeof body.symbol === "string" ? body.symbol.trim().slice(0, 16) : "";
  if (!name && !symbol && !description && !image && !twitter && !telegram && !website) return null;
  return { name, symbol, description, image, twitter, telegram, website };
}

export async function readTokenMetadata(uri, fetchImpl = fetch) {
  const target = metadataGateway(uri);
  if (!target) return null;
  const hit = metadataCache.get(target);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.body;
  const response = await fetchImpl(target, { headers: { Accept: "application/json" }, redirect: "follow", signal: AbortSignal.timeout(7000) });
  if (!response.ok) return null;
  const text = await response.text();
  if (text.length > 200000) return null;
  let json;
  try { json = JSON.parse(text); }
  catch { return null; }
  const body = normalizeTokenMetadata(json);
  if (body) {
    metadataCache.set(target, { at: Date.now(), body });
    if (metadataCache.size > 200) metadataCache.delete(metadataCache.keys().next().value);
  }
  return body;
}

export async function handleTokenMetaRequest(request, cors) {
  const uri = new URL(request.url).searchParams.get("uri") || "";
  try {
    const data = await readTokenMetadata(uri);
    if (!data) {
      return new Response(JSON.stringify({ ok: false, error: "Token metadata was not available at that URI." }), {
        status: 404,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=30", ...cors }
      });
    }
    return new Response(JSON.stringify({ ok: true, source: "token-metadata-uri", data }), {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=300", ...cors }
    });
  } catch (error) {
    return new Response(JSON.stringify({ ok: false, error: String(error.message || "Metadata fetch failed").slice(0, 160) }), {
      status: 502,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors }
    });
  }
}
