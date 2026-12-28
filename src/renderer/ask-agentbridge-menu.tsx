import { type Common, Renderer } from "@freelensapp/extensions";
import { askDialog } from "./ask-agentbridge-state";
import { askTarget } from "./ask-prompt";

import type { AskSubject } from "./ask-prompt";

const {
  Component: { Icon, MenuItem },
} = Renderer;

type KubeObject = Renderer.K8sApi.KubeObject;

export function podAskSubject(object: Renderer.K8sApi.Pod): AskSubject {
  return {
    kind: "Pod",
    object: {
      kind: object.kind,
      namespace: object.metadata.namespace,
      name: object.metadata.name,
    },
  };
}

/** The "Ask AgentBridge" item in the menu of an object, an icon in the toolbar of its details. */
export function createAskMenuItem<K extends KubeObject>(subjectOf: (object: K) => AskSubject) {
  return function AskAgentBridgeMenuItem({ object, toolbar }: Common.Types.KubeObjectMenuItemProps<K>) {
    const target = askTarget(subjectOf(object));

    if (!target) return null;

    return (
      <MenuItem onClick={() => askDialog.open(target)}>
        <Icon
          material="terminal"
          interactive={toolbar}
          tooltip={toolbar ? "Ask AgentBridge" : undefined}
          aria-label={toolbar ? "Ask AgentBridge" : undefined}
          aria-hidden={toolbar ? undefined : true}
        />
        <span className="title">Ask AgentBridge</span>
      </MenuItem>
    );
  };
}
