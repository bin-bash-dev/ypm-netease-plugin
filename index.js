import { createApp } from "./src/app.js";
import { createHostRuntime } from "./src/host/runtime.js";

let app;

function currentApp() {
  if (!app) app = createApp(createHostRuntime(globalThis.host));
  return app;
}

export function account() {
  return currentApp().account();
}

export function signIn() {
  return currentApp().signIn();
}

export function signOut() {
  return currentApp().signOut();
}

export function search(params = {}) {
  return currentApp().search(params);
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

export function stream(params = {}) {
  return currentApp().stream(params);
}

export function lyrics(params = {}) {
  return currentApp().lyrics(params);
}
