import { failed, signInRequired, unavailable, unsupported } from "../shared/errors.js";
import { pageOffset, resourceId } from "../shared/ids.js";
import { toAlbum, toArtist, toCloudTrack, toComment, toPlaylist, toTrack, timestamp } from "./mappers.js";

const PAGE_SIZE = 50;
const COMMENT_PAGE = 20;
const MAX_PLAYLIST_ENTRIES = 10000;
const SEARCH_KINDS = {
  tracks: { type: 1, key: "songs", total: "songCount", map: (item) => toTrack(item) },
  albums: { type: 10, key: "albums", total: "albumCount", map: (item) => toAlbum(item) },
  artists: { type: 100, key: "artists", total: "artistCount", map: (item) => toArtist(item) },
  playlists: { type: 1000, key: "playlists", total: "playlistCount", map: null },
};

function requiredName(value, label) {
  const name = String(value ?? "").trim();
  if (!name) throw failed(`${label}不能为空`);
  return name;
}

function normalizeIds(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.map((value) => resourceId(value, "歌曲")))];
}

function isLikedPlaylist(raw, userId) {
  return Number(raw?.specialType) === 5 && (!raw?.creator?.userId || String(raw.creator.userId) === String(userId));
}

export function createCatalogService({ client, session, crypto }) {
  async function request(path, data = {}) {
    const epoch = session.generation;
    const { result, cookies } = await client.request(path, data, {
      cookies: session.cookies(),
      deviceId: session.ensureDeviceId(crypto),
    });
    session.applyIfCurrent(epoch, cookies);
    return result;
  }

  function requireAccount() {
    const account = session.account();
    if (!account || !session.hasSession()) throw signInRequired();
    return account;
  }

  async function search({ query = "", kind = "tracks", offset = 0 } = {}) {
    const spec = SEARCH_KINDS[kind];
    if (!spec) throw unsupported("不支持这种搜索类型");
    const keyword = String(query ?? "").trim();
    if (!keyword) return { [kind]: [], more: false };
    const start = pageOffset(offset);
    const payload = await request("/api/cloudsearch/pc", {
      s: keyword,
      type: spec.type,
      limit: PAGE_SIZE,
      offset: start,
      total: true,
    });
    const result = payload.result ?? {};
    const items = Array.isArray(result[spec.key]) ? result[spec.key] : [];
    const userId = session.account()?.id ?? "";
    const map = spec.map ?? ((item) => toPlaylist(item, userId));
    const mapped = items.map(map);
    const total = result[spec.total];
    const more = typeof total === "number" ? start + items.length < total : Boolean(result.hasMore);
    return { [kind]: mapped, more, ...(typeof total === "number" ? { total } : {}) };
  }

  async function suggest({ query = "" } = {}) {
    const keyword = String(query ?? "").trim();
    if (!keyword) return [];
    const payload = await request("/api/search/suggest/web", { s: keyword });
    const result = payload.result ?? {};
    return [...new Set([
      ...(result.songs || []).map((item) => item?.name),
      ...(result.artists || []).map((item) => item?.name),
      ...(result.albums || []).map((item) => item?.name),
    ].filter(Boolean))].slice(0, 10);
  }

  async function hotSearches() {
    const payload = await request("/api/hotsearchlist/get", {});
    const items = Array.isArray(payload.data) ? payload.data : Array.isArray(payload.result?.hots) ? payload.result.hots : [];
    return items.map((item) => {
      const word = String(item?.searchWord ?? item?.keyword ?? item?.first ?? "");
      const hint = String(item?.content ?? item?.subTitle ?? "");
      return hint ? { word, hint } : word;
    }).filter((item) => typeof item === "string" ? item : item.word);
  }

  async function album({ id } = {}) {
    const albumId = resourceId(id, "专辑");
    const payload = await request(`/api/v1/album/${albumId}`);
    const privileges = new Map((payload.privileges || []).map((entry) => [String(entry.id), entry]));
    const mappedAlbum = toAlbum(payload.album ?? {});
    const tracks = (payload.songs || []).map((song) => ({
      ...toTrack(song, privileges.get(String(song.id))),
      album: mappedAlbum,
    }));
    return { album: mappedAlbum, tracks };
  }

  async function artist({ id } = {}) {
    const artistId = resourceId(id, "歌手");
    const [detail, albums] = await Promise.all([
      request(`/api/v1/artist/${artistId}`),
      request(`/api/artist/albums/${artistId}`, { limit: 100, offset: 0, total: true }),
    ]);
    return {
      artist: toArtist(detail.artist ?? {}),
      tracks: (detail.hotSongs || []).map((track) => toTrack(track)),
      albums: (albums.hotAlbums || []).map((item) => toAlbum(item)),
      related: [],
    };
  }

  async function trackDetails(ids) {
    const found = new Map();
    for (let at = 0; at < ids.length; at += 500) {
      const batch = ids.slice(at, at + 500);
      const payload = await request("/api/v3/song/detail", {
        c: JSON.stringify(batch.map((id) => ({ id }))),
      });
      const privileges = new Map((payload.privileges || []).map((entry) => [String(entry.id), entry]));
      for (const song of payload.songs || []) {
        const mapped = toTrack(song, privileges.get(String(song.id)));
        found.set(mapped.id, mapped);
      }
    }
    return found;
  }

  async function playlist({ id } = {}) {
    const playlistId = resourceId(id, "歌单");
    const payload = await request("/api/v6/playlist/detail", { id: playlistId, n: 1000, s: 0 });
    if (!payload.playlist) throw unavailable("歌单不存在，或没有访问权限");
    const raw = payload.playlist;
    const entries = (raw.trackIds || []).map((entry) => ({ id: String(entry.id), added: timestamp(entry.at) }));
    if (entries.length > MAX_PLAYLIST_ENTRIES) {
      throw unsupported("该歌单超过一万首，暂不支持一次载入，请拆分后再打开");
    }
    const privileges = new Map((payload.privileges || []).map((entry) => [String(entry.id), entry]));
    const known = new Map((raw.tracks || []).map((song) => {
      const mapped = toTrack(song, privileges.get(String(song.id)));
      return [mapped.id, mapped];
    }));
    const missing = [...new Set(entries.map((entry) => entry.id).filter((id) => !known.has(id)))];
    if (missing.length) {
      const extra = await trackDetails(missing);
      for (const [trackId, track] of extra) known.set(trackId, track);
    }
    const placeholder = (id) => ({ id, name: "歌曲暂不可用", artists: [], unavailable: true });
    const tracks = entries.length
      ? entries.map((entry) => {
          const track = known.get(entry.id) ?? placeholder(entry.id);
          return entry.added ? { ...track, added: entry.added } : track;
        })
      : [...known.values()];
    return {
      ...toPlaylist(raw, session.account()?.id ?? ""),
      tracks,
      trackCount: Number.isFinite(Number(raw.trackCount)) ? Number(raw.trackCount) : tracks.length,
    };
  }

  async function playlists() {
    const user = requireAccount();
    const result = [];
    for (let offset = 0; offset < 10000; offset += 1000) {
      const payload = await request("/api/user/playlist", { uid: user.id, limit: 1000, offset, includeVideo: false });
      const items = Array.isArray(payload.playlist) ? payload.playlist : [];
      result.push(...items.map((item) => toPlaylist(item, user.id)));
      if (!payload.more || !items.length) return result;
    }
    throw unsupported("账号歌单数量超过插件当前支持范围");
  }

  async function likedListId(user) {
    for (let offset = 0; offset < 10000; offset += 1000) {
      const payload = await request("/api/user/playlist", { uid: user.id, limit: 1000, offset, includeVideo: false });
      const items = Array.isArray(payload.playlist) ? payload.playlist : [];
      const found = items.find((item) => isLikedPlaylist(item, user.id));
      if (found?.id != null) return String(found.id);
      if (!payload.more || !items.length) return "";
    }
    return "";
  }

  async function likedEntries(user) {
    const listId = await likedListId(user);
    if (listId) {
      const payload = await request("/api/v6/playlist/detail", { id: listId, n: 0, s: 0 });
      const raw = payload.playlist;
      if (raw && Array.isArray(raw.trackIds)) {
        const privileges = new Map((payload.privileges || []).map((entry) => [String(entry.id), entry]));
        const entries = raw.trackIds.map((entry) => ({ id: String(entry.id), at: Number(entry.at) || 0, added: timestamp(entry.at) }))
          .sort((a, b) => b.at - a.at)
          .map(({ id, added }) => ({ id, added }));
        const known = new Map((raw.tracks || []).map((song) => {
          const mapped = toTrack(song, privileges.get(String(song.id)));
          return [mapped.id, mapped];
        }));
        return { entries, known };
      }
    }
    const payload = await request("/api/song/like/get", { uid: user.id });
    return { entries: (payload.ids || []).map((id) => ({ id: String(id), added: "" })), known: new Map() };
  }

  async function liked({ offset = 0 } = {}) {
    const user = requireAccount();
    const snapshot = await likedEntries(user);
    const start = pageOffset(offset);
    const slice = snapshot.entries.slice(start, start + PAGE_SIZE);
    const missing = [...new Set(slice.map((entry) => entry.id).filter((id) => !snapshot.known.has(id)))];
    if (missing.length) {
      const extra = await trackDetails(missing);
      for (const [id, track] of extra) snapshot.known.set(id, track);
    }
    const tracks = slice.map(({ id, added }) => {
      const track = snapshot.known.get(id) ?? { id, name: "歌曲暂不可用", artists: [], unavailable: true };
      return added ? { ...track, added } : track;
    });
    return { tracks, more: start + PAGE_SIZE < snapshot.entries.length };
  }

  async function isLiked({ ids = [] } = {}) {
    const values = Array.isArray(ids) ? ids.map((id) => String(id)) : [];
    if (!session.hasSession()) return Object.fromEntries(values.map((id) => [id, false]));
    const user = requireAccount();
    const payload = await request("/api/song/like/get", { uid: user.id });
    const likedSet = new Set((payload.ids || []).map((id) => String(id)));
    return Object.fromEntries(values.map((id) => [id, likedSet.has(id)]));
  }

  async function like({ id, on } = {}) {
    requireAccount();
    await request("/api/radio/like", { alg: "itembased", trackId: resourceId(id, "歌曲"), like: Boolean(on), time: "3" });
  }

  async function savedAlbums({ offset = 0 } = {}) {
    requireAccount();
    const payload = await request("/api/album/sublist", { limit: PAGE_SIZE, offset: pageOffset(offset), total: true });
    return (payload.data || []).map((item) => ({ ...toAlbum(item), saved: true }));
  }

  async function saveAlbum({ id, on } = {}) {
    requireAccount();
    const albumId = resourceId(id, "专辑");
    await request(`/api/album/${on ? "sub" : "unsub"}`, { id: albumId });
  }

  async function followArtist({ id, on } = {}) {
    requireAccount();
    const artistId = resourceId(id, "歌手");
    await request(`/api/artist/${on ? "sub" : "unsub"}`, { artistId, artistIds: `[${artistId}]` });
  }

  async function recent() {
    requireAccount();
    const payload = await request("/api/play-record/song/list", { limit: 50 });
    return (payload.data?.list || []).filter((entry) => entry?.data?.id).map((entry) => toTrack(entry.data));
  }

  async function createPlaylist({ name } = {}) {
    const user = requireAccount();
    const cleanName = requiredName(name, "歌单名");
    const payload = await request("/api/playlist/create", { name: cleanName, privacy: "0", type: "NORMAL" });
    const id = payload.id ?? payload.playlist?.id;
    if (id == null) throw failed("网易云未返回新歌单编号");
    return { ...toPlaylist({ ...(payload.playlist || {}), id, name: payload.playlist?.name ?? cleanName }, user.id), mine: true };
  }

  async function renamePlaylist({ id, name } = {}) {
    requireAccount();
    const playlistId = resourceId(id, "歌单");
    await request("/api/playlist/update/name", { id: playlistId, name: requiredName(name, "歌单名") });
  }

  async function deletePlaylist({ id } = {}) {
    requireAccount();
    const playlistId = resourceId(id, "歌单");
    await request("/api/playlist/remove", { ids: `[${playlistId}]` });
  }

  async function addToPlaylist({ id, trackIds = [] } = {}) {
    requireAccount();
    const playlistId = resourceId(id, "歌单");
    const ids = normalizeIds(trackIds);
    if (!ids.length) return;
    await request("/api/playlist/manipulate/tracks", { op: "add", pid: playlistId, trackIds: JSON.stringify(ids), imme: "true" });
  }

  async function removeFromPlaylist({ id, trackIds = [] } = {}) {
    requireAccount();
    const playlistId = resourceId(id, "歌单");
    const ids = normalizeIds(trackIds);
    if (!ids.length) return;
    await request("/api/playlist/manipulate/tracks", { op: "del", pid: playlistId, trackIds: JSON.stringify(ids), imme: "true" });
  }

  async function savePlaylist({ id, on } = {}) {
    requireAccount();
    const playlistId = resourceId(id, "歌单");
    await request(`/api/playlist/${on ? "subscribe" : "unsubscribe"}`, { id: playlistId });
  }

  async function movePlaylistTrack({ id, from, to } = {}) {
    requireAccount();
    const playlistId = resourceId(id, "歌单");
    const start = Number(from);
    const target = Number(to);
    if (!Number.isInteger(start) || !Number.isInteger(target) || start < 0 || target < 0) throw unavailable("无效的歌单曲目位置");
    const payload = await request("/api/v6/playlist/detail", { id: playlistId, n: 0, s: 0 });
    const raw = payload.playlist?.trackIds;
    if (!Array.isArray(raw)) throw unavailable("歌单不存在，或没有访问权限");
    if (start >= raw.length || target >= raw.length) throw unavailable("歌单曲目位置超出范围");
    const ids = raw.map((entry) => String(entry.id));
    if (start === target) return;
    const [moved] = ids.splice(start, 1);
    ids.splice(target, 0, moved);
    await request("/api/playlist/manipulate/tracks", { op: "update", pid: playlistId, trackIds: JSON.stringify(ids.map(Number)) });
  }

  async function cloudPage(offset) {
    requireAccount();
    const start = pageOffset(offset);
    const payload = await request("/api/v1/cloud/get", { limit: PAGE_SIZE, offset: start });
    if (!Array.isArray(payload.data)) throw failed("网易云返回了无法识别的响应，请稍后重试");
    const tracks = payload.data.map((item) => toCloudTrack(item));
    const next = start + payload.data.length;
    const more = payload.data.length > 0 && (payload.hasMore == null ? Number(payload.count) > next : payload.hasMore === true || payload.hasMore === 1);
    const tabs = [];
    if (start > 0) tabs.push({ title: "上一页", page: `cloud:${Math.max(0, start - PAGE_SIZE)}` });
    if (more) tabs.push({ title: "下一页", page: `cloud:${next}` });
    return { title: "我的云盘", sections: [{ title: "我的云盘", style: "songs", tracks }], ...(tabs.length ? { tabs } : {}) };
  }

  async function chartsPage() {
    const payload = await request("/api/toplist/detail");
    const userId = session.account()?.id ?? "";
    const playlists = (payload.list || []).map((item) => ({
      ...toPlaylist(item, userId),
      tracks: (item.tracks || []).slice(0, 3).map((track) => toTrack(track)),
    }));
    return { title: "排行榜", sections: [{ title: "排行榜", style: "charts", playlists }], tabs: [{ title: "推荐", page: "home" }, { title: "我的云盘", page: "cloud" }] };
  }

  async function home() {
    const [recommended, tops] = await Promise.all([
      request("/api/personalized/playlist", { limit: 12, total: true, n: 1000 }),
      request("/api/toplist/detail"),
    ]);
    const userId = session.account()?.id ?? "";
    const playlists = (recommended.result || []).map((item) => toPlaylist(item, userId));
    const charts = (tops.list || []).map((item) => ({
      ...toPlaylist(item, userId),
      tracks: (item.tracks || []).slice(0, 3).map((track) => toTrack(track)),
    }));
    const sections = [];
    if (playlists.length) sections.push({ title: "推荐歌单", style: "shelf", playlists });
    if (charts.length) sections.push({ title: "排行榜", style: "charts", playlists: charts });
    return { sections, tabs: [{ title: "推荐", page: "home" }, { title: "排行榜", page: "charts" }, { title: "我的云盘", page: "cloud" }] };
  }

  async function browse({ page = "" } = {}) {
    const value = String(page ?? "");
    if (!value || value === "home") return home();
    if (value === "cloud") return cloudPage(0);
    if (/^cloud:\d+$/.test(value)) return cloudPage(Number(value.slice(6)));
    if (value === "charts") return chartsPage();
    throw unsupported("不支持这个发现页面");
  }

  async function comments({ id, sort = "new", offset = 0 } = {}) {
    const songId = resourceId(id, "歌曲");
    const hot = sort === "hot";
    const payload = await request(`/api/v1/resource/comments/R_SO_4_${songId}`, { rid: songId, limit: COMMENT_PAGE, offset: pageOffset(offset) });
    const list = hot ? payload.hotComments : payload.comments;
    return { comments: (Array.isArray(list) ? list : []).map((item) => toComment(item)), total: Number(payload.total) || 0, more: hot ? false : Boolean(payload.more) };
  }

  async function postComment({ id, text, replyTo } = {}) {
    requireAccount();
    const songId = resourceId(id, "歌曲");
    const content = requiredName(text, "评论内容");
    const threadId = `R_SO_4_${songId}`;
    const payload = replyTo
      ? await request("/api/resource/comments/reply", { threadId, commentId: resourceId(replyTo, "评论"), content })
      : await request("/api/resource/comments/add", { threadId, content });
    const comment = payload.comment ?? payload.data?.comment;
    return comment ? toComment(comment) : null;
  }

  async function likeComment({ id, commentId, on } = {}) {
    requireAccount();
    const songId = resourceId(id, "歌曲");
    const target = resourceId(commentId, "评论");
    await request(`/api/v1/comment/${on ? "like" : "unlike"}`, { threadId: `R_SO_4_${songId}`, commentId: target });
  }

  return {
    search, suggest, hotSearches, album, artist, playlist, playlists, liked, isLiked, like,
    savedAlbums, saveAlbum, followArtist, recent, createPlaylist, renamePlaylist, deletePlaylist,
    addToPlaylist, removeFromPlaylist, savePlaylist, movePlaylistTrack, home, browse, comments,
    postComment, likeComment,
  };
}
