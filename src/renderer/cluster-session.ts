import { getAgentBridgeProvider } from "../common/agentbridge-providers";
import { ipcChannels } from "../common/ipc-channels";
import { launchProviderSession } from "./launch-session";
import { createProviderSelectionStore } from "./provider-selection";

import type { AgentBridgeProviderId, ProviderCheckResult } from "../common/agentbridge-providers";
import type { IpcInvoke } from "../common/ipc-channels";
import type { LaunchShell } from "./get-launch-command";
import type { LaunchSessionDeps } from "./launch-session";
import type { ProviderSelectionStore } from "./provider-selection";

type ReadyProvider = Extract<ProviderCheckResult, { status: "ready" }>;

export type ProviderState =
  | { status: "idle" | "loading" }
  | (ReadyProvider & { workdir?: string })
  | Exclude<ProviderCheckResult, ReadyProvider>;

export interface ClusterSessionSnapshot {
  readonly clusterId?: string;
  readonly providerId?: AgentBridgeProviderId;
  readonly provider: ProviderState;
  readonly launching: boolean;
}

interface ClusterSessionDeps {
  readonly invoke: IpcInvoke;
  readonly terminal: LaunchSessionDeps;
  readonly shell: LaunchShell;
  readonly getActiveClusterId: () => string | undefined;
  readonly selections?: ProviderSelectionStore;
}

interface StartSessionOptions {
  readonly clusterId: string;
  readonly providerId: AgentBridgeProviderId;
  readonly subjectLabel: string;
  readonly starterPrompt?: string;
}

export interface ClusterSession {
  getSnapshot(): ClusterSessionSnapshot;
  subscribe(listener: () => void): () => void;
  // Both surfaces observe the same selection. The page needs the prepared
  // Workspace for its explorer; Ask alone does not need it until Start.
  observeCluster(
    clusterId: string,
    options?: { prepareWorkspace?: boolean },
  ): { restored: Promise<void>; disconnect(): void };
  selectProvider(clusterId: string, providerId: AgentBridgeProviderId): void;
  retry(clusterId: string): void;
  // Returns false if the selection is stale, unready, or already starting.
  // Workspace and terminal failures reject so the caller can present them.
  start(options: StartSessionOptions): Promise<boolean>;
}

export function createClusterSession({
  invoke,
  terminal,
  shell,
  getActiveClusterId,
  selections = createProviderSelectionStore(invoke),
}: ClusterSessionDeps): ClusterSession {
  let snapshot: ClusterSessionSnapshot = { provider: { status: "idle" }, launching: false };
  let selectionToken = 0;
  let restored = Promise.resolve();
  const listeners = new Set<() => void>();
  const observers = new Set<{ clusterId: string; prepareWorkspace: boolean }>();
  const preparing = new Map<string, Promise<string>>();

  function update(patch: Partial<ClusterSessionSnapshot>) {
    snapshot = { ...snapshot, ...patch };
    for (const listener of listeners) listener();
  }

  async function prepare(clusterId: string, providerId: AgentBridgeProviderId): Promise<string> {
    const key = `${providerId}/${clusterId}`;
    const pending = preparing.get(key);

    if (pending) return pending;

    const workdir = invoke(ipcChannels.prepareWorkspace, clusterId, providerId).then((workspace) => workspace.workdir);

    preparing.set(key, workdir);
    try {
      return await workdir;
    } finally {
      preparing.delete(key);
    }
  }

  async function checkProvider(clusterId: string, providerId: AgentBridgeProviderId, ready?: ReadyProvider) {
    const token = ++selectionToken;

    update({ providerId, provider: { status: "loading" } });
    try {
      const check = ready ?? (await invoke(ipcChannels.checkProvider, providerId));

      if (token !== selectionToken) return;
      const prepareNow =
        check.status === "ready" &&
        Array.from(observers).some((observer) => observer.clusterId === clusterId && observer.prepareWorkspace);
      const provider = prepareNow ? { ...check, workdir: await prepare(clusterId, providerId) } : check;

      if (token === selectionToken) update({ provider });
    } catch (error) {
      if (token === selectionToken) {
        update({ provider: { status: "error", error: error instanceof Error ? error.message : String(error) } });
      }
    }
  }

  async function restore(clusterId: string) {
    const token = ++selectionToken;

    update({ clusterId, providerId: undefined, provider: { status: "loading" } });
    const providerId = await selections.load(clusterId);

    if (token !== selectionToken) return;
    if (providerId) {
      void checkProvider(clusterId, providerId);
    } else {
      update({ provider: { status: "idle" } });
    }
  }

  return {
    getSnapshot: () => snapshot,

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    observeCluster(clusterId, { prepareWorkspace = false } = {}) {
      const observer = { clusterId, prepareWorkspace };

      observers.add(observer);
      if (clusterId !== snapshot.clusterId) {
        restored = restore(clusterId);
      } else {
        const { providerId, provider } = snapshot;

        if (prepareWorkspace && providerId && provider.status === "ready" && provider.workdir === undefined) {
          void checkProvider(clusterId, providerId, provider);
        }
      }

      return {
        restored,
        disconnect() {
          if (!observers.delete(observer) || clusterId !== snapshot.clusterId) return;
          if (Array.from(observers).some((observer) => observer.clusterId === clusterId)) return;
          selectionToken++;
          update({ clusterId: undefined, providerId: undefined, provider: { status: "idle" } });
        },
      };
    },

    selectProvider(clusterId, providerId) {
      if (snapshot.clusterId !== clusterId) return;
      if (snapshot.providerId === providerId && snapshot.provider.status === "loading") return;
      void selections.save(clusterId, providerId);
      void checkProvider(clusterId, providerId);
    },

    retry(clusterId) {
      if (snapshot.clusterId === clusterId && snapshot.providerId) void checkProvider(clusterId, snapshot.providerId);
    },

    async start({ clusterId, providerId, subjectLabel, starterPrompt }) {
      const { provider, launching } = snapshot;
      const initialPrompt = starterPrompt?.trim();

      if (
        snapshot.clusterId !== clusterId ||
        snapshot.providerId !== providerId ||
        provider.status !== "ready" ||
        launching ||
        initialPrompt === "" ||
        getActiveClusterId() !== clusterId
      ) {
        return false;
      }

      update({ launching: true });
      try {
        const workdir = provider.workdir ?? (await prepare(clusterId, providerId));

        // The host creates a terminal for whichever cluster is active then.
        // The user may have navigated while the Workspace was being prepared.
        if (getActiveClusterId() !== clusterId) return false;
        await launchProviderSession(terminal, {
          workdir,
          providerId,
          shell,
          title: `${getAgentBridgeProvider(providerId).name} · ${subjectLabel}`,
          initialPrompt,
        });
        return true;
      } finally {
        update({ launching: false });
      }
    },
  };
}
