import test from "node:test";
import assert from "node:assert/strict";
import { parseToken2022Identity, normalizeTokenMetadata, metadataGateway } from "./token-identity.mjs";

function borshString(value) {
  const bytes = Buffer.from(value, "utf8");
  const out = Buffer.alloc(4 + bytes.length);
  out.writeUInt32LE(bytes.length, 0);
  bytes.copy(out, 4);
  return out;
}

function fixture(name, symbol, uri) {
  const strings = Buffer.concat([borshString(name), borshString(symbol), borshString(uri)]);
  const body = Buffer.concat([Buffer.alloc(64), strings]);
  const tlv = Buffer.alloc(4 + body.length);
  tlv.writeUInt16LE(19, 0);
  tlv.writeUInt16LE(body.length, 2);
  body.copy(tlv, 4);
  const account = Buffer.alloc(165 + 1 + tlv.length);
  account[165] = 1;
  tlv.copy(account, 166);
  return account;
}

test("reads Token-2022 name, symbol and metadata URI", () => {
  const parsed = parseToken2022Identity(fixture("Real World Asses", "RWA", "https://example.com/d.json"));
  assert.deepEqual(parsed, { name: "Real World Asses", symbol: "RWA", uri: "https://example.com/d.json" });
});

test("ignores accounts that are not Token-2022 mints", () => {
  assert.equal(parseToken2022Identity(new Uint8Array(82)), null);
});

test("keeps only public metadata fields and https links", () => {
  const meta = normalizeTokenMetadata({
    name: "Example",
    symbol: "EX",
    description: "A public claim.",
    image: "http://insecure.example/a.png",
    twitter: "https://x.com/example/status/1",
    website: "https://example.com"
  });
  assert.equal(meta.image, "");
  assert.equal(meta.twitter, "https://x.com/example/status/1");
  assert.equal(meta.description, "A public claim.");
  assert.equal(metadataGateway("ipfs://QmExample"), "https://ipfs.io/ipfs/QmExample");
  assert.equal(metadataGateway("http://example.com/a.json"), null);
  assert.equal(metadataGateway("https://127.0.0.1/a.json"), null);
});
