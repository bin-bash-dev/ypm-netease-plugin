const ICHAT_ORIGIN = "https://interface9.music.163.com";

export function createTogetherService({ client, session, crypto, now = () => Date.now() }) {
  async function request(path, data = {}, options = {}) {
    const epoch = session.generation;
    const { result, cookies } = await client.request(path, data, {
      cookies: session.cookies(),
      deviceId: session.ensureDeviceId(crypto),
      ...options,
    });
    session.applyIfCurrent(epoch, cookies);
    return result;
  }

  async function createRoom() {
    return request("/api/listen/together/room/create", { timestamp: now() });
  }

  async function checkRoom(roomId) {
    return request("/api/listen/together/room/check", { roomId: String(roomId), timestamp: now() });
  }

  async function acceptInvite(roomId, inviterId) {
    return request("/api/listen/together/play/invitation/accept", { roomId: String(roomId), inviterId: String(inviterId), timestamp: now() });
  }

  async function status() {
    return request("/api/listen/together/status/get", { timestamp: now() });
  }

  async function endRoom(roomId) {
    return request("/api/listen/together/end/v2", { roomId: String(roomId), timestamp: now() });
  }

  async function heartbeat(payload) {
    return request("/api/ichat/play/listen/together/heartbeat", { id: payload.roomId, heartbeatCommand: JSON.stringify(payload) }, { origin: ICHAT_ORIGIN });
  }

  async function reportPlay(command) {
    return request("/api/ichat/play/listen/together/play/command/report", { id: command.roomId, command: JSON.stringify(command) }, { origin: ICHAT_ORIGIN });
  }

  async function reportQueue(command) {
    return request("/api/ichat/play/listen/together/playlist/command/report", { id: command.roomId, command: JSON.stringify(command) }, { origin: ICHAT_ORIGIN });
  }

  async function fetchQueue(roomId, playlistParam) {
    return request("/api/ichat/play/listen/together/playlist/get", { id: String(roomId), ...(playlistParam ? { playlistParam } : {}) }, { origin: ICHAT_ORIGIN });
  }

  return { createRoom, checkRoom, acceptInvite, status, endRoom, heartbeat, reportPlay, reportQueue, fetchQueue };
}
