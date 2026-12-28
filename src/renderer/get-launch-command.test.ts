import { describe, expect, it } from "vitest";
import { type AgentBridgeProvider, agentBridgeProviders } from "../common/agentbridge-providers";
import { buildLaunchCommand, getLaunchCommand } from "./get-launch-command";

describe("getLaunchCommand", () => {
  it("uses each provider executable on a POSIX shell without expanding workspace literals", () => {
    const workdir = '/tmp/$USER/`touch`/$(echo pwn)/"quote"/slash\\dir';

    for (const provider of agentBridgeProviders) {
      expect(getLaunchCommand(workdir, provider.id, "posix")).toBe(
        'cd "/tmp/\\$USER/\\`touch\\`/\\$(echo pwn)/\\"quote\\"/slash\\\\dir" && KUBECONFIG="$KUBECONFIG" PATH="$PATH" ' +
          [provider.executable, ...provider.launchArgs].join(" "),
      );
    }
  });

  // Spelled out rather than derived from the registry: these flags are the only
  // thing standing between a Codex session and a read-only, network-less sandbox
  // in which kubectl cannot reach the cluster, and a joined-from-the-registry
  // assertion would follow them wherever they drifted.
  it("starts Codex with a writable, networked sandbox on POSIX and on Windows", () => {
    const codexFlags =
      "codex --sandbox workspace-write --ask-for-approval on-request -c sandbox_workspace_write.network_access=true";

    expect(getLaunchCommand("/tmp/session", "codex", "posix")).toBe(
      `cd "/tmp/session" && KUBECONFIG="$KUBECONFIG" PATH="$PATH" ${codexFlags}`,
    );
    expect(getLaunchCommand("C:\\sessions\\prod", "codex", "windows").endsWith(codexFlags)).toBe(true);
  });

  it("keeps Windows PowerShell workspace paths literal", () => {
    const command = getLaunchCommand("C:\\Users\\$name\\`temp\\cluster-*", "opencode", "windows");

    expect(command).toBe(
      'Set-Location -LiteralPath "C:\\Users\\`$name\\``temp\\cluster-*" -ErrorAction Stop ; $fullPath = $env:Path ; Remove-Item Env:Path -ErrorAction SilentlyContinue ; [Environment]::SetEnvironmentVariable("Path", $fullPath, "Process") ; opencode',
    );
  });

  it("appends trusted static launch arguments", () => {
    const provider: AgentBridgeProvider = {
      id: "test",
      name: "Test",
      executable: "test-cli",
      versionArgs: [],
      docsUrl: "https://example.com",
      launchArgs: ["--continue"],
      editors: [],
      artifactSources: [],
      resetPaths: [],
    };

    expect(buildLaunchCommand("/tmp/session", provider, "posix")).toBe(
      'cd "/tmp/session" && KUBECONFIG="$KUBECONFIG" PATH="$PATH" test-cli --continue',
    );
  });

  it("quotes an initial prompt as one literal argument for every provider on POSIX and Windows", () => {
    const prompt = `- investigate "Pod" 'shop/checkout' ‘smart’ ‚low‛\n$HOME \`id\` ! ; & |\nnext line`;
    const posixLiteral = `'- investigate "Pod" '\\''shop/checkout'\\'' ‘smart’ ‚low‛\n$HOME \`id\` ! ; & |\nnext line'`;
    const windowsLiteral = `'- investigate "Pod" ''shop/checkout'' ‘‘smart’’ ‚‚low‛‛\n$HOME \`id\` ! ; & |\nnext line'`;
    const posixPrefix = 'cd "/w" && KUBECONFIG="$KUBECONFIG" PATH="$PATH" ';
    const windowsPrefix =
      'Set-Location -LiteralPath "C:\\sessions\\prod" -ErrorAction Stop ; $fullPath = $env:Path ; Remove-Item Env:Path -ErrorAction SilentlyContinue ; [Environment]::SetEnvironmentVariable("Path", $fullPath, "Process") ; ';
    const expected = {
      opencode: {
        posix: `opencode --prompt=${posixLiteral}`,
        windows: `opencode --prompt=${windowsLiteral}`,
      },
      claude: {
        posix: `claude -- ${posixLiteral}`,
        windows: `claude -- ${windowsLiteral}`,
      },
      copilot: {
        posix: `copilot -i=${posixLiteral}`,
        windows: `copilot -i=${windowsLiteral}`,
      },
      codex: {
        posix: `codex --sandbox workspace-write --ask-for-approval on-request -c sandbox_workspace_write.network_access=true -- ${posixLiteral}`,
        windows: `codex --sandbox workspace-write --ask-for-approval on-request -c sandbox_workspace_write.network_access=true -- ${windowsLiteral}`,
      },
      pi: {
        posix: `pi -- ${posixLiteral}`,
        windows: `pi -- ${windowsLiteral}`,
      },
    } as const;

    for (const provider of agentBridgeProviders) {
      expect(getLaunchCommand("/w", provider.id, "posix", prompt), provider.id).toBe(
        `${posixPrefix}${expected[provider.id].posix}`,
      );
      expect(getLaunchCommand("C:\\sessions\\prod", provider.id, "windows", prompt), provider.id).toBe(
        `${windowsPrefix}${expected[provider.id].windows}`,
      );
    }
  });
});
