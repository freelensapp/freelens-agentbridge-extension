// @vitest-environment jsdom

import { Common, type Renderer } from "@freelensapp/extensions";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAskMenuItem, podAskSubject } from "./ask-agentbridge-menu";
import { askDialog } from "./ask-agentbridge-state";
import { askTarget } from "./ask-prompt";
import { withMenuItemErrorBoundary } from "./components/error-boundary";

const pod = {
  apiVersion: "v1",
  kind: "Pod",
  metadata: { namespace: "shop", name: "checkout" },
} as Renderer.K8sApi.Pod;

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

  it("renders the terminal icon in a row, and as an interactive toolbar icon with a tooltip", () => {
    const MenuItem = createAskMenuItem(podAskSubject);
    const { container, rerender } = render(<MenuItem object={pod} />);
    const rowIcon = container.querySelector("[data-material='terminal']");

    expect(rowIcon?.getAttribute("data-interactive")).toBeNull();
    expect(rowIcon?.getAttribute("data-tooltip")).toBeNull();
    expect(rowIcon?.getAttribute("aria-hidden")).toBe("true");

    rerender(<MenuItem object={pod} toolbar />);
    const toolbarIcon = container.querySelector("[data-material='terminal']");

    expect(toolbarIcon?.getAttribute("data-interactive")).toBe("true");
    expect(toolbarIcon?.getAttribute("data-tooltip")).toBe("Ask AgentBridge");
    expect(toolbarIcon?.getAttribute("aria-label")).toBe("Ask AgentBridge");
  });

  it("renders nothing for a Pod without an identity", () => {
    const MenuItem = createAskMenuItem(podAskSubject);
    const namelessPod = { ...pod, metadata: { ...pod.metadata, name: " " } } as Renderer.K8sApi.Pod;

    const { container } = render(<MenuItem object={namelessPod} />);

    expect(container.firstChild).toBeNull();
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
