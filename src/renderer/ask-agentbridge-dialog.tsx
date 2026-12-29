import { Renderer } from "@freelensapp/extensions";
import { observer } from "mobx-react";
import { useEffect, useRef, useState } from "react";
import { agentBridgeProviders, getAgentBridgeProvider } from "../common/agentbridge-providers";
import { AgentBridgeIcon } from "./agentbridge-icon";
import styles from "./ask-agentbridge-dialog.module.scss";
import {
  askLaunch,
  checkAskProvider,
  launchAskSession,
  loadAskProvider,
  saveAskProvider,
} from "./ask-agentbridge-flow";
import { askDialog } from "./ask-agentbridge-state";
import { ProviderSwitcher } from "./bridge-header";
import { isProbeTimeout } from "./page-model";

import type { AgentBridgeProvider, AgentBridgeProviderId } from "../common/agentbridge-providers";
import type { AskProviderState } from "./ask-agentbridge-flow";
import type { AskTarget } from "./ask-prompt";

const {
  Component: { Button, Dialog },
} = Renderer;

export interface AskAgentBridgeDialogProps {
  navigate: () => void;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function providerLine(state: AskProviderState): string {
  switch (state.status) {
    case "checking":
      return state.provider ? `Checking ${state.provider.name}…` : "Checking provider…";
    case "unselected":
      return "No provider selected for this cluster";
    case "missing":
      return `${state.provider.name} is not installed`;
    case "error":
      return state.provider
        ? `${state.provider.name} did not answer its version check`
        : "Could not check the provider";
    case "ready":
      return `${state.provider.name} v${state.version}`;
  }
}

function isUnready(state: AskProviderState): boolean {
  return state.status === "unselected" || state.status === "missing" || state.status === "error";
}

const AskAgentBridgeDialogContent = observer(function AskAgentBridgeDialogContent({
  target,
  navigate,
}: {
  target: AskTarget;
  navigate: () => void;
}) {
  const [prompt, setPrompt] = useState(target.defaultPrompt);
  const [providerState, setProviderState] = useState<AskProviderState>({ status: "checking" });
  const [error, setError] = useState<string>();
  const mountedRef = useRef(true);
  const checkTokenRef = useRef(0);
  const trimmedPrompt = prompt.trim();
  const busy = askLaunch.inFlight;
  const canStart = providerState.status === "ready" && trimmedPrompt.length > 0 && !busy;

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const token = ++checkTokenRef.current;
    let provider: AgentBridgeProvider | undefined;
    const isCurrent = () => mountedRef.current && askDialog.target === target && checkTokenRef.current === token;
    const clusterId = Renderer.Catalog.getActiveCluster()?.id;

    if (!clusterId) {
      setProviderState({ status: "unselected" });
      return;
    }

    void loadAskProvider(clusterId, isCurrent, (selectedProvider) => {
      provider = selectedProvider;
      if (isCurrent()) setProviderState({ status: "checking", provider: selectedProvider });
    })
      .then((state) => {
        if (state && isCurrent()) setProviderState(state);
      })
      .catch((caught: unknown) => {
        if (isCurrent()) setProviderState({ status: "error", provider, error: describeError(caught) });
      });

    return () => {
      checkTokenRef.current++;
    };
  }, [target]);

  function chooseProvider(providerId: AgentBridgeProviderId) {
    if (busy) return;

    const clusterId = Renderer.Catalog.getActiveCluster()?.id;

    if (!clusterId) return;

    const provider = getAgentBridgeProvider(providerId);
    const token = ++checkTokenRef.current;
    const isCurrent = () => mountedRef.current && askDialog.target === target && checkTokenRef.current === token;

    setProviderState({ status: "checking", provider });
    setError(undefined);
    void saveAskProvider(clusterId, provider.id);
    void checkAskProvider(clusterId, provider.id, isCurrent)
      .then((state) => {
        if (state && isCurrent()) setProviderState(state);
      })
      .catch((caught: unknown) => {
        if (isCurrent()) setProviderState({ status: "error", provider, error: describeError(caught) });
      });
  }

  async function start() {
    if (providerState.status !== "ready") return;

    if (!trimmedPrompt || !askLaunch.begin()) return;

    setError(undefined);
    const { clusterId, provider } = providerState;

    try {
      await launchAskSession({
        clusterId,
        provider,
        prompt: trimmedPrompt,
        subjectLabel: target.subjectLabel,
      });

      if (mountedRef.current && askDialog.target === target) askDialog.close();
    } catch (caught) {
      const message = `Could not start the ${provider.name} session: ${describeError(caught)}`;

      if (mountedRef.current && askDialog.target === target) {
        setError(message);
      } else {
        Renderer.Component.Notifications.error(message);
      }
    } finally {
      askLaunch.finish();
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
            selectedId={providerState.status === "unselected" ? undefined : providerState.provider?.id}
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
            {providerLine(providerState)}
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
        {isUnready(providerState) ? (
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
