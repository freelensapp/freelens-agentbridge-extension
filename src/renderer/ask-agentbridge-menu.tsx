import { type Common, Renderer } from "@freelensapp/extensions";
import { AgentBridgeIcon } from "./agentbridge-icon";
import { askDialog } from "./ask-agentbridge-state";
import { askTarget } from "./ask-prompt";

import type { AskSubject } from "./ask-prompt";

const {
  Component: { MenuItem },
} = Renderer;

type KubeObject = Renderer.K8sApi.KubeObject;

function objectIdentity(object: Renderer.K8sApi.Pod | Renderer.K8sApi.Deployment): AskSubject["object"] {
  return {
    kind: object.kind,
    namespace: object.metadata.namespace,
    name: object.metadata.name,
  };
}

export function podAskSubject(object: Renderer.K8sApi.Pod): AskSubject {
  return { kind: "Pod", object: objectIdentity(object) };
}

export function deploymentAskSubject(object: Renderer.K8sApi.Deployment): AskSubject {
  return { kind: "Deployment", object: objectIdentity(object) };
}

export function eventAskSubject(event: Renderer.K8sApi.KubeEvent): AskSubject {
  return {
    kind: "Event",
    object: {
      kind: event.involvedObject?.kind ?? "",
      namespace: event.involvedObject?.namespace,
      name: event.involvedObject?.name ?? "",
    },
    event: {
      reason: event.reason,
      message: event.message ?? "",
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
        <AgentBridgeIcon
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
