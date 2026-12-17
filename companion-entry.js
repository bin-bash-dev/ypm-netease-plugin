import { createApp } from "./src/app.js";
import { createHostRuntime } from "./src/host/runtime.js";
import { createPlayerGateway } from "./src/host/player-gateway.js";
import { createIpcCompanionGateway, dispatchCompanionIntent } from "./src/companion/ipc-gateway.js";
import { createTogetherSession } from "./src/together/session.js";
import { toTogetherViewModel } from "./src/together/view-model.js";

export * from "./index.js";

let gateway;
let timer;
let lastKey = "";

function bootCompanion() {
  const hostApi = globalThis.host;
  if (!hostApi?.ipc?.connect) return;
  const runtime = createHostRuntime(hostApi);
  const app = createApp(runtime);
  const session = createTogetherSession({ userId: app.account()?.id ?? "", now: runtime.now });
  const playerGateway = createPlayerGateway({ hostPlayer: hostApi.player, capabilities: runtime.capabilities });
  function publish() {
    if (!gateway) return;
    const viewModel = toTogetherViewModel(session.snapshot(), runtime.capabilities);
    const key = JSON.stringify(viewModel);
    if (key === lastKey) return;
    lastKey = key;
    gateway.publish(viewModel).catch(() => {});
  }
  gateway = createIpcCompanionGateway({
    connect: (name) => hostApi.ipc.connect(name),
    onIntent: (message) => dispatchCompanionIntent(playerGateway, message),
    onStatus: () => { lastKey = ""; publish(); },
  });
  gateway.start().catch(() => {});
  timer = setInterval(publish, 2000);
}

setTimeout(bootCompanion, 0);

export function companionStop() {
  if (timer) clearInterval(timer);
  timer = null;
  gateway?.stop();
  gateway = undefined;
}
