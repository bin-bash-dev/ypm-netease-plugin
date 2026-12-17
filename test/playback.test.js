import test from "node:test";
import assert from "node:assert/strict";
import { createPlaybackService } from "../src/playback/service.js";
import { HOST_QUALITY, QUALITY_ORDER, fallbackLevels, isCompleteOffer, resolveQuality, toAudioStream } from "../src/playback/quality.js";

function setup({ handler, preferred = "", authenticated = false }) {
  const calls = [];
  const session = {
    generation: 1,
    cookies: () => (authenticated ? { MUSIC_U: "session" } : {}),
    hasSession: () => authenticated,
    ensureDeviceId: () => "device-1",
    applyIfCurrent: () => true,
  };
  const client = {
    request: async (path, data) => {
      calls.push({ path, data });
      return { result: await handler(path, data), cookies: {} };
    },
  };
  const settings = { get: (key) => (key === "quality" ? preferred : "") };
  const service = createPlaybackService({ client, session, crypto: { md5: () => "unused" }, settings });
  return { service, calls };
}

test("the nine levels keep the archive fallback order", () => {
  assert.deepEqual(QUALITY_ORDER, ["jymaster", "dolby", "sky", "jyeffect", "hires", "lossless", "exhigh", "higher", "standard"]);
  assert.equal(new Set(QUALITY_ORDER).size, 9);
  assert.deepEqual(fallbackLevels("dolby"), ["dolby", "sky", "jyeffect", "hires", "lossless", "exhigh", "higher", "standard"]);
  assert.deepEqual(fallbackLevels("standard"), ["standard"]);
  assert.equal(fallbackLevels("jymaster").length, 9);
});

test("a valid plugin preference overrides the host tier", () => {
  assert.equal(resolveQuality("sky", "lossless"), "sky");
  assert.equal(resolveQuality("", "standard"), "standard");
  assert.equal(resolveQuality("", "high"), "exhigh");
  assert.equal(resolveQuality("", "lossless"), "lossless");
  assert.equal(resolveQuality("bogus", "lossless"), "lossless");
  assert.equal(resolveQuality("", "bogus"), "exhigh");
  assert.deepEqual(HOST_QUALITY, { standard: "standard", high: "exhigh", lossless: "lossless" });
});

test("only a real, non-trial URL counts as a complete offer", () => {
  assert.equal(isCompleteOffer({ url: "https://cdn.test/a.mp3", freeTrialInfo: null }), true);
  assert.equal(isCompleteOffer({ url: "http://cdn.test/a.mp3", freeTrialInfo: "null" }), true);
  assert.equal(isCompleteOffer({ url: "https://cdn.test/a.mp3", freeTrialInfo: {} }), false);
  assert.equal(isCompleteOffer({ url: "https://cdn.test/a.mp3", freeTrialInfo: { start: 0, end: 30 } }), false);
  assert.equal(isCompleteOffer({ url: "", freeTrialInfo: null }), false);
  assert.equal(isCompleteOffer({ url: "file:///etc/passwd" }), false);
  assert.equal(isCompleteOffer(null), false);
});

test("stream downgrades past trial and empty offers and reports the actual level", async () => {
  const { service, calls } = setup({
    preferred: "jymaster",
    handler: (path, data) => {
      assert.equal(path, "/api/song/enhance/player/url/v1");
      assert.equal(data.ids, JSON.stringify(["5257138"]));
      assert.equal(data.encodeType, "flac");
      if (data.level === "jymaster") return { data: [{ id: 5257138, url: "https://cdn.test/trial", freeTrialInfo: { start: 0, end: 30 } }] };
      if (data.level === "dolby") return { data: [{ id: 5257138, url: "", freeTrialInfo: null }] };
      if (data.level === "sky") {
        assert.equal(data.immerseType, "c51");
        return { data: [{ id: 5257138, url: "http://cdn.test/full.flac", type: "flac", level: "sky", br: 999000, size: 123456 }] };
      }
      throw new Error(`unexpected level ${data.level}`);
    },
  });
  const stream = await service.stream({ id: "5257138", quality: "lossless" });
  assert.deepEqual(calls.map((call) => call.data.level), ["jymaster", "dolby", "sky"]);
  assert.deepEqual(stream, { url: "https://cdn.test/full.flac", type: "flac", quality: "sky", bitRate: 999000, size: 123456 });
  assert.equal(Object.hasOwn(stream, "headers"), false);
});

test("host lossless falls through to the next lower complete offer", async () => {
  const { service, calls } = setup({
    handler: (path, data) => data.level === "lossless"
      ? { data: [{ id: 101, url: "https://cdn.test/trial", freeTrialInfo: { start: 0 } }] }
      : { data: [{ id: 101, url: "https://cdn.test/320.mp3", type: "mp3", level: "exhigh", br: 320000, size: 42 }] },
  });
  const stream = await service.stream({ id: "101", quality: "lossless" });
  assert.deepEqual(calls.map((call) => call.data.level), ["lossless", "exhigh"]);
  assert.equal(stream.quality, "exhigh");
  assert.equal(stream.bitRate, 320000);
});

test("stream refuses trial-only results with distinct anonymous and member guidance", async () => {
  const trialOnly = () => ({ data: [{ id: 101, url: "https://cdn.test/trial", freeTrialInfo: { start: 0, end: 30 } }] });
  const anonymous = setup({ handler: trialOnly });
  await assert.rejects(() => anonymous.service.stream({ id: "101", quality: "standard" }), (error) => error.code === "unavailable" && /登录/.test(error.message));
  const member = setup({ handler: trialOnly, authenticated: true });
  await assert.rejects(() => member.service.stream({ id: "101", quality: "standard" }), (error) => error.code === "unavailable" && /会员/.test(error.message));
  assert.equal(member.calls.length, 1);
});

test("stream validates ids before calling the network and serializes output safely", async () => {
  const { service, calls } = setup({ handler: () => ({}) });
  await assert.rejects(() => service.stream({ id: "../../x" }), (error) => error.code === "unavailable");
  assert.equal(calls.length, 0);
  assert.deepEqual(toAudioStream({ url: "http://cdn/a", type: "mp3", level: "higher", br: "192000", size: "99" }, "standard"), {
    url: "https://cdn/a", type: "mp3", quality: "higher", bitRate: 192000, size: 99,
  });
});

test("extended stream metadata carries optional expiry, gain, and peak", () => {
  const stream = toAudioStream({ url: "https://cdn/a", type: "flac", level: "lossless", br: 999000, size: 10, expi: 1200, gain: -5.2, peak: 0.91 }, "lossless", 1700000000000);
  assert.equal(stream.expiresAt, "2023-11-14T22:33:20.000Z");
  assert.equal(stream.gain, -5.2);
  assert.equal(stream.peak, 0.91);
  assert.equal("expiresAt" in toAudioStream({ url: "https://cdn/a" }, "standard", 1700000000000), false);
});
