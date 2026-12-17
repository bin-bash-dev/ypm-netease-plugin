import test from "node:test";
import assert from "node:assert/strict";
import { createCatalogService } from "../src/catalog/service.js";
import { secureImage, timestamp } from "../src/catalog/mappers.js";

function setup(handler, { userId = "7" } = {}) {
  const calls = [];
  const session = {
    generation: 1,
    cookies: () => ({ MUSIC_U: "session", __csrf: "csrf" }),
    account: () => ({ id: userId, name: "Tester" }),
    ensureDeviceId: () => "device-1",
    applyIfCurrent: () => true,
  };
  const client = {
    request: async (path, data, options) => {
      calls.push({ path, data, options });
      const result = typeof handler === "function" ? await handler(path, data) : handler[path];
      if (result === undefined) throw new Error(`unexpected path ${path}`);
      return { result, cookies: {} };
    },
  };
  return { service: createCatalogService({ client, session, crypto: { md5: () => "unused" } }), calls };
}

const song = {
  id: 101,
  name: "晴天",
  ar: [{ id: 1, name: "周杰伦", picUrl: "http://img/artist.jpg" }],
  al: { id: 2, name: "叶惠美", picUrl: "http://img/album.jpg", publishTime: Date.UTC(2003, 6, 31) },
  dt: 269000,
  privilege: { st: 0 },
};

test("track search trims input, maps fields, and computes pagination", async () => {
  const { service, calls } = setup((path, data) => {
    assert.equal(path, "/api/cloudsearch/pc");
    assert.deepEqual(data, { s: "周杰伦", type: 1, limit: 50, offset: 0, total: true });
    return { result: { songs: [song], songCount: 51 } };
  });
  const page = await service.search({ query: "  周杰伦 ", kind: "tracks", offset: 0 });
  assert.equal(page.more, true);
  assert.equal(page.total, 51);
  assert.equal(page.tracks.length, 1);
  assert.deepEqual(page.tracks[0], {
    id: "101",
    name: "晴天",
    artists: [{ id: "1", name: "周杰伦", imageUrl: "https://img/artist.jpg" }],
    album: {
      id: "2",
      name: "叶惠美",
      imageUrl: "https://img/album.jpg",
      artists: [],
      released: "2003-07-31",
      kind: "album",
      trackCount: 0,
      copyright: "",
    },
    duration: 269000,
    url: "https://music.163.com/song?id=101",
    unavailable: false,
  });
  assert.equal(calls[0].options.deviceId, "device-1");
  assert.equal(calls[0].options.cookies.MUSIC_U, "session");
});

test("empty searches and unsupported kinds avoid network calls", async () => {
  const { service, calls } = setup({});
  assert.deepEqual(await service.search({ query: "   ", kind: "albums" }), { albums: [], more: false });
  await assert.rejects(() => service.search({ query: "x", kind: "shows" }), (error) => error.code === "unsupported");
  assert.equal(calls.length, 0);
});

test("album, artist, and playlist search kinds map their own shapes", async () => {
  const handler = (path, data) => {
    assert.equal(path, "/api/cloudsearch/pc");
    if (data.type === 10) return { result: { albums: [{ id: 2, name: "叶惠美", picUrl: "http://cover", size: 11, type: "Album" }], albumCount: 1 } };
    if (data.type === 100) return { result: { artists: [{ id: 1, name: "周杰伦", img1v1Url: "http://artist" }], artistCount: 1 } };
    return { result: { playlists: [{ id: 99, name: "我的歌单", coverImgUrl: "http://list", creator: { userId: 7, nickname: "我" }, subscribed: false, specialType: 5, trackCount: 3 }], playlistCount: 1 } };
  };
  const { service } = setup(handler);
  const albums = await service.search({ query: "q", kind: "albums" });
  assert.equal(albums.albums[0].trackCount, 11);
  assert.equal(albums.more, false);
  const artists = await service.search({ query: "q", kind: "artists" });
  assert.deepEqual(artists.artists[0], { id: "1", name: "周杰伦", imageUrl: "https://artist" });
  const playlists = await service.search({ query: "q", kind: "playlists" });
  assert.equal(playlists.playlists[0].mine, true);
  assert.equal(playlists.playlists[0].fixed, true);
  assert.equal(playlists.playlists[0].saved, false);
});

test("album detail applies privilege flags and uses the album for every track", async () => {
  const { service } = setup((path) => {
    assert.equal(path, "/api/v1/album/2");
    return {
      album: { id: 2, name: "叶惠美", picUrl: "http://cover", size: 11, type: "Album", artists: [{ id: 1, name: "周杰伦" }] },
      songs: [song, { ...song, id: 102, name: "以父之名" }],
      privileges: [{ id: 101, st: -200 }, { id: 102, st: 0 }],
    };
  });
  const result = await service.album({ id: "2" });
  assert.equal(result.album.id, "2");
  assert.equal(result.tracks.length, 2);
  assert.equal(result.tracks[0].unavailable, true);
  assert.equal(result.tracks[1].unavailable, false);
  assert.equal(result.tracks[1].album, result.album);
});

test("artist detail loads hot songs and album listing", async () => {
  const { service } = setup((path) => {
    if (path === "/api/v1/artist/1") return { artist: { id: 1, name: "周杰伦" }, hotSongs: [song] };
    if (path === "/api/artist/albums/1") return { hotAlbums: [{ id: 2, name: "叶惠美", size: 11, type: "Album" }] };
    throw new Error(path);
  });
  const result = await service.artist({ id: "1" });
  assert.equal(result.artist.name, "周杰伦");
  assert.equal(result.tracks[0].id, "101");
  assert.equal(result.albums[0].id, "2");
  assert.deepEqual(result.related, []);
});

test("playlist preserves order, hydrates missing tracks, and marks gaps unavailable", async () => {
  const addedAt = Date.UTC(2024, 0, 2, 3, 4, 5);
  const { service, calls } = setup((path, data) => {
    if (path === "/api/v6/playlist/detail") {
      assert.deepEqual(data, { id: "99", n: 1000, s: 0 });
      return {
        playlist: {
          id: 99, name: "我的歌单", coverImgUrl: "http://cover", creator: { userId: 7, nickname: "我" }, specialType: 5, trackCount: 3,
          trackIds: [{ id: 101, at: addedAt }, { id: 102, at: addedAt + 1000 }, { id: 103 }],
          tracks: [song],
        },
        privileges: [{ id: 101, st: 0 }],
      };
    }
    if (path === "/api/v3/song/detail") {
      assert.deepEqual(JSON.parse(data.c), [{ id: "102" }, { id: "103" }]);
      return { songs: [{ ...song, id: 102, name: "以父之名" }], privileges: [{ id: 102, st: 0 }] };
    }
    throw new Error(path);
  });
  const result = await service.playlist({ id: "99" });
  assert.deepEqual(result.tracks.map((track) => track.id), ["101", "102", "103"]);
  assert.equal(result.tracks[0].added, new Date(addedAt).toISOString());
  assert.equal(result.tracks[1].name, "以父之名");
  assert.equal(result.tracks[2].unavailable, true);
  assert.equal(result.mine, true);
  assert.equal(result.fixed, true);
  assert.equal(result.trackCount, 3);
  assert.equal(calls.filter((call) => call.path === "/api/v3/song/detail").length, 1);
});

test("oversized and malformed playlists fail before loading details", async () => {
  const huge = setup((path) => {
    assert.equal(path, "/api/v6/playlist/detail");
    return { playlist: { id: 99, trackIds: Array.from({ length: 10001 }, (_, i) => ({ id: i + 1 })) } };
  });
  await assert.rejects(() => huge.service.playlist({ id: "99" }), (error) => error.code === "unsupported");
  assert.equal(huge.calls.length, 1);
  const missing = setup(() => ({}));
  await assert.rejects(() => missing.service.playlist({ id: "99" }), (error) => error.code === "unavailable");
  const invalid = setup({});
  await assert.rejects(() => invalid.service.playlist({ id: "not-an-id" }), (error) => error.code === "unavailable");
  assert.equal(invalid.calls.length, 0);
});

test("shared mapping helpers are defensive", () => {
  assert.equal(secureImage("http://cover"), "https://cover");
  assert.equal(secureImage("file:///cover"), "file:///cover");
  assert.equal(timestamp(0), "");
  assert.equal(timestamp("bad"), "");
});
