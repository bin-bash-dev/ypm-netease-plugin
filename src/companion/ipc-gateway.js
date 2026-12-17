import { COMPANION_PROTOCOL_VERSION, createCompanionBridge, encodeCompanionMessage } from "./protocol.js";

const CHANNEL = "ypm-netease-together";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function dispatchCompanionIntent(playerGateway, message) {
  if (!message || message.type !== "intent") return { status: "rejected", error: "invalid-intent" };
  const command = {
    commandId: `companion:${message.messageId}`,
    expectedRevision: message.revision,
    action: message.action,
  };
  if (message.action === "seek") command.positionMs = message.positionMs;
  if (message.action === "replaceQueue") command.trackKeys = message.trackIds;
  return playerGateway.applyCommand(command);
}

export function createIpcCompanionGateway({
  connect,
  onIntent = () => ({ status: "rejected", error: "read-only" }),
  onStatus = () => {},
  onResult = () => {},
  retryMs = 1000,
  reconnect = true,
  setTimeoutFn = setTimeout,
  clearTimeoutFn = clearTimeout,
} = {}) {
  let status = "disconnected";
  let connection = null;
  let stopped = true;
  let retryTimer = null;
  let buffer = "";
  let messageSequence = 0;
  const bridge = createCompanionBridge({ onIntent });

  function setStatus(next) {
    status = next;
    onStatus(next);
  }

  function scheduleRetry() {
    if (!reconnect || stopped || retryTimer !== null) return;
    retryTimer = setTimeoutFn(() => { retryTimer = null; void dial(); }, retryMs);
  }

  function closed() {
    if (connection) { try { connection.close(); } catch {} }
    connection = null;
    buffer = "";
    bridge.disconnect();
    setStatus("disconnected");
    scheduleRetry();
  }

  async function readLoop(active) {
    try {
      while (connection === active && !stopped) {
        const chunk = await active.read();
        if (chunk === null) break;
        buffer += typeof chunk === "string" ? chunk : decoder.decode(chunk);
        for (;;) {
          const newline = buffer.indexOf("\n");
          if (newline < 0) break;
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          if (!line) continue;
          const result = bridge.receive(line);
          onResult(result);
          if (!result.ok) {
            try {
              await active.write(encoder.encode(encodeCompanionMessage({ protocolVersion: COMPANION_PROTOCOL_VERSION, type: "error", messageId: `companion-${++messageSequence}`, revision: Math.max(0, bridge.revision), message: result.reason })));
            } catch {}
          }
        }
      }
    } catch {}
    if (connection === active) closed();
  }

  async function dial() {
    if (stopped) return false;
    setStatus("connecting");
    try {
      const next = await connect(CHANNEL);
      if (stopped) { next.close(); return false; }
      connection = next;
      buffer = "";
      bridge.connect();
      setStatus("connected");
      void readLoop(next);
      return true;
    } catch {
      setStatus("disconnected");
      scheduleRetry();
      return false;
    }
  }

  async function start() {
    if (!stopped) return status;
    stopped = false;
    return dial();
  }

  function stop() {
    stopped = true;
    if (retryTimer !== null) clearTimeoutFn(retryTimer);
    retryTimer = null;
    if (connection) { try { connection.close(); } catch {} }
    connection = null;
    bridge.disconnect();
    setStatus("disconnected");
  }

  async function publish(viewModel) {
    if (status !== "connected" || !connection) return false;
    const wire = bridge.publish(viewModel);
    if (!wire) return false;
    await connection.write(encoder.encode(wire));
    return true;
  }

  return { get status() { return status; }, get connected() { return status === "connected"; }, start, stop, publish };
}
