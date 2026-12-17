import { unavailable } from "../shared/errors.js";
import { resourceId } from "../shared/ids.js";
import { fallbackLevels, isCompleteOffer, resolveQuality, toAudioStream } from "./quality.js";

export function createPlaybackService({ client, session, crypto, settings, now = () => Date.now() }) {
  async function request(path, data = {}) {
    const epoch = session.generation;
    const { result, cookies } = await client.request(path, data, {
      cookies: session.cookies(),
      deviceId: session.ensureDeviceId(crypto),
    });
    session.applyIfCurrent(epoch, cookies);
    return result;
  }

  async function stream({ id, quality = "high" } = {}) {
    const songId = resourceId(id, "歌曲");
    const selected = resolveQuality(String(settings.get("quality") ?? ""), quality);
    for (const level of fallbackLevels(selected)) {
      const payload = await request("/api/song/enhance/player/url/v1", {
        ids: JSON.stringify([songId]),
        level,
        encodeType: "flac",
        ...(level === "sky" ? { immerseType: "c51" } : {}),
      });
      const offer = Array.isArray(payload.data) ? payload.data[0] : null;
      if (offer && String(offer.id ?? songId) === songId && isCompleteOffer(offer)) {
        return toAudioStream(offer, level, now());
      }
    }
    throw unavailable(session.hasSession()
      ? "此歌曲需要会员、单独购买，或当前地区无版权；不会以试听片段代替完整歌曲"
      : "此歌曲需要登录或相应会员权限，请先扫码登录网易云音乐");
  }

  return { stream };
}
