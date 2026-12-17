import test from "node:test";
import assert from "node:assert/strict";
import { createCatalogService } from "../src/catalog/service.js";

function setup(handler, { account = { id: "7", name: "Tester" }, authenticated = true } = {}) {
  const calls = [];
  const session = {
    generation: 1,
    cookies: () => (authenticated ? { MUSIC_U: "session", __csrf: "csrf" } : {}),
    account: () => account,
    hasSession: () => authenticated,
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

const rawSong = { id: 1, name: "One", ar: [{ id: 1, name: "Artist" }], al: { id: 2, name: "Album" }, dt: 1000 };

test("playlists follows every page and marks liked and subscribed lists", async () => {
  const { service, calls } = setup((path, data) => {
    assert.equal(path, "/api/user/playlist");
    assert.equal(data.uid, "7");
    if (data.offset === 0) return { more: true, playlist: [
      { id: 500, name: "我喜欢的音乐", creator: { userId: 7, nickname: "Tester" }, specialType: 5, trackCount: 2 },
      { id: 501, name: "Created", creator: { userId: 7 }, trackCount: 0 },
    ] };
    if (data.offset === 1000) return { more: false, playlist: [{ id: 502, name: "Saved", creator: { userId: 9, nickname: "Other" }, subscribed: true }] };
    throw new Error(`offset ${data.offset}`);
  });
  const result = await service.playlists();
  assert.deepEqual(calls.map((call) => call.data.offset), [0, 1000]);
  assert.deepEqual(result.map((item) => item.id), ["500", "501", "502"]);
  assert.equal(result[0].fixed, true);
  assert.equal(result[0].mine, true);
  assert.equal(result[2].saved, true);
  assert.equal(result[2].mine, false);
});

test("liked orders by favourite time, hydrates missing tracks, and reports gaps", async () => {
  const { service, calls } = setup((path, data) => {
    if (path === "/api/user/playlist") return { more: false, playlist: [{ id: 500, specialType: 5, creator: { userId: 7 } }] };
    if (path === "/api/v6/playlist/detail") {
      assert.deepEqual(data, { id: "500", n: 0, s: 0 });
      return {
        playlist: { trackIds: [{ id: 2, at: 300 }, { id: 1, at: 200 }, { id: 3 }], tracks: [{ ...rawSong, id: 2, name: "Two" }] },
        privileges: [{ id: 2, st: 0 }],
      };
    }
    if (path === "/api/v3/song/detail") {
      assert.deepEqual(JSON.parse(data.c), [{ id: "1" }, { id: "3" }]);
      return { songs: [{ ...rawSong, id: 1 }], privileges: [{ id: 1, st: 0 }] };
    }
    if (path === "/api/song/like/get") return { ids: [1, 2] };
    throw new Error(path);
  });
  const page = await service.liked({ offset: 0 });
  assert.deepEqual(page.tracks.map((track) => track.id), ["2", "1", "3"]);
  assert.equal(page.tracks[0].added, new Date(300).toISOString());
  assert.equal(page.tracks[1].added, new Date(200).toISOString());
  assert.equal(page.tracks[2].unavailable, true);
  assert.equal(page.more, false);
  assert.deepEqual(await service.isLiked({ ids: ["1", "3"] }), { "1": true, "3": false });
  assert.ok(calls.some((call) => call.path === "/api/song/like/get"));
});

test("anonymous isLiked returns false without a network call", async () => {
  const { service, calls } = setup({}, { account: null, authenticated: false });
  assert.deepEqual(await service.isLiked({ ids: ["1", "2"] }), { "1": false, "2": false });
  assert.equal(calls.length, 0);
});

test("like, album and artist collections, and recent tracks use account endpoints", async () => {
  const paths = [];
  const { service } = setup((path, data) => {
    paths.push(path);
    if (path === "/api/radio/like") return { code: 200, data: Boolean(data.like) };
    if (path === "/api/album/sublist") return { data: [{ id: 2, name: "Album", picUrl: "http://cover" }] };
    if (path === "/api/album/sub" || path === "/api/album/unsub") return { code: 200 };
    if (path === "/api/artist/sub" || path === "/api/artist/unsub") return { code: 200 };
    if (path === "/api/play-record/song/list") return { data: { list: [{ data: rawSong }, { data: null }] } };
    throw new Error(path);
  });
  await service.like({ id: "101", on: true });
  await service.like({ id: "101", on: false });
  const albums = await service.savedAlbums({ offset: 0 });
  assert.equal(albums[0].saved, true);
  assert.equal(albums[0].imageUrl, "https://cover");
  await service.saveAlbum({ id: "2", on: true });
  await service.saveAlbum({ id: "2", on: false });
  await service.followArtist({ id: "3", on: true });
  await service.followArtist({ id: "3", on: false });
  const recent = await service.recent();
  assert.equal(recent.length, 1);
  assert.equal(recent[0].id, "1");
  assert.ok(paths.includes("/api/album/unsub"));
  assert.ok(paths.includes("/api/artist/unsub"));
});

test("playlist writes validate inputs, serialize ids, and reorder by final position", async () => {
  const orderCalls = [];
  const { service, calls } = setup((path, data) => {
    if (path === "/api/playlist/create") return { id: 88, playlist: { name: data.name, creator: { userId: 7 } } };
    if (path === "/api/playlist/manipulate/tracks") { if (data.op === "update") orderCalls.push(data); return { code: 200 }; }
    if (path === "/api/playlist/update/name" || path === "/api/playlist/remove" || path === "/api/playlist/subscribe" || path === "/api/playlist/unsubscribe") return { code: 200 };
    if (path === "/api/v6/playlist/detail") return { playlist: { trackIds: [{ id: 1 }, { id: 2 }, { id: 3 }] } };
    throw new Error(path);
  });
  const created = await service.createPlaylist({ name: "New list" });
  assert.equal(created.id, "88");
  assert.equal(created.name, "New list");
  assert.equal(created.mine, true);
  await service.renamePlaylist({ id: "88", name: "Renamed" });
  await service.deletePlaylist({ id: "88" });
  await service.addToPlaylist({ id: "88", trackIds: ["1", "2", "1"] });
  await service.removeFromPlaylist({ id: "88", trackIds: ["2"] });
  await service.savePlaylist({ id: "88", on: true });
  await service.savePlaylist({ id: "88", on: false });
  await service.movePlaylistTrack({ id: "88", from: 0, to: 2 });
  assert.deepEqual(orderCalls, [{ op: "update", pid: "88", trackIds: "[2,3,1]" }]);
  const added = calls.find((call) => call.path === "/api/playlist/manipulate/tracks" && call.data.op === "add");
  assert.equal(added.data.trackIds, JSON.stringify(["1", "2"]));
  const removed = calls.find((call) => call.path === "/api/playlist/manipulate/tracks" && call.data.op === "del");
  assert.equal(removed.data.trackIds, JSON.stringify(["2"]));
  assert.deepEqual(calls.find((call) => call.path === "/api/playlist/remove").data, { ids: "[88]" });
  await assert.rejects(() => service.movePlaylistTrack({ id: "88", from: 5, to: 0 }), (error) => error.code === "unavailable");
  assert.equal(orderCalls.length, 1);
});

test("cloud browse maps uploads, keeps upload song ids, and paginates", async () => {
  const { service } = setup((path, data) => {
    assert.equal(path, "/api/v1/cloud/get");
    if (data.offset === 0) return { hasMore: true, data: [{ songId: 700, songName: "Uploaded", artist: "Uploader", album: "My Album", cover: "http://cover", simpleSong: { id: 999, name: "Public", ar: [{ id: 1, name: "Uploader" }], al: { id: 2, name: "Other" }, dt: 2000 } }] };
    if (data.offset === 1) return { hasMore: false, data: [] };
    throw new Error(`offset ${data.offset}`);
  });
  const first = await service.browse({ page: "cloud" });
  const track = first.sections[0].tracks[0];
  assert.equal(track.id, "700");
  assert.equal(track.name, "Uploaded");
  assert.equal(track.album.name, "My Album");
  assert.equal(track.album.imageUrl, "https://cover");
  assert.equal(track.unavailable, false);
  assert.equal(first.tabs[0].page, "cloud:1");
  const next = await service.browse({ page: "cloud:1" });
  assert.equal(next.tabs[0].page, "cloud:0");
});

test("home and charts map discovery sections and reject unknown pages", async () => {
  const { service } = setup((path) => {
    if (path === "/api/personalized/playlist") return { result: [{ id: 11, name: "Recommended", coverImgUrl: "http://cover" }] };
    if (path === "/api/toplist/detail") return { list: [{ id: 21, name: "Chart", coverImgUrl: "http://chart", tracks: [rawSong] }] };
    throw new Error(path);
  });
  const home = await service.home();
  assert.deepEqual(home.sections.map((section) => section.title), ["推荐歌单", "排行榜"]);
  assert.equal(home.sections[1].playlists[0].tracks[0].id, "1");
  const charts = await service.browse({ page: "charts" });
  assert.equal(charts.title, "排行榜");
  await assert.rejects(() => service.browse({ page: "unknown" }), (error) => error.code === "unsupported");
});

test("comments map threads and write operations use the song thread id", async () => {
  const writes = [];
  const { service } = setup((path, data) => {
    if (path.startsWith("/api/v1/resource/comments/R_SO_4_101")) {
      assert.equal(data.rid, "101");
      return { total: 2, more: true, comments: [{ commentId: 1, content: "New", user: { userId: 7, nickname: "A" }, time: 10, likedCount: 2, liked: false, beReplied: [{ beRepliedCommentId: 0, content: "Parent", user: { nickname: "B" } }] }], hotComments: [{ commentId: 2, content: "Hot", user: { userId: 8, nickname: "C" }, liked: true }] };
    }
    if (path === "/api/resource/comments/add" || path === "/api/resource/comments/reply") { writes.push({ path, data }); return { comment: { commentId: 9, content: data.content, user: { userId: 7, nickname: "Tester" } } }; }
    if (path === "/api/v1/comment/like" || path === "/api/v1/comment/unlike") { writes.push({ path, data }); return { code: 200 }; }
    throw new Error(path);
  });
  const fresh = await service.comments({ id: "101", sort: "new", offset: 0 });
  assert.equal(fresh.total, 2);
  assert.equal(fresh.more, true);
  assert.equal(fresh.comments[0].replyTo.text, "Parent");
  assert.equal(fresh.comments[0].user.imageUrl, "");
  const hot = await service.comments({ id: "101", sort: "hot", offset: 0 });
  assert.equal(hot.comments[0].id, "2");
  assert.equal(hot.more, false);
  const posted = await service.postComment({ id: "101", text: "Hello" });
  assert.equal(posted.id, "9");
  await service.postComment({ id: "101", text: "Reply", replyTo: "1" });
  await service.likeComment({ id: "101", commentId: "9", on: true });
  await service.likeComment({ id: "101", commentId: "9", on: false });
  assert.deepEqual(writes[0].data, { threadId: "R_SO_4_101", content: "Hello" });
  assert.deepEqual(writes[1].data, { threadId: "R_SO_4_101", commentId: "1", content: "Reply" });
  assert.deepEqual(writes[2].data, { threadId: "R_SO_4_101", commentId: "9" });
});

test("suggestions and hot searches are normalized and deduplicated", async () => {
  const { service } = setup((path, data) => {
    if (path === "/api/search/suggest/web") return { result: { songs: [{ name: "A" }, { name: "B" }], artists: [{ name: "A" }], albums: [] } };
    if (path === "/api/hotsearchlist/get") return { data: [{ searchWord: "One", content: "Hint" }, { searchWord: "Two" }] };
    throw new Error(path);
  });
  assert.deepEqual(await service.suggest({ query: "  q " }), ["A", "B"]);
  assert.deepEqual(await service.hotSearches(), [{ word: "One", hint: "Hint" }, "Two"]);
  assert.deepEqual(await service.suggest({ query: "  " }), []);
});
