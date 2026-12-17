import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "../src/net/client.js";
import { nodeCrypto, decryptEapi } from "./helpers/node-crypto.js";
import { jsonResponse } from "./helpers/mock-host.js";

function makeClient(fetchImpl, overrides = {}) {
  return createClient({
    fetchImpl,
    crypto: nodeCrypto,
    now: () => 1700000000000,
    random: () => 0.1234,
    timeoutSignal: () => new AbortController().signal,
    ...overrides,
  });
}

test("client sends an EAPI POST, merges cookies, and returns the result", async () => {
  let captured;
  const client = makeClient(async (url, init) => {
    captured = { url, init };
    return jsonResponse({ code: 200, result: { ok: true } }, { headers: [
      ["set-cookie", "MUSIC_U=new-session; Path=/; HttpOnly"],
      ["set-cookie", "__csrf=csrf2; Path=/"],
    ] });
  });
  const response = await client.request("/api/cloudsearch/pc", { s: "hello", type: 1 }, {
    cookies: { MUSIC_U: "old-session", __csrf: "csrf1", NMTID: "keep" },
    deviceId: "device-1",
  });
  assert.deepEqual(response.result, { code: 200, result: { ok: true } });
  assert.deepEqual(response.cookies, { MUSIC_U: "new-session", __csrf: "csrf2", NMTID: "keep" });
  assert.equal(captured.url, "https://interfacepc.music.163.com/eapi/cloudsearch/pc");
  assert.equal(captured.init.method, "POST");
  assert.match(captured.init.headers.Cookie, /MUSIC_U=old-session/);
  assert.match(captured.init.headers.Cookie, /deviceId=device-1/);
  assert.match(captured.init.headers["Content-Type"], /application\/x-www-form-urlencoded/);
  const params = new URLSearchParams(captured.init.body).get("params");
  const plain = decryptEapi(params);
  assert.match(plain, /"s":"hello"/);
  assert.match(plain, /"deviceId":"device-1"/);
  assert.match(plain, /"requestId":"1700000000000_1234"/);
});

test("raw QR polling returns non-200 codes to the caller", async () => {
  const client = makeClient(async () => jsonResponse({ code: 801, message: "waiting" }));
  const response = await client.request("/api/login/qrcode/client/login", { key: "k", type: 3 }, { raw: true });
  assert.equal(response.code, 801);
  assert.equal(response.result.message, "waiting");
});

test("server and HTTP errors map to stable plugin codes", async () => {
  const expired = makeClient(async () => jsonResponse({ code: 301, message: "login" }));
  await assert.rejects(() => expired.request("/api/w/nuser/account/get"), (e) => e.code === "signIn");
  const denied = makeClient(async () => jsonResponse({}, { status: 401 }));
  await assert.rejects(() => denied.request("/api/x"), (e) => e.code === "signIn");
  const unavailableServer = makeClient(async () => jsonResponse({}, { status: 503 }));
  await assert.rejects(() => unavailableServer.request("/api/x"), (e) => e.code === "failed" && e.retryable === true);
  const throttled = makeClient(async () => jsonResponse({ code: 429, message: "slow down" }));
  await assert.rejects(() => throttled.request("/api/x"), (e) => e.retryable === true);
});

test("verification codes do not leak server secrets into error messages", async () => {
  const client = makeClient(async () => jsonResponse({ code: -462, message: "MUSIC_U=topsecret token=abc123 test@example.com" }));
  await assert.rejects(() => client.request("/api/x"), (e) => {
    assert.equal(e.code, "failed");
    assert.equal(e.message.includes("topsecret"), false);
    assert.equal(e.message.includes("abc123"), false);
    assert.equal(e.message.includes("test@example.com"), false);
    return true;
  });
  const other = makeClient(async () => jsonResponse({ code: 400, message: "MUSIC_U=topsecret" }));
  await assert.rejects(() => other.request("/api/x"), (e) => {
    assert.equal(e.message.includes("topsecret"), false);
    assert.match(e.message, /\[REDACTED\]/);
    return true;
  });
});

test("malformed payloads, aborts, and invalid paths are classified", async () => {
  const malformed = makeClient(async () => new Response("not-json", { status: 200 }));
  await assert.rejects(() => malformed.request("/api/x"), (e) => e.code === "failed" && e.retryable === true);
  const arrayPayload = makeClient(async () => jsonResponse([]));
  await assert.rejects(() => arrayPayload.request("/api/x"), (e) => e.retryable === true);
  const timeout = makeClient(async () => { const e = new Error("aborted"); e.name = "TimeoutError"; throw e; });
  await assert.rejects(() => timeout.request("/api/x"), (e) => e.retryable === true && /超时/.test(e.message));
  const offline = makeClient(async () => { throw new TypeError("fetch failed"); });
  await assert.rejects(() => offline.request("/api/x"), (e) => e.retryable === true && /无法连接/.test(e.message));
  let called = false;
  const never = makeClient(async () => { called = true; });
  await assert.rejects(() => never.request("/eapi/../x"), (e) => e.code === "failed");
  assert.equal(called, false);
});
