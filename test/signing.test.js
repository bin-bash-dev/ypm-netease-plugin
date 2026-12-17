import test from "node:test";
import assert from "node:assert/strict";
import { buildEapiParams, eapiEndpoint } from "../src/net/signing.js";
import { nodeCrypto, decryptEapi } from "./helpers/node-crypto.js";

test("EAPI encryption matches an independent AES-ECB implementation", () => {
  const path = "/api/login/qrcode/unikey";
  const text = "{\"type\":3}";
  const params = buildEapiParams(path, text, nodeCrypto);
  assert.equal(
    params,
    "1ca81a97b7baeb099f29a9b99a25cd6e58e7ba5b35f25231033065c776830c0a38a128cf8b3eaf44635e50e0b9800a4a037cbda1e04bd460c02768e3ecd5e66e905a5bcae52009fb0933efb373a62e834048debdabccc627f25820a8d94e0a8c",
  );
  assert.equal(decryptEapi(params), `${path}-36cd479b6b5-${text}-36cd479b6b5-${nodeCrypto.md5(`nobody${path}use${text}md5forencrypt`)}`);
});

test("EAPI endpoints replace only the API prefix", () => {
  assert.equal(eapiEndpoint("/api/cloudsearch/pc"), "https://interfacepc.music.163.com/eapi/cloudsearch/pc");
});

test("signing rejects path injection", () => {
  assert.throws(() => buildEapiParams("/api/../admin", "{}", nodeCrypto), /invalid API path/);
  assert.throws(() => buildEapiParams("/v1/login", "{}", nodeCrypto), /invalid API path/);
});
