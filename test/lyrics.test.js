import test from "node:test";
import assert from "node:assert/strict";
import { createLyricsService } from "../src/lyrics/service.js";
import { isPlaceholderLyrics, lyricText, mapLyrics, parseLrc, parseYrc } from "../src/lyrics/mappers.js";

test("LRC parsing handles multiple timestamps, fractions, and sorting", () => {
  const lines = parseLrc("[00:02.00][00:01.50]Hello\n[01:02.003]World\n[ti:ignored]\n[00:03.5]") ;
  assert.deepEqual(lines, [ { at: 1500, text: "Hello" }, { at: 2000, text: "Hello" }, { at: 62003, text: "World" } ]);
  assert.equal(lyricText({ lyric: "abc" }), "abc");
  assert.equal(lyricText({}), "");
});
test("YRC parsing keeps word timing, merges repeated headers, and aligns translations", () => {
  const yrc = [
    "[1000,2000](1000,500,0)Hello (1500,500,0)world",
    "[1000,1500](1000,1000,0) again",
    "[4000,1500](4000,750,0)Next",
    "[5500,1000]tail",
  ].join("\n");
  const translation = "[00:01.00]你好世界\n[00:04.10]下一句";
  const lines = parseYrc(yrc, translation);
  assert.equal(lines.length, 3);
  assert.equal(lines[0].start, 1000);
  assert.equal(lines[0].end, 3000);
  assert.equal(lines[0].text, "Hello world again");
  assert.equal(lines[0].translation, "你好世界");
  assert.deepEqual(lines[0].words, [
    { start: 1000, end: 1500, text: "Hello " },
    { start: 1500, end: 2000, text: "world" },
    { start: 1000, end: 2000, text: " again" },
  ]);
  assert.equal(lines[1].start, 4000);
  assert.equal(lines[1].end, 5500);
  assert.equal(lines[1].text, "Next");
  assert.equal(lines[1].translation, "下一句");
  assert.equal(lines[2].text, "tail");
  assert.equal(lines[2].translation, undefined);
  assert.equal(parseYrc("[ti:x]\nnoise"), undefined);
});
test("stock lyrics mapping removes placeholders and preserves raw translation", () => {
  assert.equal(isPlaceholderLyrics("[00:00.00]纯音乐，请欣赏"), true);
  assert.equal(isPlaceholderLyrics("[00:00.00]暂无歌词"), true);
  assert.equal(isPlaceholderLyrics("[00:00.00]真正的歌词"), false);
  assert.deepEqual(mapLyrics({ lrc: { lyric: "[00:00.00]纯音乐，请欣赏" }, tlyric: { lyric: "[00:00.00]music" } }), { lrc: "", translation: "" });
  assert.deepEqual(mapLyrics({ nolyric: true, lrc: { lyric: "x" } }), { lrc: "", translation: "" });
  assert.deepEqual(mapLyrics({ uncollected: true }), { lrc: "", translation: "" });
  const mapped = mapLyrics({
    lrc: { lyric: "[00:01.00]Hello world" },
    tlyric: { lyric: "[00:01.00]你好世界" },
    yrc: { lyric: "[1000,2000](1000,500,0)Hello (1500,500,0)world" },
  });
  assert.equal(mapped.lrc, "[00:01.00]Hello world");
  assert.equal(mapped.translation, "[00:01.00]你好世界");
  assert.equal(mapped.lines.length, 1);
  assert.equal(mapped.lines[0].translation, "你好世界");
  assert.equal(mapped.lines[0].words.length, 2);
});
test("lyrics service requests the YRC-capable v1 endpoint with validated id", async () => {
  const calls = [];
  const client = {
    request: async (path, data) => {
      calls.push({ path, data });
      return { result: { lrc: { lyric: "[00:00.00]line" }, tlyric: { lyric: "" }, yrc: { lyric: "[0,1000](0,1000,0)line" } }, cookies: {} };
    },
  };
  const session = { generation: 1, cookies: () => ({}), account: () => null, hasSession: () => false, ensureDeviceId: () => "dev", applyIfCurrent: () => true };
  const service = createLyricsService({ client, session, crypto: { md5: () => "unused" } });
  const result = await service.lyrics({ id: "5257138" });
  assert.deepEqual(calls[0], {
    path: "/api/song/lyric/v1",
    data: { id: "5257138", cp: false, tv: 0, lv: 0, rv: 0, kv: 0, yv: 0, ytv: 0, yrv: 0 },
  });
  assert.equal(result.lines[0].words[0].text, "line");
  await assert.rejects(() => service.lyrics({ id: "bad" }), (error) => error.code === "unavailable");
  assert.equal(calls.length, 1);
});

test("romanization is aligned to YRC lines and preserved as raw LRC", () => {
  const lines = parseYrc("[1000,2000](1000,500,0)Hello (1500,500,0)world\n[4000,1000]Next", "[00:01.00]你好世界", "[00:01.00]ni hao shi jie\n[00:04.00]xia yi ju");
  assert.equal(lines[0].romanization, "ni hao shi jie");
  assert.equal(lines[1].romanization, "xia yi ju");
  const mapped = mapLyrics({
    lrc: { lyric: "[00:01.00]Hello world" },
    romalrc: { lyric: "[00:01.00]Hello world roman" },
    yrc: { lyric: "[1000,2000](1000,500,0)Hello (1500,500,0)world" },
  });
  assert.equal(mapped.romanization, "[00:01.00]Hello world roman");
  assert.equal(mapped.lines[0].romanization, "Hello world roman");
});

test("missing online lyrics fall back to embedded cloud lyrics when logged in", async () => {
  const calls = [];
  const client = {
    request: async (path, data) => {
      calls.push({ path, data });
      if (path === "/api/song/lyric/v1") return { result: { lrc: { lyric: "[00:00.00]纯音乐，请欣赏" }, tlyric: { lyric: "" } }, cookies: {} };
      if (path === "/api/cloud/lyric/get") return { result: { lrc: { lyric: "[00:01.00]embedded" }, tlyric: { lyric: "[00:01.00]内嵌翻译" } }, cookies: {} };
      throw new Error(path);
    },
  };
  const session = { generation: 1, cookies: () => ({ MUSIC_U: "session" }), account: () => ({ id: "7" }), hasSession: () => true, ensureDeviceId: () => "dev", applyIfCurrent: () => true };
  const service = createLyricsService({ client, session, crypto: { md5: () => "unused" } });
  const result = await service.lyrics({ id: "101" });
  assert.deepEqual(calls[1], { path: "/api/cloud/lyric/get", data: { userId: "7", songId: "101", lv: -1, kv: -1 } });
  assert.equal(result.lrc, "[00:01.00]embedded");
  assert.equal(result.translation, "[00:01.00]内嵌翻译");
  assert.equal("lines" in result, false);
});
