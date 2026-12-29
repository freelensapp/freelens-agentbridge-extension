import { getLaunchCommand } from "./get-launch-command";

import type { LaunchShell } from "./get-launch-command";

export interface LaunchSessionDeps {
  createTerminalTab(options: { title: string }): { id: string };
  sendCommand(command: string, options: { tabId: string; enter: boolean }): Promise<void>;
}

export interface LaunchSessionOptions {
  workdir: string;
  providerId: string;
  shell: LaunchShell;
  title: string;
  initialPrompt?: string;
  onSettled?: () => void;
}

// Opens a titled terminal tab and sends the boot command to it. The host's
// `sendCommand` waits for that tab's shell to be ready and, if it is still
// starting (for example while Freelens downloads the cluster's kubectl), queues
// the command in the terminal API, which flushes it on the shell's first ready.
// The session is plain interactive; the user drives the CLI themselves. An
// optional starter prompt becomes the CLI's first message.
export async function launchProviderSession(deps: LaunchSessionDeps, options: LaunchSessionOptions): Promise<void> {
  try {
    const tabId = deps.createTerminalTab({ title: options.title }).id;
    const bootCommand = getLaunchCommand(options.workdir, options.providerId, options.shell, options.initialPrompt);

    await deps.sendCommand(bootCommand, { tabId, enter: true });
  } finally {
    options.onSettled?.();
  }
}
