import { Renderer } from "@freelensapp/extensions";
import { describe, expect, it, vi } from "vitest";

vi.mock("./agentbridge-page", () => ({
  AgentBridgePage: () => null,
}));

vi.mock("./ask-agentbridge-dialog", () => ({
  AskAgentBridgeDialog: () => null,
}));

vi.mock("./settings-page", () => ({
  ExtensionSettings: () => null,
}));

import AgentBridgeRendererExtension from "./index";

describe("AgentBridgeRendererExtension sidebar registration", () => {
  it("registers the Freelens Agent Bridge menu item with the AgentBridge marketplace icon", () => {
    const extension = new AgentBridgeRendererExtension({} as never);

    expect(extension.clusterPageMenus).toHaveLength(1);

    const [menu] = extension.clusterPageMenus;

    expect(menu).toMatchObject({
      id: "agentbridge",
      title: "Freelens Agent Bridge",
      target: { pageId: "agentbridge" },
    });

    const icon = menu.components.Icon({ className: "sidebar-icon" });

    expect(icon.type).toBe(Renderer.Component.Icon);
    expect(icon.props).toMatchObject({ className: "sidebar-icon", svg: expect.stringContaining("#007d76") });
    expect(icon.props).not.toHaveProperty("material");
  });

  it("registers Ask AgentBridge on Pods, Deployments, and Events", () => {
    const extension = new AgentBridgeRendererExtension({} as never);

    expect(extension.kubeObjectMenuItems.map(({ kind, apiVersions }) => ({ kind, apiVersions }))).toEqual([
      { kind: "Pod", apiVersions: ["v1"] },
      { kind: "Deployment", apiVersions: ["apps/v1"] },
      { kind: "Event", apiVersions: ["v1"] },
    ]);

    for (const registration of extension.kubeObjectMenuItems) {
      expect(registration.components.MenuItem).toBeTypeOf("function");
    }
  });

  it("registers the Ask AgentBridge dialog in the cluster frame", () => {
    const extension = new AgentBridgeRendererExtension({} as never);

    expect(extension.clusterFrameComponents).toHaveLength(1);

    const [dialog] = extension.clusterFrameComponents;

    expect(dialog.id).toBe("ask-agentbridge-dialog");
    expect(dialog.Component).toBeTypeOf("function");
    expect(dialog.shouldRender.get()).toBe(true);
  });

  it("registers both settings in one preferences block", () => {
    const extension = new AgentBridgeRendererExtension({} as never);

    expect(extension.appPreferences).toHaveLength(1);

    const [preference] = extension.appPreferences;

    expect(preference).toMatchObject({ id: "agentbridge-settings", title: "Freelens Agent Bridge" });
    expect(preference.components.Input).toBeTypeOf("function");
    expect(preference.components.Hint).toBeTypeOf("function");
  });
});
