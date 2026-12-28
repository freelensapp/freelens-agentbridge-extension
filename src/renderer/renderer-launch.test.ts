import { Renderer } from "@freelensapp/extensions";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRendererLaunchDeps } from "./renderer-launch";

const createTerminalTabMock = vi.mocked(Renderer.Component.createTerminalTab);
const sendCommandMock = vi.mocked(Renderer.Component.terminalStore.sendCommand);
const getTerminalApiMock = vi.mocked(Renderer.Component.terminalStore.getTerminalApi);

beforeEach(() => {
  createTerminalTabMock.mockReturnValue({ id: "tab-1" } as never);
  sendCommandMock.mockResolvedValue(undefined);
  getTerminalApiMock.mockReturnValue({ isReady: true } as never);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("createRendererLaunchDeps", () => {
  it("creates a tab and sends the command to its ready shell", async () => {
    const deps = createRendererLaunchDeps();

    expect(deps.createTerminalTab({ title: "Ask AgentBridge" })).toEqual({ id: "tab-1" });

    await deps.sendCommand("echo hi", { tabId: "tab-1", enter: true });

    expect(createTerminalTabMock).toHaveBeenCalledWith({ title: "Ask AgentBridge" });
    expect(sendCommandMock).toHaveBeenCalledWith("echo hi", { tabId: "tab-1", enter: true });
    expect(getTerminalApiMock).toHaveBeenCalledWith("tab-1");
  });

  it("rejects when the host queued the command without a ready shell", async () => {
    getTerminalApiMock.mockReturnValue({ isReady: false } as never);

    await expect(createRendererLaunchDeps().sendCommand("echo hi", { tabId: "tab-1", enter: true })).rejects.toThrow(
      "The terminal shell did not become ready.",
    );
  });

  it("rejects when the terminal has no connection", async () => {
    getTerminalApiMock.mockReturnValue(undefined);

    await expect(createRendererLaunchDeps().sendCommand("echo hi", { tabId: "tab-1", enter: true })).rejects.toThrow(
      "The terminal shell did not become ready.",
    );
  });
});
