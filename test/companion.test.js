import test from "node:test";
import assert from "node:assert/strict";
import { COMPANION_MAX_BYTES, COMPANION_PROTOCOL_VERSION, createCompanionBridge, decodeCompanionMessage, encodeCompanionMessage } from "../src/companion/protocol.js";
import { toTogetherViewModel } from "../src/together/view-model.js";

const viewModel = toTogetherViewModel({ revision: 1, phase: "joined", roomId: "900", selfId: "7", members: [{ id: "7", name: "Me" }] }, {});
const viewMessage = { protocolVersion: 1, type: "view-model", messageId: "vm-1", revision: 1, viewModel };

test("companion messages round-trip with a version, id, revision, and size bound", () => {
  const wire = encodeCompanionMessage(viewMessage);
  assert.ok(wire.endsWith("\n"));
  assert.deepEqual(decodeCompanionMessage(wire), viewMessage);
  assert.throws(() => encodeCompanionMessage({ ...viewMessage, viewModel: { pad: "x".repeat(COMPANION_MAX_BYTES) } }), (error) => error.code === "protocol");
  assert.throws(() => decodeCompanionMessage(JSON.stringify({ ...viewMessage, protocolVersion: 2 })), /protocol version/);
  assert.throws(() => decodeCompanionMessage(JSON.stringify({ ...viewMessage, unexpected: true })), /unknown companion/);
  assert.throws(() => decodeCompanionMessage("not json"), /not JSON/);
});

test("companion intent validation whitelists actions and payloads", () => {
  const base = { protocolVersion: COMPANION_PROTOCOL_VERSION, type: "intent", messageId: "i-1", revision: 1 };
  assert.equal(decodeCompanionMessage(JSON.stringify({ ...base, action: "pause" })).action, "pause");
  assert.equal(decodeCompanionMessage(JSON.stringify({ ...base, action: "seek", positionMs: 10 })).positionMs, 10);
  assert.deepEqual(decodeCompanionMessage(JSON.stringify({ ...base, action: "replaceQueue", trackIds: ["1", "2"] })).trackIds, ["1", "2"]);
  assert.throws(() => decodeCompanionMessage(JSON.stringify({ ...base, action: "exec" })), /unsupported/);
  assert.throws(() => decodeCompanionMessage(JSON.stringify({ ...base, action: "seek", positionMs: -1 })), /non-negative/);
  assert.throws(() => decodeCompanionMessage(JSON.stringify({ ...base, action: "replaceQueue", trackIds: [] })), /1-1000/);
  assert.throws(() => decodeCompanionMessage(JSON.stringify({ ...base, action: "replaceQueue", trackIds: ["../x"] })), /numeric strings/);
});

test("companion bridge rejects duplicates and stale revisions, and disconnects explicitly", () => {
  const sent = [];
  const intents = [];
  const bridge = createCompanionBridge({ send: (wire) => sent.push(wire), onIntent: (message) => { intents.push(message.action); return { applied: true }; } });
  assert.equal(bridge.publish(viewModel), null);
  bridge.connect();
  const wire = bridge.publish(viewModel);
  assert.equal(sent[0], wire);
  assert.equal(bridge.revision, 1);
  const hello = JSON.stringify({ protocolVersion: 1, type: "hello", messageId: "h-1", revision: 0 });
  assert.deepEqual(bridge.receive(hello).result, { protocolVersion: 1 });
  const pause = (id, revision) => JSON.stringify({ protocolVersion: 1, type: "intent", messageId: id, revision, action: "pause" });
  assert.deepEqual(bridge.receive(pause("i-1", 1)).result, { applied: true });
  assert.equal(bridge.receive(pause("i-1", 1)).reason, "duplicate");
  assert.equal(bridge.receive(pause("i-2", 0)).reason, "stale");
  bridge.publish({ ...viewModel, revision: 2 });
  assert.deepEqual(bridge.receive(pause("i-3", 2)).result, { applied: true });
  assert.deepEqual(intents, ["pause", "pause"]);
  bridge.disconnect();
  assert.equal(bridge.receive(pause("i-4", 2)).reason, "disconnected");
});
test("stock player gateway is read-only while an authorized extended gateway validates commands", async () => {
  const { createPlayerGateway } = await import("../src/host/player-gateway.js");
  const stock = createPlayerGateway({ hostPlayer: { current: async () => ({ playing: true, track: { id: "101" } }) }, capabilities: {} });
  assert.equal(stock.controlEnabled, false);
  assert.equal((await stock.readSnapshot()).readOnly, true);
  assert.deepEqual(await stock.applyCommand({ commandId: "c1", expectedRevision: 0, action: "pause" }), { status: "rejected", error: "player-control-unavailable" });
  const calls = [];
  const extended = createPlayerGateway({ hostPlayer: { applyCommand: async (command) => { calls.push(command); return { status: "applied", revision: command.expectedRevision + 1 }; } }, capabilities: { playerControl: true } });
  assert.equal(extended.controlEnabled, true);
  assert.equal((await extended.applyCommand({ commandId: "c1", expectedRevision: 3, action: "seek", positionMs: 500 })).status, "applied");
  assert.equal(calls.length, 1);
  assert.equal((await extended.applyCommand({ commandId: "c2", expectedRevision: 3, action: "exec" })).error, "unsupported-action");
  assert.equal((await extended.applyCommand({ commandId: "c3", expectedRevision: 3, action: "replaceQueue", trackKeys: [] })).error, "invalid-queue");
  assert.equal(calls.length, 1);
});
