import { Renderer } from "@freelensapp/extensions";

import type { LaunchSessionDeps } from "./launch-session";

// Adapts the Freelens renderer terminal APIs to the injectable LaunchSessionDeps
// interface so launchProviderSession stays framework-agnostic and testable.
// The host's sendCommand waits up to 10 seconds for the tab's shell to be ready
// and then queues the command in the terminal API, which flushes it on the
// shell's first ready; a cluster's first terminal may spend that time
// downloading its version-matched kubectl. A resolved sendCommand therefore
// means delivered or queued, not failed, so readiness is not checked here.
export function createRendererLaunchDeps(): LaunchSessionDeps {
  return {
    createTerminalTab: (options) => Renderer.Component.createTerminalTab(options),
    sendCommand: (command, options) => Renderer.Component.terminalStore.sendCommand(command, options),
  };
}
