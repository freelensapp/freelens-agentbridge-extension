import { Renderer } from "@freelensapp/extensions";
import { observer } from "mobx-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { agentBridgeProviders, getAgentBridgeProvider } from "../common/agentbridge-providers";
import { AgentBridgeIcon } from "./agentbridge-icon";
import styles from "./ask-agentbridge-dialog.module.scss";
import { askDialog } from "./ask-agentbridge-state";
import { ProviderSwitcher } from "./bridge-header";
import { isProbeTimeout } from "./page-model";
import { clusterSession } from "./renderer-cluster-session";

import type { AgentBridgeProvider, AgentBridgeProviderId } from "../common/agentbridge-providers";
import type { AskTarget } from "./ask-prompt";
import type { ProviderState } from "./cluster-session";

const {
  Component: { Button, Dialog },
} = Renderer;

export interface AskAgentBridgeDialogProps {
  navigate: () => void;
}

function providerLine(state: ProviderState, provider?: AgentBridgeProvider): string {
  switch (state.status) {
    case "loading":
      return provider ? `Checking ${provider.name}…` : "Checking provider…";
    case "idle":
      return "No provider selected for this cluster";
    case "missing":
      return `${provider?.name ?? "Provider"} is not installed`;
    case "error":
      return provider ? `${provider.name} did not answer its version check` : "Could not check the provider";
    case "ready":
      return `${provider?.name ?? "Provider"} v${state.version}`;
  }
}

const AskAgentBridgeDialogContent = observer(function AskAgentBridgeDialogContent({
  target,
  navigate,
}: {
  target: AskTarget;
  navigate: () => void;
}) {
  const [prompt, setPrompt] = useState(target.defaultPrompt);
  const [error, setError] = useState<string>();
  const mountedRef = useRef(true);
  const clusterId = Renderer.Catalog.getActiveCluster()?.id;
  const snapshot = useSyncExternalStore(clusterSession.subscribe, clusterSession.getSnapshot);
  const providerId = snapshot.clusterId === clusterId ? snapshot.providerId : undefined;
  const provider = providerId ? getAgentBridgeProvider(providerId) : undefined;
  const providerState: ProviderState =
    snapshot.clusterId === clusterId ? snapshot.provider : { status: clusterId ? "loading" : "idle" };
  const busy = snapshot.launching;
  const canStart = providerState.status === "ready" && prompt.trim().length > 0 && !busy;

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const observation = clusterId ? clusterSession.observeCluster(clusterId) : undefined;

    return () => observation?.disconnect();
  }, [clusterId, target]);

  function chooseProvider(id: AgentBridgeProviderId) {
    if (!clusterId || busy) return;
    setError(undefined);
    clusterSession.selectProvider(clusterId, id);
  }

  async function start() {
    if (!clusterId || !provider) return;

    setError(undefined);
    const isCurrent = () => mountedRef.current && askDialog.target === target;

    try {
      const started = await clusterSession.start({
        clusterId,
        providerId: provider.id,
        starterPrompt: prompt,
        subjectLabel: target.subjectLabel,
      });

      if (started && isCurrent()) askDialog.close();
    } catch (caught) {
      const detail = caught instanceof Error ? caught.message : String(caught);
      const message = `Could not start the ${provider.name} session: ${detail}`;

      if (isCurrent()) {
        setError(message);
      } else {
        Renderer.Component.Notifications.error(message);
      }
    }
  }

  function openAgentBridge() {
    askDialog.close();
    navigate();
  }

  return (
    <div className={styles.dialog} role="dialog" aria-label="Ask AgentBridge">
      <div className={styles.header}>
        <span className={styles.mark} aria-hidden>
          <AgentBridgeIcon size={36} />
        </span>
        <div>
          <h2 className={styles.title}>Ask AgentBridge</h2>
          <div className={styles.target}>About {target.subjectLabel}</div>
        </div>
      </div>

      <div className={styles.body}>
        <div className={styles.field}>
          <span className={styles.label} aria-hidden>
            Provider
          </span>
          <ProviderSwitcher
            providers={agentBridgeProviders}
            selectedId={providerId}
            onSelect={chooseProvider}
            disabled={busy}
            name="ask-agentbridge-provider"
            legend="Provider"
            className={styles.providerSwitcher}
          />
        </div>

        <div className={styles.providerRow}>
          <span className={styles.statusDot} data-status={providerState.status} aria-hidden />
          <span className={styles.provider} role="status">
            {providerLine(providerState, provider)}
          </span>
        </div>

        {providerState.status === "error" ? (
          <div className={styles.providerDetail}>
            <p className={styles.error}>
              <code>{providerState.error}</code>
            </p>
            {isProbeTimeout(providerState.error) ? (
              <p>
                Slow first runs are common. Raise <strong>Version probe timeout</strong> in Preferences, under
                Extensions → @freelensapp/agentbridge-extension, then open AgentBridge and check again.
              </p>
            ) : null}
          </div>
        ) : null}

        <label className={styles.field}>
          <span className={styles.label}>Prompt</span>
          <textarea
            className={styles.prompt}
            value={prompt}
            rows={6}
            disabled={busy}
            onChange={(event) => setPrompt(event.target.value)}
          />
        </label>

        {error ? (
          <p className={styles.launchError} role="alert">
            {error}
          </p>
        ) : null}
      </div>

      <div className={styles.footer}>
        <span className={styles.spacer} />
        <Button plain label="Cancel" disabled={busy} onClick={() => askDialog.close()} />
        {providerState.status !== "ready" && providerState.status !== "loading" ? (
          <Button
            outlined
            className={styles.secondary}
            label="Open AgentBridge"
            disabled={busy}
            onClick={openAgentBridge}
          />
        ) : null}
        <Button primary label="Start" waiting={busy} disabled={!canStart} onClick={() => void start()} />
      </div>
    </div>
  );
});

/**
 * The dialog of the "Ask AgentBridge" menu items, rendered once per cluster
 * frame over whatever page the menu was opened on. The host's Dialog closes it
 * on Escape, on a click outside and on navigation. Closing unmounts the
 * content, so the next open starts again from the target's default prompt.
 */
export const AskAgentBridgeDialog = observer(function AskAgentBridgeDialog({ navigate }: AskAgentBridgeDialogProps) {
  const { target } = askDialog;

  return (
    <Dialog isOpen={target !== undefined} close={askDialog.close}>
      {target ? (
        <AskAgentBridgeDialogContent
          key={`${target.subjectLabel}\n${target.defaultPrompt}`}
          target={target}
          navigate={navigate}
        />
      ) : null}
    </Dialog>
  );
});
