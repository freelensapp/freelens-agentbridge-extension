import { Renderer } from "@freelensapp/extensions";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clusterSession } from "./renderer-cluster-session";

vi.mock("./ipc", () => ({
  invoke: vi.fn(async (channel: string) => {
    switch (channel) {
      case "get-selected-provider":
        return "claude";
      case "check-provider":
        return { status: "ready", version: "2.1.0" };
      case "prepare-workspace":
        return { workdir: "/work", seeded: false };
      default:
        throw new Error(`Unexpected IPC channel: ${channel}`);
    }
  }),
}));

const createTerminalTabMock = vi.mocked(Renderer.Component.createTerminalTab);
const sendCommandMock = vi.mocked(Renderer.Component.terminalStore.sendCommand);
const getTerminalApiMock = vi.mocked(Renderer.Component.terminalStore.getTerminalApi);
const START = { clusterId: "cluster-a", providerId: "claude", subjectLabel: "Cluster A" } as const;
let disconnect: () => void;

beforeEach(async () => {
  vi.mocked(Renderer.Catalog.getActiveCluster).mockReturnValue({ id: START.clusterId } as never);
  createTerminalTabMock.mockReturnValue({ id: "tab-1" } as never);
  sendCommandMock.mockResolvedValue(undefined);
  getTerminalApiMock.mockReturnValue({ isReady: true } as never);
  const observation = clusterSession.observeCluster(START.clusterId);

  disconnect = observation.disconnect;
  await observation.restored;
  await vi.waitFor(() => expect(clusterSession.getSnapshot().provider.status).toBe("ready"));
});

afterEach(() => {
  disconnect();
  vi.clearAllMocks();
});

describe("renderer cluster session", () => {
  it("creates a tab and sends the command to its ready shell", async () => {
    await expect(clusterSession.start(START)).resolves.toBe(true);

    expect(createTerminalTabMock).toHaveBeenCalledWith({ title: "Claude Code · Cluster A" });
    expect(sendCommandMock).toHaveBeenCalledWith('cd "/work" && KUBECONFIG="$KUBECONFIG" PATH="$PATH" claude', {
      tabId: "tab-1",
      enter: true,
    });
  });

  it("accepts a command queued while the shell is still starting", async () => {
    getTerminalApiMock.mockReturnValue({ isReady: false } as never);

    await expect(clusterSession.start(START)).resolves.toBe(true);
    expect(getTerminalApiMock).not.toHaveBeenCalled();
  });

  it("propagates a command send failure", async () => {
    sendCommandMock.mockRejectedValue(new Error("no terminal"));

    await expect(clusterSession.start(START)).rejects.toThrow("no terminal");
    expect(clusterSession.getSnapshot().launching).toBe(false);
  });
});
