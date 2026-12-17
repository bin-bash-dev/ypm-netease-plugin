import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import path from "node:path";
import os from "node:os";
import { once } from "node:events";
import { createIpcCompanionGateway, dispatchCompanionIntent } from "../src/companion/ipc-gateway.js";
import { encodeCompanionMessage, decodeCompanionMessage } from "../src/companion/protocol.js";
import { createCompanionServer } from "../companion-ui/server.mjs";

class FakeConnection {
  constructor() { this.queue = []; this.waiters = []; this.writes = []; this.closed = false; }
  push(text) { const chunk = new TextEncoder().encode(text); if (this.waiters.length) this.waiters.shift()(chunk); else this.queue.push(chunk); }
  async read() { if (this.queue.length) return this.queue.shift(); if (this.closed) return null; return new Promise((resolve) => this.waiters.push(resolve)); }
  async write(bytes) { this.writes.push(new TextDecoder().decode(bytes)); }
  close() { this.closed = true; while (this.waiters.length) this.waiters.shift()(null); }
}

const tick = () => new Promise((resolve) => setImmediate(resolve));
const vm = { revision: 1, phase: "joined", roomId: "900", members: [], allowedIntents: [], controlEnabled: false };

test("IPC gateway connects, publishes ViewModel, validates intent replay, and reconnects", async () => {
  const connections = []; let attempts = 0; let retry = null; const intents = [];
  const gateway = createIpcCompanionGateway({
    connect: async () => { attempts += 1; if (attempts === 1) throw new Error("no server yet"); const c = new FakeConnection(); connections.push(c); return c; },
    onIntent: (message) => { intents.push(message); return { status: "applied" }; },
    retryMs: 5,
    setTimeoutFn: (fn) => { retry = fn; return 1; },
    clearTimeoutFn: () => {},
  });
  assert.equal(await gateway.start(), false);
  assert.equal(gateway.status, "disconnected");
  assert.ok(retry); retry(); await tick(); await tick();
  assert.equal(gateway.status, "connected");
  assert.equal(attempts, 2);
  assert.equal(await gateway.publish(vm), true);
  const first = connections[0];
  const published = decodeCompanionMessage(first.writes.at(-1));
  assert.equal(published.type, "view-model"); assert.equal(published.revision, 1);
  const intentWire = encodeCompanionMessage({ protocolVersion: 1, type: "intent", messageId: "i-1", revision: 1, action: "pause" });
  first.push(intentWire); await tick(); await tick();
  assert.equal(intents.length, 1); assert.equal(intents[0].action, "pause");
  first.push(intentWire); await tick(); await tick();
  assert.equal(intents.length, 1);
  first.close(); await tick(); await tick();
  assert.equal(gateway.status, "disconnected");
  assert.ok(retry); retry(); await tick(); await tick();
  assert.equal(gateway.status, "connected"); assert.equal(attempts, 3);
  gateway.stop(); assert.equal(gateway.status, "disconnected");
});

test("companion intents map to explicit authorized player commands", async () => {
  const received = [];
  const playerGateway = { async applyCommand(command) { received.push(command); return { status: "applied", revision: command.expectedRevision + 1 }; } };
  const result = await dispatchCompanionIntent(playerGateway, { type: "intent", messageId: "m1", revision: 4, action: "seek", positionMs: 500 });
  assert.equal(result.status, "applied");
  assert.deepEqual(received[0], { commandId: "companion:m1", expectedRevision: 4, action: "seek", positionMs: 500 });
  await dispatchCompanionIntent(playerGateway, { type: "intent", messageId: "m2", revision: 4, action: "replaceQueue", trackIds: ["1", "2"] });
  assert.deepEqual(received[1].trackKeys, ["1", "2"]);
  assert.deepEqual(dispatchCompanionIntent(playerGateway, { type: "view-model" }), { status: "rejected", error: "invalid-intent" });
});

test("loopback companion server carries ViewModel to browser and whitelisted intent back to IPC", async () => {
  const endpoint = process.platform === "win32" ? `\\\\.\\pipe\\ypm-netease-together-test-${process.pid}-${Date.now()}` : path.join(os.tmpdir(), `ypm-netease-together-test-${process.pid}.sock`);
  const server = await createCompanionServer({ endpoint, token: "local-test-token" });
  let socket;
  const root = server.url.slice(0, server.url.indexOf("/?token="));
  const stateUrl = `${root}/api/state?token=local-test-token`;
  const intentUrl = `${root}/api/intent`;
  try {
    const page = await fetch(server.url); assert.equal(page.status, 200); assert.match(await page.text(), /一起听/);
    assert.equal((await fetch(`${root}/api/state`)).status, 403);
    socket = net.connect(endpoint); await once(socket, "connect");
    const serverToClient = []; let buf = ""; socket.on("data", (chunk) => { buf += chunk.toString("utf8"); for (;;) { const n = buf.indexOf("\n"); if (n < 0) break; serverToClient.push(decodeCompanionMessage(buf.slice(0, n))); buf = buf.slice(n + 1); } });
    socket.write(encodeCompanionMessage({ protocolVersion: 1, type: "view-model", messageId: "vm-1", revision: 7, viewModel: { revision: 7, phase: "joined", roomId: "900", allowedIntents: ["pause"], controlEnabled: true, members: [] } }));
    for (let i = 0; i < 20; i++) { await tick(); const s = await (await fetch(stateUrl)).json(); if (s.revision === 7) break; }
    const state = await (await fetch(stateUrl)).json();
    assert.equal(state.connected, true); assert.equal(state.revision, 7); assert.equal(state.viewModel.controlEnabled, true);
    const post = (body, token = "local-test-token") => fetch(intentUrl, { method: "POST", headers: { "content-type": "application/json", "x-companion-token": token }, body: JSON.stringify(body) });
    assert.equal((await post({ action: "pause", revision: 7 }, "wrong")).status, 403);
    assert.equal((await post({ action: "pause", revision: 7 })).status, 202);
    await tick(); assert.equal(serverToClient[0].type, "intent"); assert.equal(serverToClient[0].action, "pause"); assert.equal(serverToClient[0].revision, 7);
    assert.equal((await post({ action: "exec", revision: 7 })).status, 400);
    assert.equal((await post({ action: "pause", revision: 6 })).status, 409);
    socket.end(); await new Promise((resolve) => setTimeout(resolve, 50)); await tick();
    const disconnected = await (await fetch(stateUrl)).json();
    assert.equal(disconnected.connected, false);
  } finally { if (socket) socket.destroy(); await server.close(); }
});
