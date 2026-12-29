// @vitest-environment jsdom

import { Common, type Renderer } from "@freelensapp/extensions";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAskMenuItem, deploymentAskSubject, eventAskSubject, podAskSubject } from "./ask-agentbridge-menu";
import { askDialog } from "./ask-agentbridge-state";
import { askTarget } from "./ask-prompt";
import { withMenuItemErrorBoundary } from "./components/error-boundary";

const pod = {
  apiVersion: "v1",
  kind: "Pod",
  metadata: { namespace: "shop", name: "checkout" },
} as Renderer.K8sApi.Pod;

const deployment = {
  apiVersion: "apps/v1",
  kind: "Deployment",
  metadata: { namespace: "shop", name: "checkout" },
} as Renderer.K8sApi.Deployment;

const event = {
  apiVersion: "v1",
  kind: "Event",
  metadata: { namespace: "shop", name: "checkout.123" },
  involvedObject: { apiVersion: "v1", kind: "Pod", namespace: "shop", name: "checkout" },
  reason: "BackOff",
  message: "Back-off restarting failed container",
} as Renderer.K8sApi.KubeEvent;

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  askDialog.close();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("Ask AgentBridge menu item", () => {
  it("adapts a Pod's identity into the dialog target and opens it when clicked", () => {
    const MenuItem = createAskMenuItem(podAskSubject);

    expect(podAskSubject(pod)).toEqual({
      kind: "Pod",
      object: { kind: "Pod", namespace: "shop", name: "checkout" },
    });

    render(<MenuItem object={pod} />);
    fireEvent.click(screen.getByText("Ask AgentBridge"));

    expect(askDialog.target).toEqual(
      askTarget({ kind: "Pod", object: { kind: "Pod", namespace: "shop", name: "checkout" } }),
    );
  });

  it("renders the AgentBridge marketplace icon in a row, and as an interactive toolbar icon with a tooltip", () => {
    const MenuItem = createAskMenuItem(podAskSubject);
    const { container, rerender } = render(<MenuItem object={pod} />);
    const rowIcon = container.querySelector("[data-svg='true']");

    expect(rowIcon?.getAttribute("data-material")).toBeNull();
    expect(rowIcon?.getAttribute("data-interactive")).toBeNull();
    expect(rowIcon?.getAttribute("data-tooltip")).toBeNull();
    expect(rowIcon?.getAttribute("aria-hidden")).toBe("true");

    rerender(<MenuItem object={pod} toolbar />);
    const toolbarIcon = container.querySelector("[data-svg='true']");

    expect(toolbarIcon?.getAttribute("data-material")).toBeNull();
    expect(toolbarIcon?.getAttribute("data-interactive")).toBe("true");
    expect(toolbarIcon?.getAttribute("data-tooltip")).toBe("Ask AgentBridge");
    expect(toolbarIcon?.getAttribute("aria-label")).toBe("Ask AgentBridge");
  });

  it("adapts a Deployment's identity into the dialog target and opens it when clicked", () => {
    const MenuItem = createAskMenuItem(deploymentAskSubject);

    expect(deploymentAskSubject(deployment)).toEqual({
      kind: "Deployment",
      object: { kind: "Deployment", namespace: "shop", name: "checkout" },
    });

    render(<MenuItem object={deployment} />);
    fireEvent.click(screen.getByText("Ask AgentBridge"));

    expect(askDialog.target).toEqual(
      askTarget({ kind: "Deployment", object: { kind: "Deployment", namespace: "shop", name: "checkout" } }),
    );
  });

  it("adapts an Event around its involved object, reason, and message", () => {
    const MenuItem = createAskMenuItem(eventAskSubject);

    expect(eventAskSubject(event)).toEqual({
      kind: "Event",
      object: { kind: "Pod", namespace: "shop", name: "checkout" },
      event: { reason: "BackOff", message: "Back-off restarting failed container" },
    });

    render(<MenuItem object={event} />);
    fireEvent.click(screen.getByText("Ask AgentBridge"));

    expect(askDialog.target).toEqual(
      askTarget({
        kind: "Event",
        object: { kind: "Pod", namespace: "shop", name: "checkout" },
        event: { reason: "BackOff", message: "Back-off restarting failed container" },
      }),
    );

    const clusterScopedEvent = {
      ...event,
      involvedObject: { apiVersion: "v1", kind: "Node", name: "node-1" },
      reason: "",
      message: "Node lost connection",
    } as Renderer.K8sApi.KubeEvent;

    expect(askTarget(eventAskSubject(clusterScopedEvent))).toEqual({
      subjectLabel: "Node node-1",
      defaultPrompt:
        "Investigate Node node-1. A recent event reported: Node lost connection. Check the object's current state and recent events, then explain what happened and what to do next.",
    });
  });

  it("renders nothing for a Pod without an identity or an Event without a message or usable involved object", () => {
    const PodMenuItem = createAskMenuItem(podAskSubject);
    const EventMenuItem = createAskMenuItem(eventAskSubject);
    const namelessPod = { ...pod, metadata: { ...pod.metadata, name: " " } } as Renderer.K8sApi.Pod;
    const invalidEvents = [
      { ...event, message: "   " },
      { ...event, involvedObject: { ...event.involvedObject, kind: " " } },
      { ...event, involvedObject: { ...event.involvedObject, name: " " } },
      { ...event, involvedObject: undefined },
    ] as Renderer.K8sApi.KubeEvent[];

    const { container: podContainer } = render(<PodMenuItem object={namelessPod} />);
    expect(podContainer.firstChild).toBeNull();

    for (const invalidEvent of invalidEvents) {
      const { container, unmount } = render(<EventMenuItem object={invalidEvent} />);
      expect(container.firstChild).toBeNull();
      expect(screen.queryByText("Ask AgentBridge")).toBeNull();
      unmount();
    }
  });

  it("renders the interactive toolbar icon with a tooltip on Deployments and Events", () => {
    const DeploymentMenuItem = createAskMenuItem(deploymentAskSubject);
    const EventMenuItem = createAskMenuItem(eventAskSubject);
    const renders = [
      render(<DeploymentMenuItem object={deployment} toolbar />),
      render(<EventMenuItem object={event} toolbar />),
    ];

    for (const { container, unmount } of renders) {
      const icon = container.querySelector("[data-svg='true']");

      expect(icon?.getAttribute("data-material")).toBeNull();
      expect(icon?.getAttribute("data-interactive")).toBe("true");
      expect(icon?.getAttribute("data-tooltip")).toBe("Ask AgentBridge");
      expect(icon?.getAttribute("aria-label")).toBe("Ask AgentBridge");
      unmount();
    }
  });

  it("hides the item when rendering fails inside the error boundary", () => {
    const extension = { name: "agentbridge-extension" } as Renderer.LensExtension;
    const { MenuItem } = withMenuItemErrorBoundary(extension, {
      kind: "Pod",
      apiVersions: ["v1"],
      components: {
        MenuItem: createAskMenuItem(() => {
          throw new Error("broken pod");
        }),
      },
    }).components;

    render(
      <ul>
        <li>Edit</li>
        <MenuItem object={pod} />
        <li>Delete</li>
      </ul>,
    );

    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["Edit", "Delete"]);
    expect(Common.logger.error).toHaveBeenCalledWith("[agentbridge-extension]: Error: broken pod", expect.any(String));
  });
});
