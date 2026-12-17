import { normalizeCommand } from "./protocol.js";

export function createCommandSequencer({ userId = "" } = {}) {
  let clientSeq = 0;
  let lastServerSeq = 0;
  const seen = new Set();
  return {
    get lastServerSeq() { return lastServerSeq; },
    nextClientSeq() { clientSeq += 1; return clientSeq; },
    accept(raw) {
      const command = normalizeCommand(raw);
      if (command.userId && command.userId === String(userId)) return { accepted: false, reason: "own-echo" };
      if (command.ignoreUserIds.includes(String(userId))) return { accepted: false, reason: "ignored" };
      if (command.commandId) {
        if (seen.has(command.commandId)) return { accepted: false, reason: "duplicate" };
        seen.add(command.commandId);
        if (seen.size > 512) seen.delete(seen.values().next().value);
      }
      if (command.serverSeq > 0 && command.serverSeq <= lastServerSeq) return { accepted: false, reason: "stale" };
      if (command.serverSeq > 0) lastServerSeq = command.serverSeq;
      return { accepted: true, command };
    },
    reset() { clientSeq = 0; lastServerSeq = 0; seen.clear(); },
  };
}

export function commandToIntents(command, local = {}) {
  if (!command || command.type === "REPLACE" || command.type === "UNKNOWN") return [];
  const playing = Boolean(local.playing);
  const currentSongId = String(local.currentSongId ?? "");
  const targetSongId = String(command.targetSongId ?? "");
  if (["GOTO", "NEXT", "PREVIOUS"].includes(command.type) || (targetSongId && targetSongId !== currentSongId)) {
    return [{ type: "goto", songId: targetSongId || currentSongId, positionMs: command.progressMs, autoplay: command.playStatus === "PLAY" }];
  }
  if (command.type === "SEEK") {
    const intents = [];
    if (command.playStatus === "PLAY" && !playing) intents.push({ type: "play" });
    intents.push({ type: "seek", positionMs: command.progressMs });
    return intents;
  }
  if (command.playStatus === "PLAY" && !playing) return [{ type: "play", positionMs: command.progressMs }];
  if (command.playStatus === "PAUSE" && playing) return [{ type: "pause", positionMs: command.progressMs }];
  if (command.progressMs && Math.abs((Number(local.positionMs) || 0) - command.progressMs) > 3000) {
    return [{ type: "seek", positionMs: command.progressMs }];
  }
  return [];
}
