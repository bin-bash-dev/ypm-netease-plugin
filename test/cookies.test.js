import test from "node:test";
import assert from "node:assert/strict";
import { cookieHeader, mergeCookies, parseSetCookie, responseCookies } from "../src/shared/cookies.js";
import { redactSecrets } from "../src/shared/redact.js";
import { PluginError, failed, pluginError, signInRequired, unavailable, unsupported } from "../src/shared/errors.js";

test("Set-Cookie parsing keeps only the cookie pair", () => {
  assert.deepEqual(parseSetCookie("MUSIC_U=abc==; Path=/; HttpOnly; Expires=Wed, 21 Oct 2030 07:28:00 GMT"), ["MUSIC_U", "abc=="]);
  assert.equal(parseSetCookie("not-a-cookie"), null);
  assert.equal(parseSetCookie("=value"), null);
});

test("response cookies merge over the request jar without mutating it", () => {
  const response = new Response("{}", { headers: [
    ["set-cookie", "MUSIC_U=new; Path=/; HttpOnly"],
    ["set-cookie", "__csrf=csrf2; Path=/"],
  ] });
  const updated = responseCookies(response.headers);
  assert.deepEqual(updated, { MUSIC_U: "new", __csrf: "csrf2" });
  const base = { MUSIC_U: "old", __csrf: "csrf1", NMTID: "keep" };
  const merged = mergeCookies(base, updated);
  assert.deepEqual(base, { MUSIC_U: "old", __csrf: "csrf1", NMTID: "keep" });
  assert.deepEqual(merged, { MUSIC_U: "new", __csrf: "csrf2", NMTID: "keep" });
  assert.equal(cookieHeader({ a: "1", skip: null, b: "2" }), "a=1; b=2");
});

test("redaction removes credential-like values and truncates server text", () => {
  const raw = "bad MUSIC_U=topsecret; token=abc123 email test@example.com phone 13812345678 Authorization: Bearer xyz";
  const safe = redactSecrets(raw, 240);
  for (const secret of ["topsecret", "abc123", "test@example.com", "13812345678", "Bearer xyz"]) {
    assert.equal(safe.includes(secret), false, secret);
  }
  assert.equal(safe.includes("[REDACTED]"), true);
  assert.equal(redactSecrets("abcdef", 3), "abc");
});

test("plugin errors preserve host-facing code", () => {
  const error = signInRequired();
  assert.ok(error instanceof Error);
  assert.ok(error instanceof PluginError);
  assert.equal(error.code, "signIn");
  assert.equal(failed("x", { retryable: true }).retryable, true);
  assert.equal(pluginError("setup", "missing").code, "setup");
  assert.equal(unavailable("x").code, "unavailable");
  assert.equal(unsupported("x").code, "unsupported");
});
