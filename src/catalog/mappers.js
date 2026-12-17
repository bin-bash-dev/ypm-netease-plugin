const text = (value, fallback = "") => String(value ?? fallback);

export function secureImage(value) {
  const url = text(value);
  return /^http:\/\//i.test(url) ? `https://${url.slice(7)}` : url;
}

function finiteNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function isoDate(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return "";
  const d = new Date(n);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

export function timestamp(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return "";
  const d = new Date(n);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

export function toArtist(raw = {}) {
  return {
    id: text(raw.id ?? raw.userId),
    name: text(raw.name, "未知歌手"),
    imageUrl: secureImage(raw.picUrl ?? raw.img1v1Url ?? raw.avatarUrl),
  };
}

export function toAlbum(raw = {}) {
  const type = text(raw.type).toLowerCase();
  const kind = type.includes("single") ? "single" : type === "ep" ? "ep" : type.includes("compilation") ? "compilation" : "album";
  const artists = Array.isArray(raw.artists) ? raw.artists : raw.artist ? [raw.artist] : [];
  return {
    id: text(raw.id),
    name: text(raw.name, "未知专辑"),
    imageUrl: secureImage(raw.picUrl ?? raw.blurPicUrl ?? raw.coverImgUrl),
    artists: artists.map(toArtist),
    released: isoDate(raw.publishTime),
    kind,
    trackCount: finiteNumber(raw.size ?? raw.songCount),
    copyright: text(raw.copyright),
  };
}

export function toTrack(raw = {}, privilege) {
  const rights = privilege ?? raw.privilege ?? {};
  const artists = Array.isArray(raw.ar) ? raw.ar : Array.isArray(raw.artists) ? raw.artists : [];
  return {
    id: text(raw.id),
    name: text(raw.name, "未知歌曲"),
    artists: artists.map(toArtist),
    album: toAlbum(raw.al ?? raw.album ?? {}),
    duration: finiteNumber(raw.dt ?? raw.duration),
    url: `https://music.163.com/song?id=${encodeURIComponent(text(raw.id))}`,
    unavailable: finiteNumber(rights.st) < 0 || Boolean(raw.noCopyrightRcmd),
  };
}

export function toPlaylist(raw = {}, userId = "") {
  const ownerId = text(raw.creator?.userId ?? raw.userId);
  const mine = Boolean(userId) && ownerId === text(userId);
  return {
    id: text(raw.id),
    name: text(raw.name, "未命名歌单"),
    imageUrl: secureImage(raw.coverImgUrl ?? raw.picUrl ?? raw.coverUrl),
    description: text(raw.description),
    owner: text(raw.creator?.nickname),
    trackCount: finiteNumber(raw.trackCount ?? raw.tracks?.length),
    plays: finiteNumber(raw.playCount ?? raw.playcount),
    mine,
    saved: Boolean(raw.subscribed),
    fixed: mine && Number(raw.specialType) === 5,
  };
}

export function toAccount(profile) {
  if (!profile || !profile.userId) return null;
  return {
    id: text(profile.userId),
    name: text(profile.nickname, "网易云用户"),
    imageUrl: secureImage(profile.avatarUrl),
  };
}
