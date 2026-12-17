export function parseSetCookie(line) {
  const pair = String(line || "").split(";", 1)[0];
  const at = pair.indexOf("=");
  if (at <= 0) return null;
  const name = pair.slice(0, at).trim();
  const value = pair.slice(at + 1).trim();
  if (!name) return null;
  return [name, value];
}

export function responseCookies(headers) {
  const lines = typeof headers?.getSetCookie === "function" ? headers.getSetCookie() : [];
  const out = {};
  for (const line of lines) {
    const parsed = parseSetCookie(line);
    if (parsed) out[parsed[0]] = parsed[1];
  }
  return out;
}

export function mergeCookies(base = {}, update = {}) {
  return { ...base, ...update };
}

export function parseCookieHeader(header) {
  const out = {};
  for (const part of String(header || "").split(";")) {
    const at = part.indexOf("=");
    if (at <= 0) continue;
    out[part.slice(0, at).trim()] = part.slice(at + 1).trim();
  }
  return out;
}

export function cookieHeader(cookies = {}) {
  return Object.entries(cookies)
    .filter(([name, value]) => name && value !== undefined && value !== null)
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
}
