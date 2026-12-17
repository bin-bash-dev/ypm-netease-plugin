const SESSION_KEY = "session.v1";
const DEVICE_KEY = "device.v1";
const COOKIE_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

function cleanCookies(value) {
  const out = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [name, raw] of Object.entries(value)) {
    if (!COOKIE_NAME.test(name) || raw === undefined || raw === null) continue;
    out[name] = String(raw);
  }
  return out;
}

function cleanAccount(value) {
  if (!value || typeof value !== "object") return null;
  const id = String(value.id ?? "");
  if (!/^\d+$/.test(id)) return null;
  return {
    id,
    name: String(value.name ?? ""),
    imageUrl: String(value.imageUrl ?? ""),
  };
}

export function createSessionStore(storage, { now = () => Date.now(), random = () => Math.random() } = {}) {
  let generation = 0;

  function read() {
    let raw;
    try {
      raw = storage.get(SESSION_KEY);
    } catch {
      return { cookies: {}, account: null };
    }
    if (!raw || typeof raw !== "object" || raw.version !== 1) {
      return { cookies: {}, account: null };
    }
    return { cookies: cleanCookies(raw.cookies), account: cleanAccount(raw.account) };
  }

  function write(state) {
    storage.set(SESSION_KEY, { version: 1, cookies: state.cookies, account: state.account });
  }

  function ensureDeviceId(crypto) {
    let id = storage.get(DEVICE_KEY);
    if (typeof id !== "string" || !id) {
      id = crypto.md5(`${now()}:${random()}`);
      storage.set(DEVICE_KEY, id);
    }
    return id;
  }

  return {
    get generation() {
      return generation;
    },
    read,
    cookies() {
      return { ...read().cookies };
    },
    account() {
      const state = read();
      return state.cookies.MUSIC_U ? state.account : null;
    },
    hasSession() {
      return Boolean(read().cookies.MUSIC_U);
    },
    ensureDeviceId,
    saveLogin(cookies, account) {
      const clean = cleanCookies(cookies);
      if (!clean.MUSIC_U) throw new Error("cannot save a session without MUSIC_U");
      generation += 1;
      write({ cookies: clean, account: cleanAccount(account) });
    },
    applyIfCurrent(epoch, cookies) {
      if (epoch !== generation) return false;
      const state = read();
      if (!state.cookies.MUSIC_U) return false;
      write({ cookies: { ...state.cookies, ...cleanCookies(cookies) }, account: state.account });
      return true;
    },
    clear() {
      generation += 1;
      storage.remove(SESSION_KEY);
    },
  };
}
