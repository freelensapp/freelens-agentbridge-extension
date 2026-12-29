// @vitest-environment jsdom

import { Renderer } from "@freelensapp/extensions";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AskAgentBridgeDialog } from "./ask-agentbridge-dialog";
import { askLaunch } from "./ask-agentbridge-flow";
import { askDialog } from "./ask-agentbridge-state";
import { askTarget } from "./ask-prompt";

const { invokeMock, launchMock } = vi.hoisted(() => ({
  invokeMock: vi.fn(),
  launchMock: vi.fn(),
}));

vi.mock("./ipc", () => ({ invoke: invokeMock }));
vi.mock("./launch-session", () => ({ launchProviderSession: launchMock }));

const POD_TARGET = askTarget({ kind: "Pod", object: { kind: "Pod", namespace: "shop", name: "checkout" } })!;
const OTHER_TARGET = askTarget({ kind: "Pod", object: { kind: "Pod", namespace: "shop", name: "payments" } })!;
const DEPLOYMENT_TARGET = askTarget({
  kind: "Deployment",
  object: { kind: "Deployment", namespace: "shop", name: "checkout" },
})!;
const EVENT_TARGET = askTarget({
  kind: "Event",
  object: { kind: "Pod", namespace: "shop", name: "checkout" },
  event: { reason: "BackOff", message: "Back-off restarting failed container" },
})!;

const POD_PROMPT =
  "Investigate Pod shop/checkout in the current cluster. Check its status, recent events, and container logs, then explain the likely cause and next steps.";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushPromises() {
  await act(async () => {
    for (let turn = 0; turn < 8; turn++) await Promise.resolve();
  });
}

async function openTarget(target = POD_TARGET) {
  await act(async () => {
    askDialog.open(target);
  });
  await flushPromises();
}

function mockReady(provider = "claude", version = "2.1.0", versions: Record<string, string> = {}) {
  invokeMock.mockImplementation((channel: string, ...args: unknown[]) => {
    if (channel === "get-selected-provider") return Promise.resolve(provider);
    if (channel === "set-selected-provider") return Promise.resolve(undefined);
    if (channel === "check-provider") {
      return Promise.resolve({ status: "ready", version: versions[String(args[0])] ?? version });
    }
    if (channel === "prepare-workspace") {
      return Promise.resolve({ workdir: `/work/cluster-a/${String(args[1])}`, seeded: false });
    }
    return Promise.reject(new Error(`unexpected channel ${channel}`));
  });
}

function renderDialog(navigate = vi.fn()) {
  render(<AskAgentBridgeDialog navigate={navigate} />);
  return navigate;
}

beforeEach(() => {
  vi.mocked(Renderer.Catalog.getActiveCluster).mockReturnValue({ id: "cluster-a" } as never);
  invokeMock.mockReset();
  launchMock.mockReset();
  launchMock.mockResolvedValue(undefined);
  askDialog.close();
  askLaunch.finish();
});

afterEach(() => {
  cleanup();
  askDialog.close();
  askLaunch.finish();
  vi.clearAllMocks();
  vi.mocked(Renderer.Catalog.getActiveCluster).mockReset();
});

describe("AskAgentBridgeDialog", () => {
  it("prefills the Pod prompt, keeps edits local, and resets to the default on reopen", async () => {
    mockReady();
    renderDialog();
    expect(screen.queryByRole("dialog")).toBeNull();

    await openTarget();

    const dialog = screen.getByRole("dialog", { name: "Ask AgentBridge" });
    expect(dialog).toBeDefined();
    expect(screen.getByText("About Pod shop/checkout")).toBeDefined();
    expect(screen.getByText("Claude Code v2.1.0")).toBeDefined();
    expect(dialog.querySelector("[data-svg='true']")).not.toBeNull();
    expect(dialog.querySelector("[data-material='terminal']")).toBeNull();

    const prompt = screen.getByLabelText<HTMLTextAreaElement>("Prompt");
    expect(prompt.value).toBe(POD_PROMPT);

    fireEvent.change(prompt, { target: { value: "My own investigation" } });
    expect(prompt.value).toBe("My own investigation");
    expect(askDialog.target?.defaultPrompt).toBe(POD_PROMPT);

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(askDialog.target).toBeUndefined();
    expect(invokeMock).not.toHaveBeenCalledWith("prepare-workspace", expect.anything(), expect.anything());
    expect(launchMock).not.toHaveBeenCalled();

    await openTarget();
    expect(screen.getByLabelText<HTMLTextAreaElement>("Prompt").value).toBe(POD_PROMPT);
  });

  it("closes on Escape without launching and resets the prompt on reopen", async () => {
    mockReady();
    renderDialog();
    await openTarget();
    await screen.findByText("Claude Code v2.1.0");

    fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "Discard me" } });
    fireEvent.keyDown(document.body, { key: "Escape", code: "Escape" });

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(askDialog.target).toBeUndefined();
    expect(launchMock).not.toHaveBeenCalled();
    expect(invokeMock).not.toHaveBeenCalledWith("prepare-workspace", expect.anything(), expect.anything());

    await openTarget();
    await screen.findByText("Claude Code v2.1.0");
    expect(screen.getByLabelText<HTMLTextAreaElement>("Prompt").value).toBe(POD_PROMPT);
  });

  it("disables Start for an empty or whitespace-only prompt", async () => {
    mockReady();
    renderDialog();
    await openTarget();
    await screen.findByText("Claude Code v2.1.0");

    const start = screen.getByRole<HTMLButtonElement>("button", { name: "Start" });
    expect(start.matches(":disabled")).toBe(false);

    fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "  \n\t " } });
    expect(start.matches(":disabled")).toBe(true);

    fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "Investigate" } });
    expect(start.matches(":disabled")).toBe(false);
  });

  it("shows the selected provider being checked and disables Start", async () => {
    const check = deferred<{ status: "ready"; version: string }>();
    invokeMock.mockImplementation((channel: string) => {
      if (channel === "get-selected-provider") return Promise.resolve("claude");
      if (channel === "check-provider") return check.promise;
      return Promise.reject(new Error(`unexpected channel ${channel}`));
    });
    renderDialog();

    await openTarget();

    expect(screen.getByText("Checking Claude Code…")).toBeDefined();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Start" }).matches(":disabled")).toBe(true);
    expect(screen.queryByRole("button", { name: "Open AgentBridge" })).toBeNull();
  });

  it("explains when no provider is selected and opens AgentBridge from the dialog", async () => {
    invokeMock.mockImplementation((channel: string) => {
      if (channel === "get-selected-provider") return Promise.resolve(null);
      return Promise.reject(new Error(`unexpected channel ${channel}`));
    });
    const navigate = renderDialog();

    await openTarget();

    expect(screen.getByText("No provider selected for this cluster")).toBeDefined();
    expect(screen.getByRole("group", { name: "Provider" })).toBeDefined();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Start" }).matches(":disabled")).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Open AgentBridge" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(askDialog.target).toBeUndefined();
    expect(navigate).toHaveBeenCalledOnce();
    expect(launchMock).not.toHaveBeenCalled();
  });

  it("lets an unselected cluster pick a provider in the dialog", async () => {
    invokeMock.mockImplementation((channel: string) => {
      if (channel === "get-selected-provider") return Promise.resolve(null);
      if (channel === "set-selected-provider") return Promise.resolve(undefined);
      if (channel === "check-provider") return Promise.resolve({ status: "ready", version: "2.7.0" });
      return Promise.reject(new Error(`unexpected channel ${channel}`));
    });
    renderDialog();
    await openTarget();

    const opencode = screen.getByRole<HTMLInputElement>("radio", { name: "OpenCode" });
    fireEvent.click(opencode);
    await flushPromises();

    expect(opencode.checked).toBe(true);
    expect(invokeMock).toHaveBeenCalledWith("set-selected-provider", "cluster-a", "opencode");
    expect(invokeMock).toHaveBeenCalledWith("check-provider", "opencode");
    await screen.findByText("OpenCode v2.7.0");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Start" }).matches(":disabled")).toBe(false);
  });

  it("switches provider in the dialog, keeps the prompt, and launches with the new provider", async () => {
    mockReady("claude", "2.1.0", { opencode: "2.7.0" });
    renderDialog();
    await openTarget();
    await screen.findByText("Claude Code v2.1.0");

    fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "  Check the pod  " } });
    const opencode = screen.getByRole<HTMLInputElement>("radio", { name: "OpenCode" });
    fireEvent.click(opencode);
    await flushPromises();

    expect(opencode.checked).toBe(true);
    expect(invokeMock).toHaveBeenCalledWith("set-selected-provider", "cluster-a", "opencode");
    expect(invokeMock).toHaveBeenCalledWith("check-provider", "opencode");
    await screen.findByText("OpenCode v2.7.0");
    expect(screen.getByLabelText<HTMLTextAreaElement>("Prompt").value).toBe("  Check the pod  ");

    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await flushPromises();

    expect(launchMock).toHaveBeenCalledTimes(1);
    expect(launchMock.mock.calls[0][1]).toEqual({
      workdir: "/work/cluster-a/opencode",
      providerId: "opencode",
      shell: "posix",
      title: "OpenCode · Pod shop/checkout",
      initialPrompt: "Check the pod",
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("ignores a provider check that finishes after switching to another provider", async () => {
    const claudeCheck = deferred<{ status: "ready"; version: string }>();
    const codexCheck = deferred<{ status: "ready"; version: string }>();
    invokeMock.mockImplementation((channel: string, ...args: unknown[]) => {
      if (channel === "get-selected-provider") return Promise.resolve("claude");
      if (channel === "set-selected-provider") return Promise.resolve(undefined);
      if (channel === "check-provider") {
        if (args[0] === "claude") return claudeCheck.promise;
        if (args[0] === "codex") return codexCheck.promise;
      }
      return Promise.reject(new Error(`unexpected channel ${channel}`));
    });
    renderDialog();
    await openTarget();

    expect(screen.getByText("Checking Claude Code…")).toBeDefined();
    fireEvent.click(screen.getByRole("radio", { name: "OpenAI Codex CLI" }));
    await flushPromises();
    expect(screen.getByText("Checking OpenAI Codex CLI…")).toBeDefined();

    await act(async () => {
      codexCheck.resolve({ status: "ready", version: "0.167.0" });
      await Promise.resolve();
    });
    await screen.findByText("OpenAI Codex CLI v0.167.0");

    await act(async () => {
      claudeCheck.resolve({ status: "ready", version: "2.1.0" });
      await Promise.resolve();
    });
    await flushPromises();

    expect(screen.getByText("OpenAI Codex CLI v0.167.0")).toBeDefined();
    expect(screen.queryByText("Claude Code v2.1.0")).toBeNull();
  });

  it("explains a missing provider CLI and keeps Start disabled", async () => {
    invokeMock.mockImplementation((channel: string) => {
      if (channel === "get-selected-provider") return Promise.resolve("claude");
      if (channel === "check-provider") return Promise.resolve({ status: "missing", error: "not found" });
      return Promise.reject(new Error(`unexpected channel ${channel}`));
    });
    renderDialog();

    await openTarget();

    expect(screen.getByText("Claude Code is not installed")).toBeDefined();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Start" }).matches(":disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Open AgentBridge" })).toBeDefined();
  });

  it("shows a failed or timed-out version check with its message and timeout hint", async () => {
    invokeMock.mockImplementation((channel: string) => {
      if (channel === "get-selected-provider") return Promise.resolve("claude");
      if (channel === "check-provider") {
        return Promise.resolve({ status: "error", error: "Version probe timed out after 5000 ms" });
      }
      return Promise.reject(new Error(`unexpected channel ${channel}`));
    });
    renderDialog();

    await openTarget();

    expect(screen.getByText("Claude Code did not answer its version check")).toBeDefined();
    expect(screen.getByText("Version probe timed out after 5000 ms")).toBeDefined();
    expect(screen.getByText("Version probe timeout")).toBeDefined();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Start" }).matches(":disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Open AgentBridge" })).toBeDefined();
  });

  it("shows an error when the provider check itself rejects", async () => {
    invokeMock.mockImplementation((channel: string) => {
      if (channel === "get-selected-provider") return Promise.resolve("claude");
      if (channel === "check-provider") return Promise.reject(new Error("IPC failed"));
      return Promise.reject(new Error(`unexpected channel ${channel}`));
    });
    renderDialog();

    await openTarget();

    expect(screen.getByText("Claude Code did not answer its version check")).toBeDefined();
    expect(screen.getByText("IPC failed")).toBeDefined();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Start" }).matches(":disabled")).toBe(true);
  });

  it("prepares the workspace and launches the trimmed prompt with a target-aware title", async () => {
    mockReady();
    renderDialog();
    await openTarget();
    await screen.findByText("Claude Code v2.1.0");

    fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "  Edited investigation  " } });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await flushPromises();

    expect(invokeMock).toHaveBeenCalledWith("prepare-workspace", "cluster-a", "claude");
    expect(launchMock).toHaveBeenCalledTimes(1);
    expect(launchMock.mock.calls[0][0]).toEqual({
      createTerminalTab: expect.any(Function),
      sendCommand: expect.any(Function),
    });
    expect(launchMock.mock.calls[0][1]).toEqual({
      workdir: "/work/cluster-a/claude",
      providerId: "claude",
      shell: "posix",
      title: "Claude Code · Pod shop/checkout",
      initialPrompt: "Edited investigation",
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(askDialog.target).toBeUndefined();
  });

  it("disables the prompt, Start, and Cancel while starting, and cannot launch twice", async () => {
    const launch = deferred<void>();
    launchMock.mockImplementation(() => launch.promise);
    mockReady();
    renderDialog();
    await openTarget();
    await screen.findByText("Claude Code v2.1.0");

    const start = screen.getByRole<HTMLButtonElement>("button", { name: "Start" });
    fireEvent.click(start);
    fireEvent.click(start);
    await flushPromises();

    expect(screen.getByText("Claude Code v2.1.0")).toBeDefined();
    expect(screen.getByLabelText<HTMLTextAreaElement>("Prompt").matches(":disabled")).toBe(true);
    expect(screen.getByRole("radio", { name: "OpenAI Codex CLI" }).matches(":disabled")).toBe(true);
    expect(start.matches(":disabled")).toBe(true);
    expect(start.getAttribute("data-waiting")).toBe("true");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Cancel" }).matches(":disabled")).toBe(true);

    await act(async () => {
      launch.resolve();
      await Promise.resolve();
    });
    await flushPromises();

    expect(launchMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps the prompt and shows an inline error when workspace preparation fails", async () => {
    invokeMock.mockImplementation((channel: string) => {
      if (channel === "get-selected-provider") return Promise.resolve("claude");
      if (channel === "check-provider") return Promise.resolve({ status: "ready", version: "2.1.0" });
      if (channel === "prepare-workspace") return Promise.reject(new Error("EACCES: workspace"));
      return Promise.reject(new Error(`unexpected channel ${channel}`));
    });
    renderDialog();
    await openTarget();
    await screen.findByText("Claude Code v2.1.0");

    fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "Custom prompt" } });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await flushPromises();

    expect(screen.getByRole("alert").textContent).toContain("EACCES: workspace");
    expect(screen.getByLabelText<HTMLTextAreaElement>("Prompt").value).toBe("Custom prompt");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Start" }).matches(":disabled")).toBe(false);
    expect(launchMock).not.toHaveBeenCalled();
  });

  it("keeps the prompt and shows an inline error when the terminal launch fails", async () => {
    launchMock.mockRejectedValue(new Error("no terminal"));
    mockReady();
    renderDialog();
    await openTarget();
    await screen.findByText("Claude Code v2.1.0");

    fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "Custom prompt" } });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await flushPromises();

    expect(screen.getByRole("alert").textContent).toContain("no terminal");
    expect(screen.getByLabelText<HTMLTextAreaElement>("Prompt").value).toBe("Custom prompt");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Start" }).matches(":disabled")).toBe(false);
  });

  it("reports a failure as a notification when the dialog closes while launching, without launching twice", async () => {
    const launch = deferred<void>();
    launchMock.mockImplementation(() => launch.promise);
    mockReady();
    renderDialog();
    await openTarget();
    await screen.findByText("Claude Code v2.1.0");

    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await flushPromises();
    expect(launchMock).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document.body, { key: "Escape", code: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();

    await act(async () => {
      launch.reject(new Error("no terminal"));
      await Promise.resolve();
    });
    await flushPromises();

    expect(Renderer.Component.Notifications.error).toHaveBeenCalledWith(
      "Could not start the Claude Code session: no terminal",
    );
    expect(launchMock).toHaveBeenCalledTimes(1);
  });

  it("cannot start a second launch when reopened while the first is still in flight", async () => {
    const launch = deferred<void>();
    launchMock.mockImplementation(() => launch.promise);
    mockReady();
    renderDialog();
    await openTarget(POD_TARGET);
    await screen.findByText("Claude Code v2.1.0");

    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await flushPromises();
    expect(launchMock).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document.body, { key: "Escape", code: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();

    await openTarget(OTHER_TARGET);
    await screen.findByText("Claude Code v2.1.0");

    const start = screen.getByRole<HTMLButtonElement>("button", { name: "Start" });
    expect(start.matches(":disabled")).toBe(true);
    expect(start.getAttribute("data-waiting")).toBe("true");
    expect(screen.getByLabelText<HTMLTextAreaElement>("Prompt").matches(":disabled")).toBe(true);

    fireEvent.click(start);
    expect(launchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      launch.resolve();
      await Promise.resolve();
    });
    await flushPromises();

    expect(screen.getByRole("dialog", { name: "Ask AgentBridge" })).toBeDefined();
    expect(screen.getByText("About Pod shop/payments")).toBeDefined();
    expect(launchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Start" }).matches(":disabled")).toBe(false);
  });

  it("starts Deployment and Event targets through the same launch flow", async () => {
    mockReady();
    renderDialog();

    await openTarget(DEPLOYMENT_TARGET);
    await screen.findByText("Claude Code v2.1.0");
    expect(screen.getByText("About Deployment shop/checkout")).toBeDefined();
    expect(screen.getByLabelText<HTMLTextAreaElement>("Prompt").value).toBe(DEPLOYMENT_TARGET.defaultPrompt);

    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await flushPromises();

    expect(launchMock).toHaveBeenCalledTimes(1);
    expect(launchMock.mock.calls[0][1]).toMatchObject({
      title: "Claude Code · Deployment shop/checkout",
      initialPrompt: DEPLOYMENT_TARGET.defaultPrompt,
    });

    launchMock.mockClear();
    await openTarget(EVENT_TARGET);
    await screen.findByText("Claude Code v2.1.0");
    expect(screen.getByText("About Pod shop/checkout")).toBeDefined();
    expect(screen.getByLabelText<HTMLTextAreaElement>("Prompt").value).toBe(EVENT_TARGET.defaultPrompt);

    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await flushPromises();

    expect(launchMock).toHaveBeenCalledTimes(1);
    expect(launchMock.mock.calls[0][1]).toMatchObject({
      title: "Claude Code · Pod shop/checkout",
      initialPrompt: EVENT_TARGET.defaultPrompt,
    });
  });

  it("ignores stale provider checks after the dialog target changes", async () => {
    const staleSelection = deferred<string | null>();
    let selectionCalls = 0;
    invokeMock.mockImplementation((channel: string) => {
      if (channel === "get-selected-provider") {
        selectionCalls++;
        return selectionCalls === 1 ? staleSelection.promise : Promise.resolve("codex");
      }
      if (channel === "check-provider") return Promise.resolve({ status: "ready", version: "9.9.9" });
      return Promise.reject(new Error(`unexpected channel ${channel}`));
    });
    renderDialog();

    await openTarget(POD_TARGET);
    await openTarget(OTHER_TARGET);
    await screen.findByText("OpenAI Codex CLI v9.9.9");

    await act(async () => {
      staleSelection.resolve("claude");
      await Promise.resolve();
    });
    await flushPromises();

    expect(screen.getByText("OpenAI Codex CLI v9.9.9")).toBeDefined();
    expect(screen.queryByText("Claude Code v2.1.0")).toBeNull();
    expect(invokeMock.mock.calls.filter(([channel]) => channel === "check-provider")).toHaveLength(1);
  });
});
