import test from "node:test";
import assert from "node:assert/strict";
import { createSessionStore } from "../src/host/session-store.js";
import { createMockHost } from "./helpers/mock-host.js";

function setup() {
  const mock = createMockHost();
  const store = createSessionStore(mock.storage, { now: () => mock.clock.now, random: () => 0.5 });
  return { mock, store };
}

test("login persistence stores only the whitelisted account and cookies", () => {
  const { mock, store } = setup();
  store.saveLogin({ MUSIC_U: "session-secret", __csrf: "csrf", NMTID: "id" }, { id: "42", name: "Tester", imageUrl: "http://img", password: "never-store" });
  assert.deepEqual(store.account(), { id: "42", name: "Tester", imageUrl: "http://img" });
  const raw = JSON.stringify(mock.data.get("session.v1"));
  assert.match(raw, /MUSIC_U/);
  assert.equal(raw.includes("never-store"), false);
  assert.equal(raw.includes("password"), false);
  assert.equal(store.hasSession(), true);
});

test("a session without MUSIC_U cannot be persisted", () => {
  const { store, mock } = setup();
  assert.throws(() => store.saveLogin({ __csrf: "x" }, { id: "1", name: "x" }), /MUSIC_U/);
  assert.equal(mock.data.has("session.v1"), false);
});

test("corrupt or older storage records fail closed", () => {
  const { mock, store } = setup();
  mock.storage.set("session.v1", { version: 0, cookies: { MUSIC_U: "old" }, account: { id: "1" } });
  assert.equal(store.hasSession(), false);
  mock.storage.set("session.v1", "broken");
  assert.deepEqual(store.cookies(), {});
  mock.storage.set("session.v1", { version: 1, cookies: { MUSIC_U: 7, "bad name": "x" }, account: null });
  assert.deepEqual(store.cookies(), { MUSIC_U: "7" });
});

test("stale in-flight responses cannot revive a signed-out session", () => {
  const { store } = setup();
  store.saveLogin({ MUSIC_U: "one" }, { id: "1", name: "A" });
  const epoch = store.generation;
  store.clear();
  assert.equal(store.applyIfCurrent(epoch, { MUSIC_U: "resurrected" }), false);
  assert.equal(store.hasSession(), false);
  assert.equal(store.account(), null);
});

test("current responses refresh cookies without changing identity", () => {
  const { store } = setup();
  store.saveLogin({ MUSIC_U: "one", __csrf: "c1" }, { id: "1", name: "A" });
  const epoch = store.generation;
  assert.equal(store.applyIfCurrent(epoch, { __csrf: "c2", NMTID: "n" }), true);
  assert.deepEqual(store.cookies(), { MUSIC_U: "one", __csrf: "c2", NMTID: "n" });
  assert.equal(store.account().id, "1");
});

test("device identity survives sign-out but is stable", () => {
  const { store, mock } = setup();
  const id = store.ensureDeviceId({ md5: (text) => `md5:${text}` });
  assert.equal(id, store.ensureDeviceId({ md5: () => "different" }));
  store.saveLogin({ MUSIC_U: "one" }, { id: "1", name: "A" });
  store.clear();
  assert.equal(store.ensureDeviceId({ md5: () => "different" }), id);
  assert.equal(mock.data.has("device.v1"), true);
});
