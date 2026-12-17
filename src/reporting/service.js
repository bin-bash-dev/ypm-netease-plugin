const CLIENT_LOG_ORIGIN = "https://clientlog.music.163.com";
const CLIENT_LOG_PATH = "/api/feedback/weblog";
const PLUGIN_ID = "binbash.netease";
const CLIENT_LOG_USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

function reportable(track) {
  const songId = String(track?.id ?? "");
  if (!/^\d+$/.test(songId)) return "";
  if (track.source && track.source !== PLUGIN_ID) return "";
  return songId;
}

export function createReportingService({ client, session, crypto, now = () => Date.now() }) {
  async function report(logs) {
    if (!Array.isArray(logs) || !logs.length || !session.hasSession()) return false;
    const epoch = session.generation;
    try {
      const { result, cookies } = await client.request(CLIENT_LOG_PATH, { logs: JSON.stringify(logs), e_r: false }, {
        origin: CLIENT_LOG_ORIGIN,
        userAgent: CLIENT_LOG_USER_AGENT,
        identity: {
          os: "osx",
          appver: "3.1.10.5100",
          versioncode: "140",
          osver: "15.5",
          mobilename: "",
          buildver: String(Math.floor(now() / 1000)),
          channel: "netease",
          resolution: "1920x1080",
        },
        cookies: session.cookies(),
        deviceId: session.ensureDeviceId(crypto),
      });
      session.applyIfCurrent(epoch, cookies);
      return Number(result.code ?? 200) === 200;
    } catch {
      return false;
    }
  }

  async function nowPlaying({ track } = {}) {
    const songId = reportable(track);
    if (!songId) return;
    await report([{ action: "startplay", json: { id: Number(songId), type: "song", mainsite: "1", mainsiteWeb: "1", content: "id=" } }]);
  }

  async function scrobble({ track, played } = {}) {
    const songId = reportable(track);
    if (!songId) return;
    const seconds = Math.max(1, Math.round((Number(played) || 0) / 1000));
    await report([{
      action: "play",
      json: { download: 0, end: "playend", id: Number(songId), sourceId: "", time: seconds, type: "song", wifi: 0, source: "list", mainsite: "1", mainsiteWeb: "1", content: "id=" },
    }]);
  }

  async function played({ id } = {}) {
    const songId = String(id ?? "");
    if (!/^\d+$/.test(songId)) return false;
    return report([{
      action: "play",
      json: { download: 0, end: "playend", id: Number(songId), sourceId: "", time: 1, type: "song", wifi: 0, source: "list", mainsite: "1", mainsiteWeb: "1", content: "id=" },
    }]);
  }

  return { nowPlaying, scrobble, played };
}
