import { Common, Renderer } from "@freelensapp/extensions";
import { createClusterSession } from "./cluster-session";
import { invoke } from "./ipc";

// Both renderer surfaces use this session. The host resolves sendCommand once
// the boot command is delivered or queued for that tab's shell to become ready.
export const clusterSession = createClusterSession({
  invoke,
  shell: Common.App.isWindows ? "windows" : "posix",
  getActiveClusterId: () => Renderer.Catalog.getActiveCluster()?.id,
  terminal: {
    createTerminalTab: (options) => Renderer.Component.createTerminalTab(options),
    sendCommand: (command, options) => Renderer.Component.terminalStore.sendCommand(command, options),
  },
});
