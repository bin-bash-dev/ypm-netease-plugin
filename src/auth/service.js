import { failed, pluginError } from "../shared/errors.js";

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

    try {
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

  return { account, signIn, signOut };
}

export { accountFromProfile };
