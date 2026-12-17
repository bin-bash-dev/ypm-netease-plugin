import { nodeCrypto } from "./node-crypto.js";

function clone(value) {
  return value === undefined || value === null ? null : JSON.parse(JSON.stringify(value));
}

export function createMockHost({ settings = {}, fetchImpl, start = 1700000000000, random = () => 0.25 } = {}) {
  const data = new Map();
  const prompts = [];
  const clock = { now: start };
  const storage = {
    get(key) {
      return clone(data.get(key));
    },
    set(key, value) {
      data.set(key, clone(value));
    },
    remove(key) {
      data.delete(key);
    },
  };
  const host = {
    storage,
    setting: (key) => settings[key] ?? "",
    crypto: nodeCrypto,
    signInPrompt: (options) => prompts.push(clone(options) ?? {}),
  };
  const runtime = {
    storage,
    setting: (key) => host.setting(key),
    crypto: nodeCrypto,
    fetchImpl,
    now: () => clock.now,
    random,
    sleep: async (ms) => {
      clock.now += ms;
    },
    timeoutSignal: () => new AbortController().signal,
    prompt: (options) => host.signInPrompt(options),
  };
  return { runtime, data, prompts, clock, host, storage };
}

export function jsonResponse(payload, { status = 200, headers = [] } = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: [ ["content-type", "application/json"], ...headers ],
  });
}
