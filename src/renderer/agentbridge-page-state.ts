import { ipcChannels } from "../common/ipc-channels";

import type { AgentBridgeProviderId } from "../common/agentbridge-providers";
import type { HarnessInventoryResult } from "../common/harness-artifacts";
import type { ActionResult, IpcInvoke } from "../common/ipc-channels";
import type { ClusterSession, ClusterSessionSnapshot } from "./cluster-session";

// Refreshes fire on selection, reset, window focus and tab visibility, so
// several can land at once; anything inside this window after a successful
// scan reuses the result.
export const REFRESH_COALESCE_MS = 2_000;

export interface AgentBridgePageSnapshot extends ClusterSessionSnapshot {
  // Undefined until the first scan of the current selection lands.
  readonly inventory?: HarnessInventoryResult;
  readonly inventoryLoading: boolean;
  // Relative ages are pinned to the moment a scan landed, so rows do not drift
  // on unrelated re-renders.
  readonly scanNowMs: number;
}

export interface AgentBridgePageStateDeps {
  readonly invoke: IpcInvoke;
  readonly session: ClusterSession;
  readonly now?: () => number;
}

export interface AgentBridgePageState {
  getSnapshot(): AgentBridgePageSnapshot;
  subscribe(listener: () => void): () => void;
  // Follows the host's active cluster and requests a prepared Workspace.
  // The promise resolves when the saved Provider has been restored.
  setCluster(clusterId: string | undefined): Promise<void>;
  selectProvider(providerId: AgentBridgeProviderId): void;
  // Checks the selected provider again.
  retry(): void;
  // A no-op unless the provider is ready. Without `force`, a scan already in
  // flight or one that succeeded within REFRESH_COALESCE_MS is reused.
  refreshInventory(options?: { force?: boolean }): void;
  revealWorkspace(): Promise<ActionResult>;
  openInEditor(): Promise<ActionResult>;
  // Resets the provider's managed paths, then checks it and rescans. Ask the
  // user first: this does not confirm.
  reset(): Promise<ActionResult>;
  // Drops the page's in-flight scan and stops observing the shared session.
  dispose(): void;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createAgentBridgePageState({
  invoke,
  session,
  now = Date.now,
}: AgentBridgePageStateDeps): AgentBridgePageState {
  let snapshot: AgentBridgePageSnapshot = {
    provider: { status: "idle" },
    launching: false,
    inventoryLoading: false,
    scanNowMs: now(),
  };
  let requestedClusterId: string | undefined;
  let observation: ReturnType<ClusterSession["observeCluster"]> | undefined;
  let unsubscribeSession: (() => void) | undefined;
  const listeners = new Set<() => void>();

  let inventoryToken = 0;
  // Written when a scan starts, not when it lands: restoring the window fires
  // `focus` and `visibilitychange` in the same tick, and both would otherwise
  // reach the main process, which runs the scan synchronously.
  let scanInFlight = false;
  // Completion time of the last *successful* scan; a failure stays immediately
  // retryable.
  let lastScanAtMs: number | undefined;

  function update(patch: Partial<AgentBridgePageSnapshot>) {
    snapshot = { ...snapshot, ...patch };
    for (const listener of listeners) listener();
  }

  // Orphans any in-flight scan, so its result can never land, and releases the
  // in-flight gate it would otherwise hold shut. The next scan always runs.
  function invalidateInventory() {
    inventoryToken++;
    scanInFlight = false;
    lastScanAtMs = undefined;
  }

  function syncSession() {
    const shared = session.getSnapshot();
    const current: ClusterSessionSnapshot =
      shared.clusterId === requestedClusterId
        ? shared
        : { clusterId: undefined, providerId: undefined, provider: { status: "idle" }, launching: shared.launching };
    const changedSelection = current.clusterId !== snapshot.clusterId || current.providerId !== snapshot.providerId;
    const changedReadiness = current.provider !== snapshot.provider;

    if (changedSelection) {
      // Drop the previous Workspace's inventory and any in-flight scan.
      invalidateInventory();
      update({ ...current, inventory: undefined, inventoryLoading: false });
    } else {
      update(current);
    }

    if (changedSelection || changedReadiness) refreshInventory();
  }

  function refreshInventory({ force = false }: { force?: boolean } = {}) {
    const { clusterId, providerId, provider } = snapshot;

    if (!clusterId || !providerId || provider.status !== "ready" || provider.workdir === undefined) return;
    // The explicit Refresh/Retry buttons must never be swallowed.
    if (!force) {
      if (scanInFlight) return;
      if (lastScanAtMs !== undefined && now() - lastScanAtMs < REFRESH_COALESCE_MS) return;
    }

    const token = ++inventoryToken;

    scanInFlight = true;
    update({ inventoryLoading: true });
    void invoke(ipcChannels.listProviderArtifacts, clusterId, providerId)
      .catch((error: unknown): HarnessInventoryResult => ({ status: "error", error: describeError(error) }))
      .then((inventory) => {
        // A superseded scan leaves the spinner and the gate to its successor,
        // which owns them.
        if (token !== inventoryToken) return;
        scanInFlight = false;
        // Only a successful scan opens the coalescing window and pins the
        // relative-age clock.
        if (inventory.status === "ok") {
          lastScanAtMs = now();
          update({ inventory, inventoryLoading: false, scanNowMs: lastScanAtMs });
        } else {
          update({ inventory, inventoryLoading: false });
        }
      });
  }

  // The current selection, or undefined when there is none to act on.
  function selection(): { clusterId: string; providerId: AgentBridgeProviderId } | undefined {
    const { clusterId, providerId } = snapshot;

    return clusterId && providerId ? { clusterId, providerId } : undefined;
  }

  async function runAction(action: (clusterId: string, providerId: string) => Promise<ActionResult>) {
    const current = selection();

    if (!current) return { ok: false, error: "No provider selected" } satisfies ActionResult;
    try {
      return await action(current.clusterId, current.providerId);
    } catch (error) {
      return { ok: false, error: describeError(error) } satisfies ActionResult;
    }
  }

  function retry() {
    if (requestedClusterId) session.retry(requestedClusterId);
  }

  return {
    getSnapshot: () => snapshot,

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async setCluster(clusterId) {
      if (unsubscribeSession && clusterId === requestedClusterId) return;
      unsubscribeSession ??= session.subscribe(syncSession);
      requestedClusterId = clusterId;
      const previous = observation;

      observation = clusterId ? session.observeCluster(clusterId, { prepareWorkspace: true }) : undefined;
      previous?.disconnect();
      syncSession();
      await observation?.restored;
    },

    selectProvider(providerId) {
      if (requestedClusterId) session.selectProvider(requestedClusterId, providerId);
    },

    retry,

    refreshInventory,

    revealWorkspace: () =>
      runAction((clusterId, providerId) => invoke(ipcChannels.revealWorkspace, clusterId, providerId)),

    openInEditor: () => runAction((clusterId, providerId) => invoke(ipcChannels.openInEditor, clusterId, providerId)),

    async reset() {
      const current = selection();
      const result = await runAction((clusterId, providerId) =>
        invoke(ipcChannels.resetProvider, clusterId, providerId),
      );
      const after = selection();

      // A selection that changed while the reset ran has already started its
      // own check and scan.
      if (!result.ok || after?.clusterId !== current?.clusterId || after?.providerId !== current?.providerId) {
        return result;
      }
      // A reset is a known mutation: it must not be swallowed by the coalescing
      // window of a scan that ran seconds ago, nor answered by one that started
      // before it.
      invalidateInventory();
      retry();
      return result;
    },

    dispose() {
      unsubscribeSession?.();
      unsubscribeSession = undefined;
      observation?.disconnect();
      observation = undefined;
      requestedClusterId = undefined;
      syncSession();
    },
  };
}
