import test from "node:test";
import assert from "node:assert/strict";
import { commandToIntents, createCommandSequencer } from "../src/together/commands.js";
import { normalizeCommand, normalizeRoomInfo, normalizeStatus, parseInvite } from "../src/together/protocol.js";
import { createTogetherSession } from "../src/together/session.js";
import { createTogetherService } from "../src/together/service.js";
import { toTogetherViewModel } from "../src/together/view-model.js";

test("invite parsing accepts only NetEase listen-together URLs with numeric ids", () => {
  assert.deepEqual(parseInvite("https://st.music.163.com/listen-together/share/index.html?roomId=123&inviterId=456&songId=789"), { roomId: "123", inviterId: "456", songId: "789" });
  assert.deepEqual(parseInvite("roomId=123&inviterId=456"), { roomId: "123", inviterId: "456" });
  assert.equal(parseInvite("https://evil.example/listen-together?roomId=1&inviterId=2"), null);
  assert.equal(parseInvite("https://music.163.com/listen-together?roomId=1&inviterId=x"), null);
  assert.equal(parseInvite(""), null);
});

test("room, peer, and command normalization handle numeric legacy command types", () => {
  const room = normalizeRoomInfo({ roomInfo: { roomId: 900, creatorId: 7, effectiveDurationMs: 5000, roomUsers: [{ userId: 7, nickname: "Me", avatarUrl: "http://a" }] } });
  assert.equal(room.roomId, "900");
  assert.equal(room.members[0].name, "Me");
  assert.equal(normalizeStatus({ data: { inRoom: false } }).inRoom, false);
  const command = normalizeCommand({ commandType: 300, progress: 1200, userId: 8, serverSeq: 3 });
  assert.equal(command.type, "SEEK");
  assert.equal(command.progressMs, 1200);
  assert.equal(command.userId, "8");
});

test("command sequencer suppresses own echo, ignored users, duplicates, and stale sequence", () => {
  const sequencer = createCommandSequencer({ userId: "7" });
  assert.equal(sequencer.nextClientSeq(), 1);
  assert.equal(sequencer.nextClientSeq(), 2);
  assert.equal(sequencer.accept({ userId: "7", serverSeq: 1 }).reason, "own-echo");
  assert.equal(sequencer.accept({ userId: "8", ignoreUserId: [7], serverSeq: 1 }).reason, "ignored");
  assert.equal(sequencer.accept({ userId: "8", serverSeq: 1, commandId: "a" }).accepted, true);
  assert.equal(sequencer.accept({ userId: "8", serverSeq: 1, commandId: "a" }).reason, "duplicate");
  assert.equal(sequencer.accept({ userId: "8", serverSeq: 1, commandId: "b" }).reason, "stale");
  assert.equal(sequencer.accept({ userId: "8", serverSeq: 2, commandId: "c" }).accepted, true);
  assert.equal(sequencer.accept({ userId: "8", serverSeq: 1, commandId: "d" }).reason, "stale");
  sequencer.reset();
  assert.equal(sequencer.nextClientSeq(), 1);
  assert.equal(sequencer.lastServerSeq, 0);
});

test("remote commands become explicit player intents without auto-playing paused seeks", () => {
  assert.deepEqual(commandToIntents({ type: "REPLACE" }, {}), []);
  assert.deepEqual(commandToIntents({ type: "GOTO", targetSongId: "102", playStatus: "PLAY", progressMs: 1000 }, { currentSongId: "101", playing: false }), [{ type: "goto", songId: "102", positionMs: 1000, autoplay: true }]);
  assert.deepEqual(commandToIntents({ type: "SEEK", playStatus: "PAUSE", progressMs: 500 }, { playing: true }), [{ type: "seek", positionMs: 500 }]);
  assert.deepEqual(commandToIntents({ type: "SEEK", playStatus: "PLAY", progressMs: 500 }, { playing: false }), [{ type: "play" }, { type: "seek", positionMs: 500 }]);
  assert.deepEqual(commandToIntents({ type: "PLAY", playStatus: "PLAY", progressMs: 0 }, { playing: false }), [{ type: "play", positionMs: 0 }]);
  assert.deepEqual(commandToIntents({ type: "PAUSE", playStatus: "PAUSE", progressMs: 0 }, { playing: true }), [{ type: "pause", positionMs: 0 }]);
  assert.deepEqual(commandToIntents({ type: "PLAY", playStatus: "PLAY", progressMs: 9000 }, { playing: true, positionMs: 1000 }), [{ type: "seek", positionMs: 9000 }]);
  assert.deepEqual(commandToIntents({ type: "PLAY", playStatus: "PLAY", progressMs: 1500 }, { playing: true, positionMs: 1000 }), []);
});

test("room session handles heartbeat loss, reconnect, wake, status, and expiry", () => {
  const session = createTogetherSession({ userId: "7" });
  let state = session.enterRoom({ roomId: "900", creatorId: "7", isHost: true, members: [{ id: "7", name: "Me" }], effectiveDurationMs: 10000, at: 1000 });
  assert.equal(state.phase, "joined");
  assert.equal(state.expiresAt, 11000);
  session.heartbeat(false, 1001);
  session.heartbeat(false, 1002);
  state = session.heartbeat(false, 1003);
  assert.equal(state.phase, "reconnecting");
  assert.equal(state.reason, "heartbeat");
  assert.equal(state.heartbeatFailures, 3);
  state = session.heartbeat(true, 1004);
  assert.equal(state.phase, "joined");
  assert.equal(state.heartbeatFailures, 0);
  state = session.networkLost("offline");
  assert.equal(state.phase, "disconnected");
  assert.equal(state.reason, "offline");
  state = session.wake(2000);
  assert.equal(state.phase, "reconnecting");
  assert.equal(state.reason, "wake");
  state = session.applyStatus({ data: { inRoom: true, masterInfo: { songId: 101, playStatus: "PLAY", progress: 5000 }, roomInfo: { creatorId: 7, roomUsers: [{ userId: 7, nickname: "Me" }, { userId: 8, nickname: "Peer" }] } } }, 2001);
  assert.equal(state.phase, "joined");
  assert.equal(state.members.length, 2);
  assert.equal(state.peer.songId, "101");
  assert.equal(session.heartbeatPayload({ songId: "101", playing: true, positionMs: 500.8 }).progress, 500);
  state = session.expire(11000);
  assert.equal(state.phase, "ended");
  assert.equal(state.reason, "expired");
});

test("room session applies ordered remote commands and builds authorized local commands", () => {
  const session = createTogetherSession({ userId: "7" });
  session.enterRoom({ roomId: "900", creatorId: "7", isHost: true, members: [{ id: "7", name: "Me" }], at: 1000 });
  const first = session.applyRemoteCommand({ serverSeq: 5, userId: 8, commandType: 4, playStatus: "PLAY", progress: 2000, targetSongId: 102 }, { currentSongId: "101", playing: false });
  assert.equal(first.applied, true);
  assert.equal(first.intents[0].type, "goto");
  assert.equal(session.state.lastServerSeq, 5);
  assert.equal(session.applyRemoteCommand({ serverSeq: 5, userId: 8, commandType: "PLAY" }, {}).reason, "stale");
  assert.equal(session.applyRemoteCommand({ serverSeq: 6, userId: 7, commandType: "PLAY" }, {}).reason, "own-echo");
  const seek = session.buildLocalCommand("SEEK", { progressMs: 1234, playStatus: "PAUSE", currentSongId: "102" });
  assert.equal(seek.commandType, "PROGRESS");
  assert.equal(seek.clientSeq, 1);
  const play = session.buildLocalCommand("PLAY", { playStatus: "PLAY", currentSongId: "102" });
  assert.equal(play.clientSeq, 2);
  const queue = session.buildQueueCommand(["101", "102"], { randomIds: ["102", "101"] });
  assert.equal(queue.version, 3);
  assert.equal(queue.displayList, "101,102");
  assert.equal(queue.randomList, "102,101");
  const guest = createTogetherSession({ userId: "8" });
  guest.enterRoom({ roomId: "900", creatorId: "7", isHost: false, at: 1000 });
  assert.equal(guest.buildQueueCommand(["101"]), null);
  assert.equal(guest.leave().phase, "ended");
  assert.equal(guest.applyStatus({ data: { inRoom: false } }).reason, "left");
});

test("ViewModel removes credentials and account ids and gates control intents", () => {
  const snapshot = {
    selfId: "42", revision: 9, phase: "joined", roomId: "900", isHost: true, expiresAt: 2000,
    cookies: { MUSIC_U: "secret" }, password: "never", token: "hidden",
    members: [{ id: "42", name: "Me", avatarUrl: "javascript:alert(1)" }, { id: "8", name: "Peer", avatarUrl: "http://img/p.jpg" }],
    peer: { songId: "101", playStatus: "PLAY", progressMs: 500 },
  };
  const readOnly = toTogetherViewModel(snapshot, {});
  assert.equal(readOnly.controlEnabled, false);
  assert.deepEqual(readOnly.allowedIntents, []);
  assert.deepEqual(readOnly.members.map((member) => member.memberId), ["member-1", "member-2"]);
  assert.equal(readOnly.selfMemberId, "member-1");
  assert.equal(readOnly.members[0].avatarUrl, "");
  assert.equal(readOnly.members[1].avatarUrl, "http://img/p.jpg");
  const wire = JSON.stringify(readOnly);
  for (const secret of ["MUSIC_U", "secret", "never", "hidden", "42", "password", "token", "cookies"]) assert.equal(wire.includes(secret), false, secret);
  const controlled = toTogetherViewModel(snapshot, { playerControl: true });
  assert.equal(controlled.controlEnabled, true);
  assert.deepEqual(controlled.allowedIntents, ["play", "pause", "seek", "next", "previous", "replaceQueue"]);
});

test("together transport routes legacy rooms and ichat commands to their own origins", async () => {
  const calls = [];
  const session = { generation: 1, cookies: () => ({ MUSIC_U: "s" }), ensureDeviceId: () => "dev", applyIfCurrent: () => true };
  const client = { request: async (path, data, options) => { calls.push({ path, data, options }); return { result: { code: 200 }, cookies: {} }; } };
  const service = createTogetherService({ client, session, crypto: { md5: () => "unused" }, now: () => 123 });
  await service.createRoom();
  await service.acceptInvite("900", "8");
  await service.heartbeat({ roomId: "900", songId: "101", playStatus: "PLAY", progress: 5 });
  await service.reportPlay({ roomId: "900", commandType: "PLAY" });
  await service.reportQueue({ roomId: "900", commandType: "REPLACE" });
  await service.fetchQueue("900", "{}");
  assert.equal(calls[0].path, "/api/listen/together/room/create");
  assert.deepEqual(calls[1].data, { roomId: "900", inviterId: "8", timestamp: 123 });
  for (const call of calls.slice(2)) assert.equal(call.options.origin, "https://interface9.music.163.com");
  assert.equal(calls[2].path, "/api/ichat/play/listen/together/heartbeat");
  assert.deepEqual(JSON.parse(calls[2].data.heartbeatCommand), { roomId: "900", songId: "101", playStatus: "PLAY", progress: 5 });
  assert.equal(JSON.parse(calls[3].data.command).commandType, "PLAY");
});
