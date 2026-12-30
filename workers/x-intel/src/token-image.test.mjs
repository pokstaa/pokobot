import test from "node:test";
import assert from "node:assert/strict";
import { allowedTokenImageUrl, tokenImageCandidates, fetchAllowlistedImage, TOKEN_IMAGE_CACHE_CONTROL } from "./token-image.mjs";

const MINT = "So11111111111111111111111111111111111111112";

test("rejects non-https and off-allowlist image hosts", () => {
  assert.equal(allowedTokenImageUrl("http://cdn.dexscreener.com/tokens/solana/x.png"), "");
  assert.equal(allowedTokenImageUrl("https://evil.example/image.png"), "");
  assert.equal(allowedTokenImageUrl("https://cdn.dexscreener.com/tokens/solana/x.png"), "https://cdn.dexscreener.com/tokens/solana/x.png");
});

test("candidate order is verified metadata, then the pump coin image, then the data CDN", () => {
  const list = tokenImageCandidates(MINT, "https://assets.geckoterminal.com/a.png");
  assert.equal(list[0], "https://assets.geckoterminal.com/a.png");
  assert.equal(list[1], "https://images.pump.fun/coin-image/" + MINT);
  assert.match(list[2], /^https:\/\/dd\.dexscreener\.com\/ds-data\/tokens\/solana\//);
  const fallback = tokenImageCandidates(MINT, "https://evil.example/a.png");
  assert.equal(fallback[0], "https://images.pump.fun/coin-image/" + MINT);
  assert.equal(fallback.length, 2);
});

test("does not follow a redirect off the image allowlist", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 302, headers: { location: "https://evil.example/secret" } });
  try {
    const result = await fetchAllowlistedImage("https://cdn.dexscreener.com/tokens/solana/x.png", globalThis.fetch);
    assert.equal(result, null);
  } finally {
    globalThis.fetch = original;
  }
});

test("returns an upstream raster image when the host is allowlisted", async () => {
  const body = new Uint8Array([137, 80, 78, 71]);
  const result = await fetchAllowlistedImage("https://dd.dexscreener.com/ds-data/tokens/solana/x.png", async () => new Response(body, {
    status: 200,
    headers: { "content-type": "image/png" },
  }));
  assert.equal(result.type, "image/png");
});

test("follows DexScreener's two allowlisted redirects to the cms image", async () => {
  const calls = [];
  const result = await fetchAllowlistedImage("https://dd.dexscreener.com/ds-data/tokens/solana/x.png", async (url) => {
    calls.push(String(url));
    if (String(url).includes("dd.dexscreener.com")) {
      return new Response(null, { status: 301, headers: { location: "https://cdn.dexscreener.com/tokens/solana/x.png" } });
    }
    if (String(url).endsWith("/tokens/solana/x.png")) {
      return new Response(null, { status: 302, headers: { location: "https://cdn.dexscreener.com/cms/images/abc?format=webp" } });
    }
    return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "image/webp" } });
  });
  assert.equal(result?.type, "image/webp");
  assert.equal(calls.length, 3);
});

test("rejects a runtime that follows a redirect off the allowlist", async () => {
  const result = await fetchAllowlistedImage("https://cdn.dexscreener.com/tokens/solana/x.png", async () => {
    const response = new Response(new Uint8Array([1]), { status: 200, headers: { "content-type": "image/png" } });
    Object.defineProperty(response, "url", { value: "https://evil.example/stolen.png" });
    return response;
  });
  assert.equal(result, null);
});

test("accepts a followed redirect when the final image URL stays allowlisted", async () => {
  const result = await fetchAllowlistedImage("https://dd.dexscreener.com/ds-data/tokens/solana/x.png", async () => {
    const response = new Response(new Uint8Array([137, 80, 78, 71]), { status: 200, headers: { "content-type": "image/png" } });
    Object.defineProperty(response, "url", { value: "https://cdn.dexscreener.com/cms/images/abc?format=webp" });
    return response;
  });
  assert.equal(result?.type, "image/png");
});

test("keeps successful token images cached but expires fallback placeholders quickly", () => {
  assert.equal(TOKEN_IMAGE_CACHE_CONTROL.upstream, "public, max-age=86400, s-maxage=604800");
  assert.equal(TOKEN_IMAGE_CACHE_CONTROL.fallback, "public, max-age=30, s-maxage=60");
});
