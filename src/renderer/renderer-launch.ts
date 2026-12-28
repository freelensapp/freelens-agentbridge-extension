import { Renderer } from "@freelensapp/extensions";

import type { LaunchSessionDeps } from "./launch-session";

// Adapts the Freelens renderer terminal APIs to the injectable LaunchSessionDeps
// interface so launchProviderSession stays framework-agnostic and testable.
// The host's sendCommand resolves even after its shell-readiness timeout, so the
// adapter confirms the tab's shell is ready before treating the launch as done.
export function createRendererLaunchDeps(): LaunchSessionDeps {
  return {
    createTerminalTab: (options) => Renderer.Component.createTerminalTab(options),
    async sendCommand(command, options) {
      await Renderer.Component.terminalStore.sendCommand(command, options);

      const terminal = Renderer.Component.terminalStore.getTerminalApi(options.tabId);

      if (!terminal?.isReady) {
        throw new Error("The terminal shell did not become ready.");
      }
    },
  };
}
