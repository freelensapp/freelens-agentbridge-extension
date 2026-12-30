import { describe, expect, it, vi } from "vitest";
import { ipcChannels } from "../common/ipc-channels";
import { createClusterSession } from "./cluster-session";

import type { IpcChannel, IpcInvoke } from "../common/ipc-channels";

const CLUSTER = "cluster-a";
const WORKSPACE = { workdir: "/work/cluster-a/claude", seeded: false };
const PAGE_START = { clusterId: CLUSTER, providerId: "claude", subjectLabel: "Cluster A" } as const;
const ASK_START = { ...PAGE_START, subjectLabel: "Pod shop/checkout", starterPrompt: "  Check the pod  " };

function setup() {
  const activeCluster = { id: CLUSTER };
  const load = vi.fn(async () => "claude");
  const save = vi.fn(async () => {});
  const check = vi.fn(async () => ({ status: "ready", version: "2.1.0" }));
  const prepare = vi.fn(async () => WORKSPACE);
  const startTab = vi.fn(() => ({ id: "tab" }));
  const sendCommand = vi.fn<(...args: unknown[]) => Promise<void>>(async () => {});
  const invoke = vi.fn(async (channel: IpcChannel, ..._args: unknown[]) => {
    switch (channel) {
      case ipcChannels.getSelectedProvider:
        return load();
      case ipcChannels.setSelectedProvider:
        return save();
      case ipcChannels.checkProvider:
        return check();
      case ipcChannels.prepareWorkspace:
        return prepare();
      default:
        throw new Error(`Unexpected IPC channel: ${channel}`);
    }
  });
  const session = createClusterSession({
    invoke: invoke as IpcInvoke,
    terminal: { createTerminalTab: startTab, sendCommand },
    getActiveClusterId: () => activeCluster.id,
    shell: "posix",
  });

  return { session, invoke, load, save, check, prepare, startTab, sendCommand, activeCluster };
}

describe("cluster session", () => {
  it("shares the page's eager preparation and one launch guard with Ask", async () => {
    const { session, check, load, prepare, startTab, sendCommand } = setup();
    const sent = Promise.withResolvers<void>();
    const page = session.observeCluster(CLUSTER, { prepareWorkspace: true });
    const ask = session.observeCluster(CLUSTER);

    await Promise.all([page.restored, ask.restored]);
    await vi.waitFor(() => expect(session.getSnapshot().provider).toMatchObject({ workdir: WORKSPACE.workdir }));
    expect(load).toHaveBeenCalledOnce();
    expect(check).toHaveBeenCalledOnce();
    expect(prepare).toHaveBeenCalledOnce();

    sendCommand.mockReturnValueOnce(sent.promise);
    const starting = session.start(PAGE_START);

    expect(session.getSnapshot().launching).toBe(true);
    await expect(session.start(ASK_START)).resolves.toBe(false);
    expect(startTab).toHaveBeenCalledExactlyOnceWith({ title: "Claude Code · Cluster A" });
    expect(sendCommand).toHaveBeenNthCalledWith(
      1,
      'cd "/work/cluster-a/claude" && KUBECONFIG="$KUBECONFIG" PATH="$PATH" claude',
      { tabId: "tab", enter: true },
    );

    sent.resolve();
    await expect(starting).resolves.toBe(true);
    await expect(session.start(ASK_START)).resolves.toBe(true);
    expect(startTab).toHaveBeenLastCalledWith({ title: "Claude Code · Pod shop/checkout" });
    expect(sendCommand).toHaveBeenLastCalledWith(expect.stringContaining("claude -- 'Check the pod'"), {
      tabId: "tab",
      enter: true,
    });
    expect(prepare).toHaveBeenCalledOnce();
  });

  it("admits Ask before preparing and shares the pending preparation if the page opens", async () => {
    const { session, prepare, startTab, check } = setup();
    const ask = session.observeCluster(CLUSTER);
    const prepared = Promise.withResolvers<typeof WORKSPACE>();

    await ask.restored;
    await vi.waitFor(() => expect(session.getSnapshot().provider.status).toBe("ready"));
    await expect(session.start({ ...ASK_START, starterPrompt: " \t" })).resolves.toBe(false);
    expect(prepare).not.toHaveBeenCalled();

    prepare.mockReturnValueOnce(prepared.promise);
    const starting = session.start(ASK_START);
    const page = session.observeCluster(CLUSTER, { prepareWorkspace: true });

    ask.disconnect();
    await page.restored;
    await expect(session.start(PAGE_START)).resolves.toBe(false);
    expect(startTab).not.toHaveBeenCalled();
    expect(check).toHaveBeenCalledOnce();
    expect(prepare).toHaveBeenCalledOnce();

    prepared.resolve(WORKSPACE);
    await expect(starting).resolves.toBe(true);
    expect(session.getSnapshot().provider).toMatchObject({ status: "ready", workdir: WORKSPACE.workdir });
  });

  it("allows a choice after restoration fails and keeps it when saving fails", async () => {
    const { session, invoke, load, save } = setup();

    load.mockRejectedValueOnce(new Error("Cannot read selection"));
    save.mockRejectedValueOnce(new Error("Cannot save selection"));
    const page = session.observeCluster(CLUSTER, { prepareWorkspace: true });
    const ask = session.observeCluster(CLUSTER);

    await Promise.all([page.restored, ask.restored]);
    expect(session.getSnapshot()).toMatchObject({ providerId: undefined, provider: { status: "idle" } });
    expect(invoke).toHaveBeenCalledTimes(1);

    session.selectProvider(CLUSTER, "codex");
    await vi.waitFor(() => expect(session.getSnapshot().provider.status).toBe("ready"));
    expect(session.getSnapshot().providerId).toBe("codex");
    expect(invoke).toHaveBeenCalledWith(ipcChannels.setSelectedProvider, CLUSTER, "codex");
    await expect(session.start(PAGE_START)).resolves.toBe(false);
  });

  it("releases the launch guard after a failed Ask preparation so Start can retry", async () => {
    const { session, prepare, startTab } = setup();
    const ask = session.observeCluster(CLUSTER);

    await ask.restored;
    await vi.waitFor(() => expect(session.getSnapshot().provider.status).toBe("ready"));
    prepare.mockRejectedValueOnce(new Error("Workspace unavailable"));

    await expect(session.start(ASK_START)).rejects.toThrow("Workspace unavailable");
    expect(session.getSnapshot().launching).toBe(false);
    expect(startTab).not.toHaveBeenCalled();
    await expect(session.start(ASK_START)).resolves.toBe(true);
    expect(startTab).toHaveBeenCalledOnce();
  });

  it("does not open a terminal in a different cluster after a delayed preparation", async () => {
    const { session, prepare, startTab, activeCluster } = setup();
    const ask = session.observeCluster(CLUSTER);
    const prepared = Promise.withResolvers<typeof WORKSPACE>();

    await ask.restored;
    await vi.waitFor(() => expect(session.getSnapshot().provider.status).toBe("ready"));
    prepare.mockReturnValueOnce(prepared.promise);
    const starting = session.start(ASK_START);

    activeCluster.id = "cluster-b";
    prepared.resolve(WORKSPACE);
    await expect(starting).resolves.toBe(false);
    expect(startTab).not.toHaveBeenCalled();
    expect(session.getSnapshot().launching).toBe(false);
  });
});
