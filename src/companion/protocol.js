export const COMPANION_PROTOCOL_VERSION = 1;
export const COMPANION_MAX_BYTES = 16384;
const MESSAGE_TYPES = new Set(["hello", "view-model", "intent", "ack", "error"]);
const INTENTS = new Set(["play", "pause", "seek", "next", "previous", "replaceQueue"]);
const TOP_KEYS = new Set(["protocolVersion", "type", "messageId", "revision", "viewModel", "action", "positionMs", "trackIds", "ackFor", "message"]);

function byteLength(text) {
  return new TextEncoder().encode(text).length;
}

function invalid(message) {
  return Object.assign(new Error(message), { code: "protocol" });
}

function validateIntent(message) {
  if (!INTENTS.has(message.action)) throw invalid("unsupported companion intent");
  if (message.action === "seek") {
    if (!Number.isFinite(message.positionMs) || message.positionMs < 0) throw invalid("seek position must be non-negative");
  } else if (message.action === "replaceQueue") {
    if (!Array.isArray(message.trackIds) || !message.trackIds.length || message.trackIds.length > 1000) throw invalid("replaceQueue needs 1-1000 tracks");
    if (message.trackIds.some((id) => typeof id !== "string" || !/^\d+$/.test(id))) throw invalid("track ids must be numeric strings");
  }
}

export function encodeCompanionMessage(message) {
  const text = JSON.stringify(message);
  if (byteLength(text) > COMPANION_MAX_BYTES) throw invalid("companion message too large");
  return `${text}\n`;
}

export function decodeCompanionMessage(raw) {
  const text = typeof raw === "string" ? raw.trim() : new TextDecoder().decode(raw).trim();
  if (!text || byteLength(text) > COMPANION_MAX_BYTES) throw invalid("companion message size is invalid");
  let message;
  try { message = JSON.parse(text); } catch { throw invalid("companion message is not JSON"); }
  if (!message || typeof message !== "object" || Array.isArray(message)) throw invalid("companion message must be an object");
  if (Object.keys(message).some((key) => !TOP_KEYS.has(key))) throw invalid("unknown companion message field");
  if (message.protocolVersion !== COMPANION_PROTOCOL_VERSION) throw invalid("unsupported companion protocol version");
  if (!MESSAGE_TYPES.has(message.type)) throw invalid("unknown companion message type");
  if (typeof message.messageId !== "string" || !message.messageId || message.messageId.length > 80) throw invalid("messageId is required");
  if (!Number.isSafeInteger(message.revision) || message.revision < 0) throw invalid("revision must be a non-negative integer");
  if (message.type === "intent") validateIntent(message);
  if (message.type === "view-model" && (!message.viewModel || typeof message.viewModel !== "object" || Array.isArray(message.viewModel))) throw invalid("view-model payload is required");
  return message;
}

export function createCompanionBridge({ onIntent = () => ({ applied: false, reason: "read-only" }), send } = {}) {
  let connected = false;
  let revision = -1;
  let sequence = 0;
  const seen = new Set();
  const history = [];
  function markSeen(id) {
    if (seen.has(id)) return false;
    seen.add(id);
    history.push(id);
    if (history.length > 256) seen.delete(history.shift());
    return true;
  }
  return {
    get connected() { return connected; },
    get revision() { return revision; },
    connect() { connected = true; revision = -1; seen.clear(); history.length = 0; },
    disconnect() { connected = false; revision = -1; },
    publish(viewModel) {
      if (!connected) return null;
      const message = { protocolVersion: COMPANION_PROTOCOL_VERSION, type: "view-model", messageId: `vm-${++sequence}`, revision: Math.max(0, Number(viewModel.revision) || 0), viewModel };
      const wire = encodeCompanionMessage(message);
      revision = message.revision;
      if (typeof send === "function") send(wire);
      return wire;
    },
    receive(raw) {
      if (!connected) return { ok: false, reason: "disconnected" };
      let message;
      try { message = decodeCompanionMessage(raw); } catch (error) { return { ok: false, reason: "invalid", error: error.message }; }
      if (!markSeen(message.messageId)) return { ok: false, reason: "duplicate" };
      if (message.type === "intent") {
        if (message.revision !== revision) return { ok: false, reason: "stale" };
        if (message.action === "replaceQueue" && !message.trackIds) return { ok: false, reason: "invalid" };
        return { ok: true, result: onIntent(message) };
      }
      if (message.type === "hello") return { ok: true, result: { protocolVersion: COMPANION_PROTOCOL_VERSION } };
      return { ok: true, result: null };
    },
  };
}
