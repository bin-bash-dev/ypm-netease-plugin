import test from "node:test";
import assert from "node:assert/strict";
import { createAuthService } from "../src/auth/service.js";
import { createSessionStore } from "../src/host/session-store.js";
import { failed } from "../src/shared/errors.js";
import { nodeCrypto } from "./helpers/node-crypto.js";
import { createMockHost } from "./helpers/mock-host.js";

const KEY_PATH = "/api/login/qrcode/unikey";
const CHECK_PATH = "/api/login/qrcode/client/login";
const ACCOUNT_PATH = "/api/w/nuser/account/get";

function setup(handlers, options = {}) {
  const mock = createMockHost();
  const session = createSessionStore(mock.storage, { now: () => mock.clock.now, random: () => 0.5 });
  const calls = [];
  const prompts = [];
  const sleeps = [];
  const clock = { now: () => mock.clock.now, advance: (ms) => { mock.clock.now += ms; } };
  let auth;
  const client = {
    request: async (path, data, requestOptions) => {
      calls.push({ path, data, options: requestOptions });
      const handler = handlers[path];
      if (!handler) throw new Error(`unexpected path ${path}`);
      return typeof handler === "function" ? handler({ path, data, options: requestOptions, calls, auth }) : handler;
    },
  };
  auth = createAuthService({
    client,
    session,
    crypto: nodeCrypto,
    clock,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock.advance(ms);
    },
    prompt: (value) => prompts.push({ ...value }),
    ...options,
  });
  return { auth, session, calls, prompts, sleeps, mock };
}

function successHandlers() {
  let checks = 0;
  return {
    [KEY_PATH]: { result: { unikey: "qr-key-1" }, cookies: {} },
    [CHECK_PATH]: () => {
      checks += 1;
      if (checks === 1) return { result: { code: 801 }, cookies: {} };
      if (checks === 2) return { result: { code: 802 }, cookies: {} };
      return { result: { code: 803 }, cookies: { MUSIC_U: "session-secret", __csrf: "csrf-2" } };
    },
    [ACCOUNT_PATH]: ({ options }) => {
      assert.equal(options.cookies.MUSIC_U, "session-secret");
      return {
        result: { profile: { userId: 42, nickname: "Tester", avatarUrl: "http://img.example/a.jpg", signature: "hello", followed: 3, followeds: 4, listenSongs: 100, level: 8, vipType: 11, playlistCount: 2 } },
        cookies: { MUSIC_U: "session-secret", __csrf: "csrf-2", NMTID: "device-cookie" },
      };
    },
  };
}

test("QR login waits for confirmation, verifies, then persists only the session", async () => {
  const { auth, session, calls, prompts, sleeps, mock } = setup(successHandlers());
  assert.equal(auth.account(), null);
  const account = await auth.signIn();
  assert.deepEqual(account, { id: "42", name: "Tester", imageUrl: "https://img.example/a.jpg" });
  assert.deepEqual(auth.account(), account);
  assert.deepEqual(session.cookies(), { MUSIC_U: "session-secret", __csrf: "csrf-2", NMTID: "device-cookie" });
  assert.equal(calls.filter((call) => call.path === CHECK_PATH).length, 3);
  for (const call of calls.filter((entry) => entry.path === CHECK_PATH)) {
    assert.equal(call.options.raw, true);
    assert.deepEqual(call.options.cookies, {});
  }
  assert.ok(prompts.some((entry) => entry.qr === "https://music.163.com/login?codekey=qr-key-1"));
  assert.ok(prompts.some((entry) => entry.text.includes("已扫码")));
  assert.deepEqual(prompts[prompts.length - 1], {});
  assert.deepEqual(sleeps, [1800, 1800, 1800]);
  assert.equal(JSON.stringify([...mock.data.values()]).includes("password"), false);
});

test("an expired QR code is rotated and login continues with the new key", async () => {
  let keys = 0;
  const handlers = successHandlers();
  handlers[KEY_PATH] = () => { keys += 1; return { result: { unikey: `key-${keys}` }, cookies: {} }; };
  let checks = 0;
  handlers[CHECK_PATH] = ({ data }) => {
    checks += 1;
    if (checks === 1) return { result: { code: 800 }, cookies: {} };
    assert.equal(data.key, "key-2");
    return { result: { code: 803 }, cookies: { MUSIC_U: "session-secret", __csrf: "csrf-2" } };
  };
  const { auth, prompts, calls } = setup(handlers);
  const account = await auth.signIn();
  assert.equal(account.id, "42");
  assert.equal(keys, 2);
  assert.equal(calls.filter((call) => call.path === KEY_PATH).length, 2);
  assert.ok(prompts.some((entry) => entry.text.includes("已过期")));
  assert.ok(prompts.some((entry) => entry.qr && entry.qr.endsWith("codekey=key-2")));
});

test("login stops at its own deadline and leaves no partial session", async () => {
  const handlers = {
    [KEY_PATH]: { result: { unikey: "forever" }, cookies: {} },
    [CHECK_PATH]: { result: { code: 801 }, cookies: {} },
  };
  const { auth, session, prompts, mock } = setup(handlers, { totalMs: 5000 });
  await assert.rejects(() => auth.signIn(), (error) => error.code === "signIn" && /超时/.test(error.message));
  assert.equal(session.hasSession(), false);
  assert.equal(mock.data.has("session.v1"), false);
  assert.deepEqual(prompts[prompts.length - 1], {});
});

test("signOut during a pending sign-in cancels it without saving cookies", async () => {
  let auth;
  let checkCalls = 0;
  const handlers = {
    [KEY_PATH]: { result: { unikey: "cancel-me" }, cookies: {} },
    [CHECK_PATH]: () => {
      checkCalls += 1;
      auth.signOut();
      return { result: { code: 801 }, cookies: { MUSIC_U: "must-not-be-saved" } };
    },
  };
  const fixture = setup(handlers);
  auth = fixture.auth;
  await assert.rejects(() => auth.signIn(), (error) => error.code === "signIn" && /取消/.test(error.message));
  assert.equal(checkCalls, 1);
  assert.equal(fixture.session.hasSession(), false);
  assert.equal(fixture.mock.data.has("session.v1"), false);
});

test("transient QR failures retry a bounded number of times", async () => {
  let keyAttempts = 0;
  const handlers = successHandlers();
  handlers[KEY_PATH] = () => {
    keyAttempts += 1;
    if (keyAttempts === 1) throw failed("network blip", { retryable: true });
    return { result: { unikey: "qr-key-1" }, cookies: {} };
  };
  const { auth, prompts, sleeps } = setup(handlers);
  const account = await auth.signIn();
  assert.equal(account.id, "42");
  assert.equal(keyAttempts, 2);
  assert.ok(prompts.some((entry) => entry.text.includes("正在重试")));
  assert.equal(sleeps[0], 1500);
});

test("missing QR keys and unknown QR states fail explicitly", async () => {
  const missing = setup({ [KEY_PATH]: { result: {}, cookies: {} } });
  await assert.rejects(() => missing.auth.signIn(), (error) => error.code === "failed");
  const unknown = setup({
    [KEY_PATH]: { result: { unikey: "k" }, cookies: {} },
    [CHECK_PATH]: { result: { code: 804 }, cookies: {} },
  });
  await assert.rejects(() => unknown.auth.signIn(), (error) => error.code === "failed" && /安全验证/.test(error.message));
  assert.equal(unknown.session.hasSession(), false);
});
test("official web sign-in captures the host cookie without exposing a password", async () => {
  const handlers = successHandlers();
  let webOptions;
  const { auth, session, calls, prompts } = setup(handlers, {
    settings: { get: (key) => key === "loginMode" ? "web" : "" },
    webSignIn: async (options) => { webOptions = options; return { cookie: "MUSIC_U=session-secret; __csrf=csrf-2" }; },
  });
  const account = await auth.signIn();
  assert.equal(account.id, "42");
  assert.equal(session.hasSession(), true);
  assert.equal(webOptions.url, "https://music.163.com/#/login");
  assert.equal(webOptions.cookiesOf, "https://music.163.com");
  assert.deepEqual(webOptions.until, ["MUSIC_U"]);
  assert.equal(calls.some((call) => call.path === KEY_PATH), false);
  assert.equal(calls.some((call) => call.path === ACCOUNT_PATH), true);
  assert.deepEqual(prompts[prompts.length - 1], {});
});

test("web sign-in cancellation is explicit and redacts host error details", async () => {
  const handlers = successHandlers();
  const { auth, session } = setup(handlers, {
    settings: { get: (key) => key === "loginMode" ? "web" : "" },
    webSignIn: async () => { throw new Error("closed MUSIC_U=topsecret"); },
  });
  await assert.rejects(() => auth.signIn(), (error) => error.code === "signIn" && /未完成/.test(error.message) && !error.message.includes("topsecret"));
  assert.equal(session.hasSession(), false);
});

test("web sign-in reports an unsupported host instead of falling back to QR", async () => {
  const { auth, calls } = setup(successHandlers(), { settings: { get: () => "web" }, webSignIn: undefined });
  await assert.rejects(() => auth.signIn(), (error) => error.code === "unsupported");
  assert.equal(calls.length, 0);
});

test("profile maps public account fields and refuses anonymous access", async () => {
  const { auth } = setup(successHandlers());
  await assert.rejects(() => auth.profile(), (error) => error.code === "signIn");
  await auth.signIn();
  const profile = await auth.profile();
  assert.equal(profile.name, "Tester");
  assert.equal(profile.imageUrl, "https://img.example/a.jpg");
  assert.equal(profile.signature, "hello");
  assert.deepEqual(profile.badges, ["Lv.8", "VIP"]);
  assert.deepEqual(profile.facts, [{ label: "关注", value: "3" }, { label: "粉丝", value: "4" }, { label: "听歌", value: "100" }]);
  assert.deepEqual(profile.stats, [{ label: "歌单", value: 2, unit: "个", link: "playlists" }, { label: "累计听歌", value: 100, unit: "首" }]);
  assert.equal(JSON.stringify(profile).includes("MUSIC_U"), false);
});
