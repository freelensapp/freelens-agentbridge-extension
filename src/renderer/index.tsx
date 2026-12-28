import { Renderer } from "@freelensapp/extensions";
import { computed } from "mobx";
import { AgentBridgePage } from "./agentbridge-page";
import { AskAgentBridgeDialog } from "./ask-agentbridge-dialog";
import { createAskMenuItem, deploymentAskSubject, eventAskSubject, podAskSubject } from "./ask-agentbridge-menu";
import { askDialog } from "./ask-agentbridge-state";
import {
  withClusterFrameErrorBoundary,
  withMenuItemErrorBoundary,
  withPageErrorBoundary,
} from "./components/error-boundary";
import { activateIpc, deactivateIpc } from "./ipc";
import { ExtensionSettings } from "./settings-page";

const {
  Component: { Icon },
  K8sApi: { menuItemFor, Pod, Deployment, KubeEvent },
} = Renderer;

function AgentBridgeIcon(props: Renderer.Component.IconProps) {
  return <Icon {...props} material="terminal" />;
}

export default class AgentBridgeRendererExtension extends Renderer.LensExtension {
  onActivate() {
    activateIpc(this);
  }

  onDeactivate() {
    askDialog.close();
    deactivateIpc();
  }

  // The page renders inside an error boundary, so an error it throws replaces
  // the page rather than the cluster's whole main area.
  clusterPages: Renderer.LensExtension["clusterPages"] = [
    {
      id: "agentbridge",
      components: { Page: () => <AgentBridgePage /> },
    },
  ].map((registration) => withPageErrorBoundary(this, registration));

  clusterPageMenus = [
    {
      id: "agentbridge",
      title: "Freelens Agent Bridge",
      target: { pageId: "agentbridge" },
      components: { Icon: AgentBridgeIcon },
    },
  ];

  // The dialog of the Ask AgentBridge menu items, over whatever page the menu
  // was opened on.
  clusterFrameComponents: Renderer.LensExtension["clusterFrameComponents"] = [
    {
      id: "ask-agentbridge-dialog",
      Component: () => <AskAgentBridgeDialog navigate={() => void this.navigate("agentbridge")} />,
      shouldRender: computed(() => true),
    },
  ].map((registration) => withClusterFrameErrorBoundary(this, registration));

  kubeObjectMenuItems: Renderer.LensExtension["kubeObjectMenuItems"] = [
    menuItemFor(Pod, { MenuItem: createAskMenuItem(podAskSubject) }),
    menuItemFor(Deployment, { MenuItem: createAskMenuItem(deploymentAskSubject) }),
    menuItemFor(KubeEvent, { MenuItem: createAskMenuItem(eventAskSubject) }),
  ].map((registration) => withMenuItemErrorBoundary(this, registration));

  appPreferences = [
    {
      id: "agentbridge-settings",
      title: "Freelens Agent Bridge",
      components: {
        Input: () => <ExtensionSettings />,
        // Each setting carries its own hint inside the block.
        Hint: () => null,
      },
    },
  ];
}
