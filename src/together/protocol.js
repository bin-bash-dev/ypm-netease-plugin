export const TOGETHER_PROTOCOL_VERSION = 1;
export const TOGETHER_COMMAND_TYPES = Object.freeze(["PLAY", "PAUSE", "SEEK", "GOTO", "NEXT", "PREVIOUS", "REPLACE"]);
const NUMERIC_TYPES = Object.freeze({ 1: "PLAY", 2: "PAUSE", 4: "GOTO", 5: "PREVIOUS", 6: "NEXT", 300: "PROGRESS", 455: "PLAY" });

export function commandTypeName(raw) {
  if (raw === 300 || raw === "300") return "SEEK";
  if (NUMERIC_TYPES[raw]) return NUMERIC_TYPES[raw];
  const value = String(raw ?? "").toUpperCase();
  return value === "PROGRESS" ? "SEEK" : TOGETHER_COMMAND_TYPES.includes(value) ? value : "UNKNOWN";
}

export function parseInvite(input) {
  const text = String(input ?? "").trim();
  if (!text) return null;
  let url;
  try {
    url = new URL(text);
  } catch {
    try { url = new URL(`https://st.music.163.com/listen-together/share/index.html?${text.replace(/^\?/, "")}`); } catch { return null; }
  }
  if (!/(^|\.)music\.163\.com$/i.test(url.hostname)) return null;
  const roomId = String(url.searchParams.get("roomId") ?? "");
  const inviterId = String(url.searchParams.get("inviterId") ?? "");
  if (!/^\d+$/.test(roomId) || !/^\d+$/.test(inviterId)) return null;
  const songId = String(url.searchParams.get("songId") ?? "");
  return { roomId, inviterId, ...(/^\d+$/.test(songId) ? { songId } : {}) };
}

function member(raw = {}) {
  return {
    id: String(raw.userId ?? raw.id ?? ""),
    name: String(raw.nickname ?? raw.name ?? ""),
    avatarUrl: String(raw.avatarUrl ?? raw.imageUrl ?? ""),
  };
}

export function normalizeRoomInfo(raw = {}) {
  const info = raw.roomInfo ?? raw.room ?? raw ?? {};
  return {
    roomId: String(info.roomId ?? raw.roomId ?? ""),
    creatorId: String(info.creatorId ?? raw.creatorId ?? ""),
    effectiveDurationMs: Math.max(1000, Number(info.effectiveDurationMs) || 1800000),
    members: (Array.isArray(info.roomUsers) ? info.roomUsers : Array.isArray(raw.roomUsers) ? raw.roomUsers : []).map(member),
  };
}

export function normalizePeer(raw) {
  if (!raw || typeof raw !== "object") return null;
  const status = raw.playStatus;
  return {
    songId: String(raw.songId ?? raw.targetSongId ?? ""),
    playStatus: status === true || status === 1 || status === "PLAY" ? "PLAY" : status === false || status === 0 || status === "PAUSE" ? "PAUSE" : "",
    progressMs: Math.max(0, Number(raw.progress) || 0),
  };
}

export function normalizeCommand(raw = {}) {
  const status = raw.playStatus;
  return {
    serverSeq: Math.max(0, Number(raw.serverSeq) || 0),
    clientSeq: Math.max(0, Number(raw.clientSeq) || 0),
    commandId: String(raw.commandId ?? raw.id ?? ""),
    userId: String(raw.userId ?? raw.updateUserId ?? ""),
    ignoreUserIds: Array.isArray(raw.ignoreUserId) ? raw.ignoreUserId.map(String) : [],
    type: commandTypeName(raw.commandType),
    playStatus: status === true || status === 1 || status === "PLAY" ? "PLAY" : status === false || status === 0 || status === "PAUSE" ? "PAUSE" : "",
    progressMs: Math.max(0, Number(raw.progress) || 0),
    targetSongId: String(raw.targetSongId ?? raw.songId ?? ""),
    formerSongId: String(raw.formerSongId ?? ""),
  };
}

export function normalizeStatus(payload = {}) {
  const data = payload.data && typeof payload.data === "object" ? payload.data : payload;
  const room = normalizeRoomInfo(data);
  const info = data.roomInfo ?? {};
  const rawPeer = data.anotherDeviceInfo ?? info.anotherDeviceInfo ?? data.joinerInfo ?? info.joinerInfo ?? data.masterInfo ?? info.masterInfo;
  return { inRoom: data.inRoom !== false, room, peer: normalizePeer(rawPeer) };
}
