import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { createHostRuntime } from "../src/host/runtime.js";
import { nodeCrypto } from "./helpers/node-crypto.js";
import { createMockHost, jsonResponse } from "./helpers/mock-host.js";

test("host runtime wrapper forwards the documented capabilities", () => {
  const mock = createMockHost({ settings: { quality: "sky" } });
  const runtime = createHostRuntime(mock.host);
  assert.equal(runtime.setting("quality"), "sky");
  assert.equal(runtime.storage.get("missing"), null);
  assert.equal(runtime.crypto.md5("abc"), "900150983cd24fb0d6963f7d28e17f72");
  runtime.prompt({ text: "hello" });
  assert.deepEqual(mock.prompts, [{ text: "hello" }]);
});

test("app wiring completes QR login, search, stream, lyrics, and sign-out", async () => {
  let polls = 0;
  const paths = [];
  const fetchImpl = async (url, init) => {
    const path = new URL(url).pathname;
    paths.push(path);
    if (path === "/eapi/login/qrcode/unikey") return jsonResponse({ code: 200, unikey: "app-qr" });
    if (path === "/eapi/login/qrcode/client/login") {
      polls += 1;
      if (polls < 3) return jsonResponse({ code: polls === 1 ? 801 : 802 });
      return jsonResponse({ code: 803 }, { headers: [["set-cookie", "MUSIC_U=app-session; Path=/; HttpOnly"]] });
    }
    if (path === "/eapi/w/nuser/account/get") {
      assert.match(init.headers.Cookie, /MUSIC_U=app-session/);
      return jsonResponse({ code: 200, profile: { userId: 42, nickname: "Tester", avatarUrl: "http://img/avatar.jpg" } }, { headers: [["set-cookie", "__csrf=app-csrf; Path=/"]] });
    }
    if (path === "/eapi/cloudsearch/pc") {
      assert.match(init.headers.Cookie, /MUSIC_U=app-session/);
      return jsonResponse({ code: 200, result: { songs: [{ id: 101, name: "晴天", ar: [{ id: 1, name: "周杰伦" }], al: { id: 2, name: "叶惠美" }, dt: 269000, privilege: { st: 0 } }], songCount: 1 } });
    }
    if (path === "/eapi/song/enhance/player/url/v1") return jsonResponse({ code: 200, data: [{ id: 101, url: "https://cdn/full.mp3", type: "mp3", level: "exhigh", br: 320000, size: 1000, freeTrialInfo: null }] });
    if (path === "/eapi/song/lyric/v1") return jsonResponse({ code: 200, lrc: { lyric: "[00:01.00]Hello" }, tlyric: { lyric: "[00:01.00]你好" }, yrc: { lyric: "[1000,1000](1000,500,0)Hello" } });
    throw new Error(`unexpected request ${path}`);
  };
  const mock = createMockHost({ fetchImpl, settings: { quality: "lossless" } });
  const app = createApp(mock.runtime);
  assert.equal(app.account(), null);
  const account = await app.signIn();
  assert.deepEqual(account, { id: "42", name: "Tester", imageUrl: "https://img/avatar.jpg" });
  assert.equal(app.account().id, "42");
  assert.ok(mock.prompts.some((entry) => entry.qr === "https://music.163.com/login?codekey=app-qr"));
  const result = await app.search({ query: "周杰伦", kind: "tracks" });
  assert.equal(result.tracks[0].name, "晴天");
  assert.equal(result.more, false);
  const stream = await app.stream({ id: "101", quality: "high" });
  assert.equal(stream.quality, "exhigh");
  assert.equal(stream.url, "https://cdn/full.mp3");
  const lyric = await app.lyrics({ id: "101" });
  assert.equal(lyric.translation, "[00:01.00]你好");
  assert.equal(lyric.lines[0].words[0].text, "Hello");
  app.signOut();
  assert.equal(app.account(), null);
  assert.equal(mock.data.has("session.v1"), false);
  assert.equal(mock.data.has("device.v1"), true);
  assert.ok(paths.includes("/eapi/song/lyric/v1"));
});
