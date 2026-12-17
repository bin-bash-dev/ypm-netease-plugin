import { createAuthService } from "./auth/service.js";
import { createCatalogService } from "./catalog/service.js";
import { createSessionStore } from "./host/session-store.js";
import { createLyricsService } from "./lyrics/service.js";
import { createClient } from "./net/client.js";
import { createPlaybackService } from "./playback/service.js";

export function createApp(runtime) {
  const session = createSessionStore(runtime.storage, { now: runtime.now, random: runtime.random });
  const client = createClient({
    fetchImpl: runtime.fetchImpl,
    crypto: runtime.crypto,
    now: runtime.now,
    random: runtime.random,
    timeoutSignal: runtime.timeoutSignal,
  });
  const auth = createAuthService({
    client,
    session,
    crypto: runtime.crypto,
    clock: { now: runtime.now },
    sleep: runtime.sleep,
    prompt: runtime.prompt,
  });
  const catalog = createCatalogService({ client, session, crypto: runtime.crypto });
  const playback = createPlaybackService({
    client,
    session,
    crypto: runtime.crypto,
    settings: { get: runtime.setting },
  });
  const lyrics = createLyricsService({ client, session, crypto: runtime.crypto });
  return {
    account: () => auth.account(),
    signIn: () => auth.signIn(),
    signOut: () => auth.signOut(),
    search: (params) => catalog.search(params),
    album: (params) => catalog.album(params),
    artist: (params) => catalog.artist(params),
    playlist: (params) => catalog.playlist(params),
    stream: (params) => playback.stream(params),
    lyrics: (params) => lyrics.lyrics(params),
  };
}
