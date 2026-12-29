import { Common } from "@freelensapp/extensions";
import { action, observable } from "mobx";
import { getAgentBridgeProvider } from "../common/agentbridge-providers";
import { ipcChannels } from "../common/ipc-channels";
import { invoke } from "./ipc";
import { launchProviderSession } from "./launch-session";
import { createRendererLaunchDeps } from "./renderer-launch";

import type { AgentBridgeProvider } from "../common/agentbridge-providers";

// The React-free Ask AgentBridge workflows: checking the cluster's selected
// provider and launching the session. The cluster's launch lock lives here so
// closing and reopening the dialog cannot start a second launch while one is
// still in flight.

export type AskProviderState =
  | { readonly status: "checking"; readonly provider?: AgentBridgeProvider }
  | { readonly status: "unselected" }
  | {
      readonly status: "ready";
      readonly clusterId: string;
      readonly provider: AgentBridgeProvider;
      readonly version: string;
    }
  | { readonly status: "missing"; readonly provider: AgentBridgeProvider }
  | { readonly status: "error"; readonly provider?: AgentBridgeProvider; readonly error: string };

export async function checkAskProvider(
  clusterId: string,
  providerId: string,
  isCurrent: () => boolean,
): Promise<AskProviderState | undefined> {
  const provider = getAgentBridgeProvider(providerId);
  const check = await invoke(ipcChannels.checkProvider, provider.id);

  if (!isCurrent()) return undefined;
  if (check.status === "missing") return { status: "missing", provider };
  if (check.status === "error") return { status: "error", provider, error: check.error };
  return { status: "ready", clusterId, provider, version: check.version };
}

export async function loadAskProvider(
  clusterId: string,
  isCurrent: () => boolean,
  onProvider: (provider: AgentBridgeProvider) => void,
): Promise<AskProviderState | undefined> {
  const selected = await invoke(ipcChannels.getSelectedProvider, clusterId);

  if (!isCurrent()) return undefined;
  if (!selected) return { status: "unselected" };

  const provider = getAgentBridgeProvider(selected);
  onProvider(provider);

  return checkAskProvider(clusterId, provider.id, isCurrent);
}

// Best-effort, like the page's provider selection store: a failed save leaves
// the choice in force for this dialog and session.
export async function saveAskProvider(clusterId: string, providerId: string): Promise<void> {
  try {
    await invoke(ipcChannels.setSelectedProvider, clusterId, providerId);
  } catch {
    // The dialog still checks and launches the provider that was chosen.
  }
}

export interface LaunchAskSessionOptions {
  readonly clusterId: string;
  readonly provider: AgentBridgeProvider;
  readonly prompt: string;
  readonly subjectLabel: string;
}

export async function launchAskSession({
  clusterId,
  provider,
  prompt,
  subjectLabel,
}: LaunchAskSessionOptions): Promise<void> {
  const workspace = await invoke(ipcChannels.prepareWorkspace, clusterId, provider.id);

  await launchProviderSession(createRendererLaunchDeps(), {
    workdir: workspace.workdir,
    providerId: provider.id,
    shell: Common.App.isWindows ? "windows" : "posix",
    title: `${provider.name} · ${subjectLabel}`,
    initialPrompt: prompt,
  });
}

const launchInFlight = observable.box(false, { deep: false });

export const askLaunch = {
  get inFlight(): boolean {
    return launchInFlight.get();
  },
  begin: action((): boolean => {
    if (launchInFlight.get()) return false;
    launchInFlight.set(true);
    return true;
  }),
  finish: action(() => launchInFlight.set(false)),
};
