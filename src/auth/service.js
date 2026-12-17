import { failed, pluginError, signInRequired } from "../shared/errors.js";
import { parseCookieHeader } from "../shared/cookies.js";
import { redactSecrets } from "../shared/redact.js";

const QR_KEY_PATH = "/api/login/qrcode/unikey";
const QR_CHECK_PATH = "/api/login/qrcode/client/login";
const ACCOUNT_PATH = "/api/w/nuser/account/get";
const QR_POLL_LIMIT = 60;

function accountFromProfile(profile) {
  if (!profile || !profile.userId) return null;
  const avatar = String(profile.avatarUrl ?? "");
  return {
    id: String(profile.userId),
    name: String(profile.nickname ?? "网易云用户"),
    imageUrl: /^http:\/\//i.test(avatar) ? `https://${avatar.slice(7)}` : avatar,
  };
}

export function profileFromResponse(payload) {
  const profile = payload?.profile;
  const account = accountFromProfile(profile);
  if (!account) return null;
  const facts = [];
  if (profile.followed != null) facts.push({ label: "关注", value: String(profile.followed) });
  if (profile.followeds != null) facts.push({ label: "粉丝", value: String(profile.followeds) });
  if (profile.listenSongs != null) facts.push({ label: "听歌", value: String(profile.listenSongs) });
  const badges = [];
  if (profile.level) badges.push(`Lv.${profile.level}`);
  if (Number(profile.vipType) > 0) badges.push("VIP");
  const stats = [];
  if (profile.playlistCount != null && Number.isFinite(Number(profile.playlistCount))) {
    stats.push({ label: "歌单", value: Number(profile.playlistCount), unit: "个", link: "playlists" });
  }
  if (profile.listenSongs != null && Number.isFinite(Number(profile.listenSongs))) {
    stats.push({ label: "累计听歌", value: Number(profile.listenSongs), unit: "首" });
  }
  return {
    name: account.name,
    imageUrl: account.imageUrl,
    signature: String(profile.signature ?? ""),
    ...(badges.length ? { badges } : {}),
    ...(facts.length ? { facts } : {}),
    ...(stats.length ? { stats: stats.slice(0, 3) } : {}),
  };
}

export function createAuthService({
  client,
  session,
  crypto,
  clock = { now: () => Date.now() },
  sleep,
  prompt = () => {},
  pollIntervalMs = 1800,
  refreshAfterMs = 120000,
  totalMs = 480000,
  retryDelayMs = 1500,
  maxNetworkRetries = 2,
  settings = { get: () => "" },
  webSignIn,
}) {
  let loginSequence = 0;

  function account() {
    return session.account();
  }

  function signOut() {
    loginSequence += 1;
    session.clear();
    prompt({});
    return null;
  }

  async function profile() {
    const current = session.account();
    if (!current || !session.hasSession()) throw signInRequired();
    const epoch = session.generation;
    const response = await client.request(ACCOUNT_PATH, {}, {
      cookies: session.cookies(),
      deviceId: session.ensureDeviceId(crypto),
    });
    session.applyIfCurrent(epoch, response.cookies);
    const mapped = profileFromResponse(response.result);
    if (!mapped) throw signInRequired("无法读取网易云个人主页，请重新登录");
    return mapped;
  }

  async function signIn() {
    const ticket = ++loginSequence;
    const epoch = session.generation;
    const assertActive = () => {
      if (ticket !== loginSequence || session.generation !== epoch) {
        throw pluginError("signIn", "扫码登录已取消，请重新点击登录");
      }
    };
    const requestOptions = () => ({
      cookies: {},
      deviceId: session.ensureDeviceId(crypto),
    });

    async function withRetry(task, qr) {
      for (let attempt = 0; ; attempt += 1) {
        assertActive();
        try {
          const value = await task();
          assertActive();
          return value;
        } catch (error) {
          assertActive();
          if (!error?.retryable || attempt >= maxNetworkRetries) throw error;
          prompt({ qr: qr || "", text: "网络暂时不稳定，正在重试…" });
          await sleep(retryDelayMs * (attempt + 1));
          assertActive();
        }
      }
    }

    async function confirm(cookies) {
      const response = await client.request(ACCOUNT_PATH, {}, {
        ...requestOptions(),
        cookies,
      });
      assertActive();
      const confirmed = accountFromProfile(response.result.profile);
      if (!confirmed || !response.cookies.MUSIC_U) {
        throw pluginError("signIn", "无法确认网易云账号，请重新登录");
      }
      session.saveLogin(response.cookies, confirmed);
      return confirmed;
    }

    async function webLogin() {
      if (typeof webSignIn !== "function") throw pluginError("unsupported", "当前宿主不支持官方网页登录");
      let result;
      try {
        result = await webSignIn({
          url: "https://music.163.com/#/login",
          cookiesOf: "https://music.163.com",
          until: ["MUSIC_U"],
          userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
        });
      } catch (error) {
        assertActive();
        throw pluginError("signIn", `官方网页登录未完成：${redactSecrets(error?.message ?? "已取消")}`);
      }
      assertActive();
      const raw = result?.cookie;
      const cookies = typeof raw === "string" ? parseCookieHeader(raw) : raw && typeof raw === "object" ? raw : result?.cookies ?? {};
      if (!cookies.MUSIC_U) throw pluginError("signIn", "未取得网易云登录会话，请重新登录");
      return confirm(cookies);
    }

    try {
      if (String(settings.get?.("loginMode") ?? "qr") === "web") return await webLogin();
      const deadline = clock.now() + totalMs;
      while (clock.now() < deadline) {
        assertActive();
        prompt({ text: "正在获取新的登录二维码…" });
        const keyResponse = await withRetry(
          () => client.request(QR_KEY_PATH, { type: 3 }, requestOptions()),
          "",
        );
        const key = String(keyResponse.result.unikey ?? "");
        if (!key) throw failed("网易云未返回登录二维码，请稍后重试");
        const qr = `https://music.163.com/login?codekey=${encodeURIComponent(key)}`;
        prompt({ qr, text: "请用网易云音乐 App 扫码，并在手机上确认登录" });
        const createdAt = clock.now();
        for (let polls = 0; polls < QR_POLL_LIMIT; polls += 1) {
          if (clock.now() - createdAt >= refreshAfterMs || clock.now() >= deadline) break;
          await sleep(pollIntervalMs);
          assertActive();
          if (clock.now() - createdAt >= refreshAfterMs || clock.now() >= deadline) break;
          const response = await withRetry(
            () => client.request(QR_CHECK_PATH, { key, type: 3 }, { ...requestOptions(), raw: true }),
            qr,
          );
          const code = Number(response.result.code);
          if (code === 800) {
            prompt({ text: "二维码已过期，正在刷新…" });
            break;
          }
          if (code === 801) {
            prompt({ qr, text: "请用网易云音乐 App 扫码，并在手机上确认登录" });
            continue;
          }
          if (code === 802) {
            prompt({ qr, text: "已扫码，请在手机上确认登录" });
            continue;
          }
          if (code === 803) {
            const confirmed = await confirm(response.cookies);
            return confirmed;
          }
          throw failed("网易云暂时无法完成扫码登录，请先在官方客户端完成安全验证后重试");
        }
      }
      throw pluginError("signIn", "扫码登录超时，请重新点击登录");
    } finally {
      if (ticket === loginSequence) prompt({});
    }
  }

  return { account, signIn, signOut, profile };
}

export { accountFromProfile };
