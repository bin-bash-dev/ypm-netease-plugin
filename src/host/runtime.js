export function createHostRuntime(host) {
  if (!host || !host.storage || !host.crypto || typeof host.setting !== "function") {
    throw new TypeError("YesPlayMusic host API is unavailable");
  }
  const fetchImpl = globalThis.fetch?.bind(globalThis);
  if (typeof fetchImpl !== "function") throw new TypeError("fetch is unavailable in this host");
  return {
    storage: {
      get: (key) => host.storage.get(key) ?? null,
      set: (key, value) => host.storage.set(key, value),
      remove: (key) => host.storage.remove(key),
    },
    setting: (key) => host.setting(key) ?? "",
    crypto: {
      md5: (text) => host.crypto.md5(text),
      aesEcbEncrypt: (key, text) => host.crypto.aesEcbEncrypt(key, text),
    },
    fetchImpl,
    now: () => Date.now(),
    random: () => Math.random(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    timeoutSignal: (ms) => AbortSignal.timeout(ms),
    prompt: (options) => host.signInPrompt(options ?? {}),
    webSignIn: (options) => host.webSignIn(options),
    openURL: (url) => host.openURL(String(url)),
    capabilities: {
      metadata: host.capabilities?.metadata === true,
      streamRenewal: host.capabilities?.streamRenewal === true,
      playerControl: host.capabilities?.playerControl === true,
      dynamicUI: host.capabilities?.dynamicUI === true,
    },
  };
}
