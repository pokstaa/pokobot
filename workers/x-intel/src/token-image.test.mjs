import test from "node:test";
import assert from "node:assert/strict";
import { allowedTokenImageUrl, tokenImageCandidates, fetchAllowlistedImage } from "./token-image.mjs";

const MINT = "So11111111111111111111111111111111111111112";

test("rejects non-https and off-allowlist image hosts", () => {
  assert.equal(allowedTokenImageUrl("http://cdn.dexscreener.com/tokens/solana/x.png"), "");
  assert.equal(allowedTokenImageUrl("https://evil.example/image.png"), "");
  assert.equal(allowedTokenImageUrl("https://cdn.dexscreener.com/tokens/solana/x.png"), "https://cdn.dexscreener.com/tokens/solana/x.png");
});

test("candidate order is verified metadata, then DexScreener data CDN", () => {
  const list = tokenImageCandidates(MINT, "https://assets.geckoterminal.com/a.png");
  assert.equal(list[0], "https://assets.geckoterminal.com/a.png");
  assert.match(list[1], /^https:\/\/dd\.dexscreener\.com\/ds-data\/tokens\/solana\//);
  assert.equal(tokenImageCandidates(MINT, "https://evil.example/a.png").length, 1);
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
