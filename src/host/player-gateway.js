const ACTIONS = new Set(["play", "pause", "seek", "next", "previous", "replaceQueue"]);

function rejected(error) {
  return { status: "rejected", error };
}

export function createPlayerGateway({ hostPlayer, capabilities = {} } = {}) {
  const controlEnabled = capabilities.playerControl === true && typeof hostPlayer?.applyCommand === "function";

  async function readSnapshot() {
    if (typeof hostPlayer?.getSnapshot === "function") return hostPlayer.getSnapshot();
    if (typeof hostPlayer?.current === "function") {
      return { current: await hostPlayer.current(), queue: [], index: 0, repeat: "off", shuffle: false, revision: 0, readOnly: true };
    }
    return null;
  }

  async function applyCommand(command) {
    if (!controlEnabled) return rejected("player-control-unavailable");
    if (!command || typeof command !== "object" || Array.isArray(command)) return rejected("invalid-command");
    if (typeof command.commandId !== "string" || !command.commandId || command.commandId.length > 80) return rejected("invalid-command-id");
    if (!Number.isInteger(command.expectedRevision) || command.expectedRevision < 0) return rejected("invalid-revision");
    if (!ACTIONS.has(command.action)) return rejected("unsupported-action");
    if (command.action === "seek" && (!Number.isFinite(command.positionMs) || command.positionMs < 0)) return rejected("invalid-position");
    if (command.action === "replaceQueue") {
      if (!Array.isArray(command.trackKeys) || !command.trackKeys.length || command.trackKeys.length > 1000) return rejected("invalid-queue");
      if (command.trackKeys.some((key) => typeof key !== "string" || !key || key.length > 200)) return rejected("invalid-queue");
    }
    try {
      return await hostPlayer.applyCommand(command);
    } catch {
      return rejected("host-error");
    }
  }

  return { controlEnabled, readSnapshot, applyCommand };
}
