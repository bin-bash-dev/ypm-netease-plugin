import { commandToIntents, createCommandSequencer } from "./commands.js";
import { normalizeStatus } from "./protocol.js";

const ACTIVE_PHASES = new Set(["joined", "reconnecting", "disconnected"]);

function initialState(userId) {
  return {
    protocolVersion: 1,
    phase: "idle",
    reason: "",
    roomId: "",
    creatorId: "",
    isHost: false,
    selfId: String(userId ?? ""),
    members: [],
    peer: null,
    revision: 0,
    heartbeatFailures: 0,
    expiresAt: 0,
    lastServerSeq: 0,
    queue: [],
  };
}

export function createTogetherSession({ userId = "", now = () => Date.now() } = {}) {
  const selfId = String(userId ?? "");
  let state = initialState(selfId);
  const sequencer = createCommandSequencer({ userId: selfId });

  function commit(patch, bump = true) {
    state = { ...state, ...patch, ...(bump ? { revision: state.revision + 1 } : {}) };
    return snapshot();
  }

  function snapshot() {
    return {
      ...state,
      members: state.members.map((member) => ({ ...member })),
      peer: state.peer ? { ...state.peer } : null,
      queue: [...state.queue],
    };
  }

  function enterRoom({ roomId, creatorId = "", isHost = false, members = [], effectiveDurationMs = 1800000, at = now() }) {
    sequencer.reset();
    return commit({
      phase: "joined",
      reason: "",
      roomId: String(roomId),
      creatorId: String(creatorId),
      isHost: Boolean(isHost),
      members: members.map((member) => ({ ...member })),
      peer: null,
      heartbeatFailures: 0,
      expiresAt: at + Math.max(1000, Number(effectiveDurationMs) || 1800000),
      lastServerSeq: 0,
      queue: [],
    });
  }

  function heartbeat(ok, at = now()) {
    if (!ACTIVE_PHASES.has(state.phase)) return snapshot();
    if (expire(at).phase === "ended") return snapshot();
    if (ok) {
      if (state.phase !== "joined" || state.heartbeatFailures) return commit({ phase: "joined", reason: "", heartbeatFailures: 0 });
      return snapshot();
    }
    const failures = state.heartbeatFailures + 1;
    if (failures >= 3) return commit({ phase: "reconnecting", reason: "heartbeat", heartbeatFailures: failures });
    return commit({ heartbeatFailures: failures }, false);
  }

  function networkLost(reason = "network") {
    if (!ACTIVE_PHASES.has(state.phase)) return snapshot();
    return commit({ phase: "disconnected", reason });
  }

  function wake(at = now()) {
    if (!ACTIVE_PHASES.has(state.phase)) return snapshot();
    if (expire(at).phase === "ended") return snapshot();
    return commit({ phase: "reconnecting", reason: "wake", heartbeatFailures: 0 });
  }

  function expire(at = now()) {
    if (!ACTIVE_PHASES.has(state.phase)) return snapshot();
    if (state.expiresAt > 0 && at >= state.expiresAt) return commit({ phase: "ended", reason: "expired" });
    return snapshot();
  }

  function applyStatus(raw, at = now()) {
    if (!ACTIVE_PHASES.has(state.phase)) return snapshot();
    if (expire(at).phase === "ended") return snapshot();
    const status = normalizeStatus(raw);
    if (!status.inRoom) return commit({ phase: "ended", reason: "room-ended", members: [], peer: null });
    const nextMembers = status.room.members.length ? status.room.members : state.members;
    const nextPeer = status.peer ?? state.peer;
    const changed = JSON.stringify(nextMembers) !== JSON.stringify(state.members) || JSON.stringify(nextPeer) !== JSON.stringify(state.peer) || (status.room.creatorId && status.room.creatorId !== state.creatorId);
    const reconnect = state.phase !== "joined";
    if (!changed && !reconnect) return snapshot();
    return commit({
      phase: "joined",
      reason: "",
      heartbeatFailures: 0,
      creatorId: status.room.creatorId || state.creatorId,
      members: nextMembers,
      peer: nextPeer,
    });
  }

  function applyRemoteCommand(raw, local = {}, at = now()) {
    if (state.phase !== "joined") return { applied: false, reason: "not-joined", intents: [] };
    const decision = sequencer.accept(raw);
    if (!decision.accepted) return { applied: false, reason: decision.reason, intents: [] };
    const command = decision.command;
    const intents = commandToIntents(command, local);
    const peer = {
      songId: command.targetSongId || String(local.currentSongId ?? ""),
      playStatus: command.playStatus || state.peer?.playStatus || "",
      progressMs: command.progressMs,
      updatedAt: at,
    };
    commit({ peer, lastServerSeq: sequencer.lastServerSeq });
    return { applied: true, command, intents };
  }

  function buildLocalCommand(type, options = {}) {
    if (state.phase !== "joined") return null;
    const commandType = String(type).toUpperCase() === "SEEK" ? "PROGRESS" : String(type).toUpperCase();
    return {
      roomId: state.roomId,
      commandType,
      progress: Math.max(0, Math.floor(Number(options.progressMs) || 0)),
      playStatus: options.playStatus,
      formerSongId: String(options.formerSongId ?? options.currentSongId ?? ""),
      targetSongId: String(options.targetSongId ?? options.currentSongId ?? ""),
      clientSeq: sequencer.nextClientSeq(),
      triggerType: options.triggerType ?? "MANUAL",
    };
  }

  function buildQueueCommand(trackIds = [], { playMode = "ORDER_LOOP", randomIds = trackIds } = {}) {
    if (state.phase !== "joined" || !state.isHost) return null;
    const displayList = trackIds.map(String).join(",");
    const randomList = randomIds.map(String).join(",");
    return { roomId: state.roomId, commandType: "REPLACE", userId: selfId, version: sequencer.nextClientSeq(), randomList, displayList, playMode };
  }

  function heartbeatPayload(local = {}) {
    if (!ACTIVE_PHASES.has(state.phase)) return null;
    return { roomId: state.roomId, songId: String(local.songId ?? ""), playStatus: local.playing ? "PLAY" : "PAUSE", progress: Math.max(0, Math.floor(Number(local.positionMs) || 0)) };
  }

  function leave(reason = "left") {
    if (!ACTIVE_PHASES.has(state.phase)) return snapshot();
    return commit({ phase: "ended", reason, members: [], peer: null });
  }

  return { get state() { return snapshot(); }, snapshot, enterRoom, heartbeat, networkLost, wake, expire, applyStatus, applyRemoteCommand, buildLocalCommand, buildQueueCommand, heartbeatPayload, leave };
}
