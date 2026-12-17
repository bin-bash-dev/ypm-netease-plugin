import { resourceId } from "../shared/ids.js";
import { mapLyrics } from "./mappers.js";

export function createLyricsService({ client, session, crypto }) {
  async function request(path, data = {}) {
    const epoch = session.generation;
    const { result, cookies } = await client.request(path, data, {
      cookies: session.cookies(),
      deviceId: session.ensureDeviceId(crypto),
    });
    session.applyIfCurrent(epoch, cookies);
    return result;
  }

  async function lyrics({ id } = {}) {
    const songId = resourceId(id, "歌曲");
    const payload = await request("/api/song/lyric/v1", {
      id: songId,
      cp: false,
      tv: 0,
      lv: 0,
      rv: 0,
      kv: 0,
      yv: 0,
      ytv: 0,
      yrv: 0,
    });
    return mapLyrics(payload);
  }

  return { lyrics };
}
