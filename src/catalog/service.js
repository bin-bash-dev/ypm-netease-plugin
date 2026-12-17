import { unavailable, unsupported } from "../shared/errors.js";
import { pageOffset, resourceId } from "../shared/ids.js";
import { toAlbum, toArtist, toPlaylist, toTrack, timestamp } from "./mappers.js";

const PAGE_SIZE = 50;
const MAX_PLAYLIST_ENTRIES = 10000;
const SEARCH_KINDS = {
  tracks: { type: 1, key: "songs", total: "songCount", map: (item) => toTrack(item) },
  albums: { type: 10, key: "albums", total: "albumCount", map: (item) => toAlbum(item) },
  artists: { type: 100, key: "artists", total: "artistCount", map: (item) => toArtist(item) },
  playlists: { type: 1000, key: "playlists", total: "playlistCount", map: null },
};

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

  return { search, album, artist, playlist };
}
