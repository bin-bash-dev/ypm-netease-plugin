import { failed, pluginError, signInRequired } from "../shared/errors.js";
import { redactSecrets } from "../shared/redact.js";
import { cookieHeader, mergeCookies, responseCookies } from "../shared/cookies.js";
import { API_ORIGIN, buildEapiParams, eapiEndpoint } from "./signing.js";

const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36";
const PATH_PATTERN = /^\/api\/[A-Za-z0-9_/-]+$/;
const DEFAULT_IDENTITY = Object.freeze({
  os: "pc",
  appver: "3.1.11",
  versioncode: "140",
  osver: "Microsoft-Windows-10-Professional-build-19045-64bit",
  channel: "netease",
  resolution: "1920x1080",
});

function transportError(error) {
  const aborted = error?.name === "AbortError" || error?.name === "TimeoutError";
  return failed(aborted ? "网易云请求超时，请稍后重试" : "无法连接网易云音乐，请检查网络或稍后重试", {
    retryable: true,
    cause: error,
  });
}

function serverCodeError(code, message) {
  if ([301, 302, 401].includes(code)) return signInRequired("网易云登录已失效，请重新登录");
  if ([405, -462].includes(code)) {
    return failed("网易云要求安全验证，请先在官方客户端完成验证，再稍后重试");
  }
  const detail = redactSecrets(message || "请稍后重试");
  return failed(`网易云请求失败（${code}）：${detail}`, { retryable: code === 429 || code === -460 || code >= 500 });
}

export function createClient({ fetchImpl, crypto, now, random, timeoutSignal, timeoutMs = 20000 }) {
  if (typeof fetchImpl !== "function") throw new TypeError("fetch implementation is required");
  if (typeof timeoutSignal !== "function") throw new TypeError("timeout signal factory is required");

  async function request(path, data = {}, options = {}) {
    if (!PATH_PATTERN.test(path) || path.includes("..")) throw failed("无效的网易云接口路径");
    const cookies = { ...(options.cookies || {}) };
    const identity = { ...DEFAULT_IDENTITY, ...(options.identity || {}) };
    const header = {
      ...identity,
      deviceId: options.identity?.deviceId ?? String(options.deviceId || ""),
      __csrf: cookies.__csrf || "",
      requestId: `${now()}_${Math.floor(random() * 10000)}`,
      ...cookies,
    };
    const text = JSON.stringify({ ...data, header });
    const params = buildEapiParams(path, text, crypto);
    const body = new URLSearchParams({ params }).toString();
    let response;
    try {
      response = await fetchImpl(eapiEndpoint(path, options.origin ?? API_ORIGIN), {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Referer: "https://music.163.com/",
          "User-Agent": options.userAgent ?? USER_AGENT,
          Cookie: cookieHeader(header),
        },
        body,
        signal: options.signal ?? timeoutSignal(timeoutMs),
      });
    } catch (error) {
      throw transportError(error);
    }
    if (!response.ok) {
      if (response.status === 401) throw signInRequired("网易云登录已失效，请重新登录");
      throw failed(`网易云服务暂时不可用（HTTP ${response.status}），请稍后重试`, {
        retryable: response.status === 429 || response.status >= 500,
      });
    }
    let payload;
    try {
      payload = await response.json();
    } catch (error) {
      throw failed("网易云返回了无法识别的响应，请稍后重试", { retryable: true, cause: error });
    }
    if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
      throw failed("网易云返回了无法识别的响应，请稍后重试", { retryable: true });
    }
    const code = Number(payload.code ?? 200);
    if (!options.raw && code !== 200) {
      throw serverCodeError(code, payload.message ?? payload.msg ?? "");
    }
    return {
      result: payload,
      code,
      cookies: mergeCookies(cookies, responseCookies(response.headers)),
    };
  }

  return { request };
}

export { API_ORIGIN };
