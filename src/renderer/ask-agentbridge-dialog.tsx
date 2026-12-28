import { Common, Renderer } from "@freelensapp/extensions";
import { observer } from "mobx-react";
import { useEffect, useRef, useState } from "react";
import { getAgentBridgeProvider } from "../common/agentbridge-providers";
import { ipcChannels } from "../common/ipc-channels";
import styles from "./ask-agentbridge-dialog.module.scss";
import { askDialog } from "./ask-agentbridge-state";
import { Glyph } from "./glyph";
import { invoke } from "./ipc";
import { launchProviderSession } from "./launch-session";
import { isProbeTimeout } from "./page-model";
import { createRendererLaunchDeps } from "./renderer-launch";

import type { AgentBridgeProvider } from "../common/agentbridge-providers";
import type { AskTarget } from "./ask-prompt";

const {
  Component: { Button, Dialog },
} = Renderer;

type ProviderState =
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

export interface AskAgentBridgeDialogProps {
  navigate: () => void;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function providerLine(state: ProviderState): string {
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

function isUnready(state: ProviderState): boolean {
  return state.status === "unselected" || state.status === "missing" || state.status === "error";
}

function AskAgentBridgeDialogContent({ target, navigate }: { target: AskTarget; navigate: () => void }) {
  const [prompt, setPrompt] = useState(target.defaultPrompt);
  const [providerState, setProviderState] = useState<ProviderState>({ status: "checking" });
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string>();
  const startingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let provider: AgentBridgeProvider | undefined;
    const isCurrent = () => !cancelled && askDialog.target === target;

    async function loadProvider() {
      try {
        const clusterId = Renderer.Catalog.getActiveCluster()?.id;

        if (!isCurrent()) return;
        if (!clusterId) {
          setProviderState({ status: "unselected" });
          return;
        }

        const selected = await invoke(ipcChannels.getSelectedProvider, clusterId);

        if (!isCurrent()) return;
        if (!selected) {
          setProviderState({ status: "unselected" });
          return;
        }

        provider = getAgentBridgeProvider(selected);
        setProviderState({ status: "checking", provider });

        const check = await invoke(ipcChannels.checkProvider, provider.id);

        if (!isCurrent()) return;
        if (check.status === "ready") {
          setProviderState({ status: "ready", clusterId, provider, version: check.version });
        } else if (check.status === "missing") {
          setProviderState({ status: "missing", provider });
        } else {
          setProviderState({ status: "error", provider, error: check.error });
        }
      } catch (caught) {
        if (!isCurrent()) return;
        setProviderState({ status: "error", provider, error: describeError(caught) });
      }
    }

    void loadProvider();

    return () => {
      cancelled = true;
    };
  }, [target]);

  async function start() {
    if (startingRef.current || providerState.status !== "ready") return;

    const trimmedPrompt = prompt.trim();

    if (!trimmedPrompt) return;

    const { clusterId, provider } = providerState;

    startingRef.current = true;
    setStarting(true);
    setError(undefined);

    try {
      const workspace = await invoke(ipcChannels.prepareWorkspace, clusterId, provider.id);

      await launchProviderSession(createRendererLaunchDeps(), {
        workdir: workspace.workdir,
        providerId: provider.id,
        shell: Common.App.isWindows ? "windows" : "posix",
        title: `${provider.name} · ${target.subjectLabel}`,
        initialPrompt: trimmedPrompt,
      });

      if (mountedRef.current && askDialog.target === target) askDialog.close();
    } catch (caught) {
      const message = `Could not start the ${provider.name} session: ${describeError(caught)}`;

      if (mountedRef.current && askDialog.target === target) {
        startingRef.current = false;
        setStarting(false);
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

  const trimmedPrompt = prompt.trim();
  const canStart = providerState.status === "ready" && trimmedPrompt.length > 0 && !starting;

  return (
    <div className={styles.dialog} role="dialog" aria-label="Ask AgentBridge">
      <div className={styles.header}>
        <span className={styles.mark} aria-hidden>
          <Glyph material="terminal" />
        </span>
        <div>
          <h2 className={styles.title}>Ask AgentBridge</h2>
          <div className={styles.target}>About {target.subjectLabel}</div>
        </div>
      </div>

      <div className={styles.body}>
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
            disabled={starting}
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
        <Button plain label="Cancel" disabled={starting} onClick={() => askDialog.close()} />
        {isUnready(providerState) ? (
          <Button
            outlined
            className={styles.secondary}
            label="Open AgentBridge"
            disabled={starting}
            onClick={openAgentBridge}
          />
        ) : null}
        <Button primary label="Start" waiting={starting} disabled={!canStart} onClick={() => void start()} />
      </div>
    </div>
  );
}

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
