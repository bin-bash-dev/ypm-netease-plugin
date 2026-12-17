const CONTROL_INTENTS = Object.freeze(["play", "pause", "seek", "next", "previous", "replaceQueue"]);

function safeText(value, limit = 200) {
  return String(value ?? "").slice(0, limit);
}

export function toTogetherViewModel(snapshot = {}, capabilities = {}) {
  const selfId = String(snapshot.selfId ?? "");
  const members = (Array.isArray(snapshot.members) ? snapshot.members : []).map((member, index) => ({
    memberId: `member-${index + 1}`,
    name: safeText(member.name, 80),
    avatarUrl: /^https?:\/\//i.test(String(member.avatarUrl ?? "")) ? safeText(member.avatarUrl, 500) : "",
    isSelf: Boolean(selfId && String(member.id) === selfId),
  }));
  const self = members.find((member) => member.isSelf);
  const controlEnabled = capabilities.playerControl === true;
  return {
    protocolVersion: 1,
    revision: Math.max(0, Number(snapshot.revision) || 0),
    phase: safeText(snapshot.phase || "idle", 32),
    reason: safeText(snapshot.reason, 64),
    roomId: /^\d+$/.test(String(snapshot.roomId ?? "")) ? String(snapshot.roomId) : "",
    isHost: Boolean(snapshot.isHost),
    selfMemberId: self?.memberId ?? "",
    members,
    peer: snapshot.peer ? {
      songId: /^\d+$/.test(String(snapshot.peer.songId ?? "")) ? String(snapshot.peer.songId) : "",
      playStatus: snapshot.peer.playStatus === "PLAY" || snapshot.peer.playStatus === "PAUSE" ? snapshot.peer.playStatus : "",
      progressMs: Math.max(0, Number(snapshot.peer.progressMs) || 0),
    } : null,
    expiresAt: Math.max(0, Number(snapshot.expiresAt) || 0),
    controlEnabled,
    allowedIntents: controlEnabled ? [...CONTROL_INTENTS] : [],
  };
}
