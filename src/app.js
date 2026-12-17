import { createAuthService } from "./auth/service.js";
import { createCatalogService } from "./catalog/service.js";
import { createSessionStore } from "./host/session-store.js";
import { createLyricsService } from "./lyrics/service.js";
import { createClient } from "./net/client.js";
import { createPlaybackService } from "./playback/service.js";
import { createReportingService } from "./reporting/service.js";

export function createApp(runtime) {
  const session = createSessionStore(runtime.storage, { now: runtime.now, random: runtime.random });
  const client = createClient({
    fetchImpl: runtime.fetchImpl,
    crypto: runtime.crypto,
    now: runtime.now,
    random: runtime.random,
    timeoutSignal: runtime.timeoutSignal,
  });
  const settings = { get: runtime.setting };
  const auth = createAuthService({
    client,
    session,
    crypto: runtime.crypto,
    clock: { now: runtime.now },
    sleep: runtime.sleep,
    prompt: runtime.prompt,
    settings,
    webSignIn: runtime.webSignIn,
  });
  const catalog = createCatalogService({ client, session, crypto: runtime.crypto });
  const playback = createPlaybackService({ client, session, crypto: runtime.crypto, settings, now: runtime.now });
  const lyrics = createLyricsService({ client, session, crypto: runtime.crypto });
  const reporting = createReportingService({ client, session, crypto: runtime.crypto, now: runtime.now });
  return {
    account: () => auth.account(),
    signIn: () => auth.signIn(),
    signOut: () => auth.signOut(),
    profile: () => auth.profile(),
    search: (params) => catalog.search(params),
    suggest: (params) => catalog.suggest(params),
    hotSearches: () => catalog.hotSearches(),
    album: (params) => catalog.album(params),
    artist: (params) => catalog.artist(params),
    playlist: (params) => catalog.playlist(params),
    playlists: () => catalog.playlists(),
    liked: (params) => catalog.liked(params),
    isLiked: (params) => catalog.isLiked(params),
    like: (params) => catalog.like(params),
    savedAlbums: (params) => catalog.savedAlbums(params),
    saveAlbum: (params) => catalog.saveAlbum(params),
    followArtist: (params) => catalog.followArtist(params),
    recent: () => catalog.recent(),
    createPlaylist: (params) => catalog.createPlaylist(params),
    renamePlaylist: (params) => catalog.renamePlaylist(params),
    deletePlaylist: (params) => catalog.deletePlaylist(params),
    addToPlaylist: (params) => catalog.addToPlaylist(params),
    removeFromPlaylist: (params) => catalog.removeFromPlaylist(params),
    savePlaylist: (params) => catalog.savePlaylist(params),
    movePlaylistTrack: (params) => catalog.movePlaylistTrack(params),
    home: () => catalog.home(),
    browse: (params) => catalog.browse(params),
    comments: (params) => catalog.comments(params),
    postComment: (params) => catalog.postComment(params),
    likeComment: (params) => catalog.likeComment(params),
    stream: (params) => playback.stream(params),
    lyrics: (params) => lyrics.lyrics(params),
    nowPlaying: (params) => reporting.nowPlaying(params),
    scrobble: (params) => reporting.scrobble(params),
    played: (params) => reporting.played(params),
  };
}
