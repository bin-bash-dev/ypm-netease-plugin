export const API_ORIGIN = "https://interfacepc.music.163.com";
export const EAPI_KEY = "e82ckenh8dichen8";
export const EAPI_SEPARATOR = "-36cd479b6b5-";

export function buildEapiParams(path, text, crypto) {
  if (!/^\/api\/[A-Za-z0-9_/-]+$/.test(path) || path.includes("..")) {
    throw new TypeError(`invalid API path: ${path}`);
  }
  const digest = crypto.md5(`nobody${path}use${text}md5forencrypt`);
  return crypto.aesEcbEncrypt(EAPI_KEY, `${path}${EAPI_SEPARATOR}${text}${EAPI_SEPARATOR}${digest}`);
}

export function eapiEndpoint(path, origin = API_ORIGIN) {
  return `${origin}${path.replace(/^\/api\//, "/eapi/")}`;
}
