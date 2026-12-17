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
  const name = text(raw.name, "未知歌曲");
  const result = {
    id: text(raw.id),
    name,
    artists: artists.map(toArtist),
    album: toAlbum(raw.al ?? raw.album ?? {}),
    duration: finiteNumber(raw.dt ?? raw.duration),
    url: `https://music.163.com/song?id=${encodeURIComponent(text(raw.id))}`,
    unavailable: finiteNumber(rights.st) < 0 || Boolean(raw.noCopyrightRcmd),
  };
  const translations = Array.isArray(raw.tns) ? raw.tns.map((value) => text(value).trim()).filter(Boolean) : [];
  const titleTranslation = translations.find((value) => value !== name);
  if (titleTranslation) result.titleTranslation = titleTranslation;
  const aliases = Array.isArray(raw.alia) ? raw.alia.map((value) => text(value).trim()).filter(Boolean) : [];
  if (aliases.length) result.aliases = [...new Set(aliases)];
  return result;
}

export function toCloudTrack(raw = {}) {
  const simple = raw.simpleSong && typeof raw.simpleSong === "object" ? raw.simpleSong : {};
  const songId = [raw.songId, simple.id].map((value) => text(value)).find((value) => /^\d+$/.test(value) && !/^0+$/.test(value)) || "";
  const sourceArtists = Array.isArray(simple.ar) && simple.ar.length
    ? simple.ar
    : Array.isArray(simple.artists) && simple.artists.length
      ? simple.artists
      : [{ name: text(raw.artist, "未知歌手") }];
  const sourceAlbum = simple.al ?? simple.album ?? {};
  const track = toTrack({
    ...simple,
    id: songId,
    name: text(raw.songName || simple.name || raw.fileName, "未知歌曲"),
    ar: sourceArtists,
    al: {
      ...sourceAlbum,
      name: text(raw.album || sourceAlbum.name, "未知专辑"),
      picUrl: text(raw.cover || sourceAlbum.picUrl),
    },
  });
  return { ...track, unavailable: !songId };
}

export function toComment(raw = {}) {
  const user = raw.user || {};
  const replied = Array.isArray(raw.beReplied) ? raw.beReplied[0] : null;
  const result = {
    id: text(raw.commentId ?? raw.id),
    text: text(raw.content),
    user: {
      id: text(user.userId ?? user.id),
      name: text(user.nickname ?? user.name),
      imageUrl: secureImage(user.avatarUrl),
    },
    time: finiteNumber(raw.time),
    likes: finiteNumber(raw.likedCount),
    liked: Boolean(raw.liked),
  };
  if (replied) {
    result.replyTo = {
      id: text(replied.beRepliedCommentId ?? replied.commentId),
      user: { name: text(replied.user?.nickname) },
      text: text(replied.content),
    };
  }
  return result;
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
