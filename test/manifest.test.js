import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const root = new URL("../", import.meta.url);

test("production manifest keeps explicit network hosts and no process or IPC permissions", async () => {
  const manifest = JSON.parse(await readFile(new URL("plugin.json", root), "utf8"));
  assert.equal(manifest.id, "binbash.netease");
  assert.equal(manifest.minAppVersion, "3.1.1");
  assert.deepEqual(manifest.permissions.network, ["interfacepc.music.163.com", "music.163.com", "clientlog.music.163.com", "interface9.music.163.com"]);
  assert.equal("process" in manifest.permissions, false);
  assert.equal("ipc" in manifest.permissions, false);
  assert.equal("player" in manifest.permissions, false);
  const login = manifest.settings.find((item) => item.key === "loginMode");
  assert.deepEqual(login.options.map((item) => item.value), ["qr", "web"]);
  const quality = manifest.settings.find((item) => item.key === "quality");
  assert.equal(quality.options.length, 10);
});

test("the plugin entry exports every host operation assembled by the app", async () => {
  const entry = await import("../index.js");
  const expected = ["account", "signIn", "signOut", "profile", "search", "suggest", "hotSearches", "album", "artist", "playlist", "playlists", "liked", "isLiked", "like", "savedAlbums", "saveAlbum", "followArtist", "recent", "createPlaylist", "renamePlaylist", "deletePlaylist", "addToPlaylist", "removeFromPlaylist", "savePlaylist", "movePlaylistTrack", "home", "browse", "comments", "postComment", "likeComment", "stream", "lyrics", "nowPlaying", "scrobble", "played"];
  assert.deepEqual(Object.keys(entry).sort(), expected.sort());
});

test("all host UI languages have complete plugin metadata translations", async () => {
  const files = (await readdir(new URL("../locales", import.meta.url))).filter((name) => name.endsWith(".json")).sort();
  assert.deepEqual(files, ["de", "en", "es", "fr", "id", "it", "ja", "ko", "nl", "pl", "pt", "ru", "th", "tr", "vi", "zh-CN", "zh-TW"].map((lang) => `${lang}.json`).sort());
  const manifest = JSON.parse(await readFile(new URL("plugin.json", root), "utf8"));
  const expected = [manifest.name, manifest.description, ...manifest.settings.flatMap((item) => [item.label, item.help, ...item.options.map((option) => option.label)])];
  for (const file of files) {
    const map = JSON.parse(await readFile(new URL(`../locales/${file}`, import.meta.url), "utf8"));
    for (const key of expected) assert.equal(typeof map[key], "string", `${file}: ${key}`);
  }
});

test("public package metadata declares MIT and the canonical repository", async () => {
  const pkg = JSON.parse(await readFile(new URL("package.json", root), "utf8"));
  assert.equal(pkg.license, "MIT");
  assert.equal(pkg.repository.url, "https://github.com/bin-bash-dev/ypm-netease-plugin.git");
  assert.equal(pkg.engines.node, ">=22");
});
