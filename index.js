import { createApp } from "./src/app.js";
import { createHostRuntime } from "./src/host/runtime.js";

let app;

function currentApp() {
  if (!app) app = createApp(createHostRuntime(globalThis.host));
  return app;
}

export function account(params = {}) {
  return currentApp().account(params);
}

export function signIn(params = {}) {
  return currentApp().signIn(params);
}

export function signOut(params = {}) {
  return currentApp().signOut(params);
}

export function profile(params = {}) {
  return currentApp().profile(params);
}

export function search(params = {}) {
  return currentApp().search(params);
}

export function suggest(params = {}) {
  return currentApp().suggest(params);
}

export function hotSearches(params = {}) {
  return currentApp().hotSearches(params);
}

export function album(params = {}) {
  return currentApp().album(params);
}

export function artist(params = {}) {
  return currentApp().artist(params);
}

export function playlist(params = {}) {
  return currentApp().playlist(params);
}

export function playlists(params = {}) {
  return currentApp().playlists(params);
}

export function liked(params = {}) {
  return currentApp().liked(params);
}

export function isLiked(params = {}) {
  return currentApp().isLiked(params);
}

export function like(params = {}) {
  return currentApp().like(params);
}

export function savedAlbums(params = {}) {
  return currentApp().savedAlbums(params);
}

export function saveAlbum(params = {}) {
  return currentApp().saveAlbum(params);
}

export function followArtist(params = {}) {
  return currentApp().followArtist(params);
}

export function recent(params = {}) {
  return currentApp().recent(params);
}

export function createPlaylist(params = {}) {
  return currentApp().createPlaylist(params);
}

export function renamePlaylist(params = {}) {
  return currentApp().renamePlaylist(params);
}

export function deletePlaylist(params = {}) {
  return currentApp().deletePlaylist(params);
}

export function addToPlaylist(params = {}) {
  return currentApp().addToPlaylist(params);
}

export function removeFromPlaylist(params = {}) {
  return currentApp().removeFromPlaylist(params);
}

export function savePlaylist(params = {}) {
  return currentApp().savePlaylist(params);
}

export function movePlaylistTrack(params = {}) {
  return currentApp().movePlaylistTrack(params);
}

export function home(params = {}) {
  return currentApp().home(params);
}

export function browse(params = {}) {
  return currentApp().browse(params);
}

export function comments(params = {}) {
  return currentApp().comments(params);
}

export function postComment(params = {}) {
  return currentApp().postComment(params);
}

export function likeComment(params = {}) {
  return currentApp().likeComment(params);
}

export function stream(params = {}) {
  return currentApp().stream(params);
}

export function lyrics(params = {}) {
  return currentApp().lyrics(params);
}

export function nowPlaying(params = {}) {
  return currentApp().nowPlaying(params);
}

export function scrobble(params = {}) {
  return currentApp().scrobble(params);
}

export function played(params = {}) {
  return currentApp().played(params);
}
