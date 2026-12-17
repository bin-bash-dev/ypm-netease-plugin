import test from "node:test";
import assert from "node:assert/strict";
import { createReportingService } from "../src/reporting/service.js";

function setup({ authenticated = true, fail = false } = {}) {
  const calls = [];
  const session = {
    generation: 1,
    hasSession: () => authenticated,
    account: () => (authenticated ? { id: "7", name: "Tester" } : null),
    cookies: () => (authenticated ? { MUSIC_U: "session", __csrf: "csrf" } : {}),
    ensureDeviceId: () => "device-1",
    applyIfCurrent: () => true,
  };
  const client = {
    request: async (path, data, options) => {
      calls.push({ path, data, options });
      if (fail) throw new Error("offline");
      return { result: { code: 200 }, cookies: {} };
    },
  };
  return { service: createReportingService({ client, session, crypto: { md5: () => "unused" }, now: () => 1700000000000 }), calls };
}

test("nowPlaying reports only this plugin's tracks through the clientlog identity", async () => {
  const { service, calls } = setup();
  await service.nowPlaying({ track: { id: "101", source: "binbash.netease" } });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, "/api/feedback/weblog");
  assert.equal(calls[0].options.origin, "https://clientlog.music.163.com");
  assert.equal(calls[0].options.identity.os, "osx");
  assert.equal(calls[0].options.identity.buildver, "1700000000");
  assert.equal(calls[0].options.deviceId, "device-1");
  assert.equal(calls[0].data.e_r, false);
  const logs = JSON.parse(calls[0].data.logs);
  assert.deepEqual(logs, [{ action: "startplay", json: { id: 101, type: "song", mainsite: "1", mainsiteWeb: "1", content: "id=" } }]);
});

test("scrobble converts listened milliseconds to whole seconds and ignores foreign tracks", async () => {
  const { service, calls } = setup();
  await service.scrobble({ track: { id: "101", source: "binbash.netease" }, played: 61000 });
  const log = JSON.parse(calls[0].data.logs)[0];
  assert.equal(log.action, "play");
  assert.equal(log.json.time, 61);
  assert.equal(log.json.id, 101);
  await service.scrobble({ track: { id: "101", source: "other.plugin" }, played: 61000 });
  await service.nowPlaying({ track: { id: "not-numeric" } });
  assert.equal(calls.length, 1);
});

test("report failures and anonymous events never break playback", async () => {
  const failing = setup({ fail: true });
  await assert.doesNotReject(() => failing.service.scrobble({ track: { id: "101" }, played: 1000 }));
  assert.equal(failing.calls.length, 1);
  const anonymous = setup({ authenticated: false });
  assert.equal(await anonymous.service.played({ id: "101" }), false);
  assert.equal(await anonymous.service.played({ id: "bad" }), false);
  assert.equal(anonymous.calls.length, 0);
  const active = setup();
  assert.equal(await active.service.played({ id: "101" }), true);
  assert.equal(JSON.parse(active.calls[0].data.logs)[0].json.time, 1);
});
