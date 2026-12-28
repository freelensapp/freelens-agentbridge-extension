import { getAgentBridgeProvider } from "../common/agentbridge-providers";

import type { AgentBridgeProvider } from "../common/agentbridge-providers";

type LaunchCommandBuilder = (workdir: string, command: string) => string;

function quoteWindowsDoubleQuotedLiteral(value: string): string {
  return value.replace(/[`"$]/g, "`$&");
}

function quotePosixDoubleQuotedLiteral(value: string): string {
  return value.replace(/["\\$`]/g, "\\$&");
}

// A single-quoted POSIX literal expands nothing; a single quote inside it is
// written by ending the literal, inserting an escaped quote, and reopening it.
function quotePosixSingleQuotedLiteral(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

// A single-quoted PowerShell literal expands nothing; a single quote inside it
// is escaped by doubling it. PowerShell also treats the typographic single
// quotes U+2018–U+201B as string delimiters, so those are doubled as well.
function quoteWindowsSingleQuotedLiteral(value: string): string {
  return `'${value.replace(/['\u2018-\u201B]/g, "$&$&")}'`;
}

function getWindowsLaunchCommand(workdir: string, command: string): string {
  return `Set-Location -LiteralPath "${quoteWindowsDoubleQuotedLiteral(workdir)}" -ErrorAction Stop ; $fullPath = $env:Path ; Remove-Item Env:Path -ErrorAction SilentlyContinue ; [Environment]::SetEnvironmentVariable("Path", $fullPath, "Process") ; ${command}`;
}

function getPosixLaunchCommand(workdir: string, command: string): string {
  return `cd "${quotePosixDoubleQuotedLiteral(workdir)}" && KUBECONFIG="$KUBECONFIG" PATH="$PATH" ${command}`;
}

// The shell Freelens opens in its terminal: PowerShell on Windows, a POSIX shell
// everywhere else. The renderer has no `process.platform`; the page reads
// `Common.App.isWindows`.
export type LaunchShell = "posix" | "windows";

const launchCommandBuilders: Record<LaunchShell, LaunchCommandBuilder> = {
  posix: getPosixLaunchCommand,
  windows: getWindowsLaunchCommand,
};

function formatInitialPrompt(
  provider: AgentBridgeProvider,
  initialPrompt: string | undefined,
  shell: LaunchShell,
): string | undefined {
  const shape = provider.initialPrompt;

  if (!shape || initialPrompt === undefined) return undefined;

  const quoted =
    shell === "posix" ? quotePosixSingleQuotedLiteral(initialPrompt) : quoteWindowsSingleQuotedLiteral(initialPrompt);

  if (shape.kind === "positional") return `${shape.separator} ${quoted}`;

  return shape.form === "joined" ? `${shape.flag}=${quoted}` : `${shape.flag} ${quoted}`;
}

// Builds the shell command that boots the provider CLI in its workspace with an
// inherited KUBECONFIG/PATH. The session is plain interactive — the user drives
// it, including running the bundled cluster-map command themselves. An optional
// starter prompt is appended as a single literal argument in the provider's
// declared shape so it is the CLI's first message.
export function buildLaunchCommand(
  workdir: string,
  provider: AgentBridgeProvider,
  shell: LaunchShell,
  initialPrompt?: string,
): string {
  const parts = [provider.executable, ...provider.launchArgs];
  const promptArgument = formatInitialPrompt(provider, initialPrompt, shell);

  if (promptArgument !== undefined) parts.push(promptArgument);

  return launchCommandBuilders[shell](workdir, parts.join(" "));
}

export function getLaunchCommand(
  workdir: string,
  providerId: string,
  shell: LaunchShell,
  initialPrompt?: string,
): string {
  return buildLaunchCommand(workdir, getAgentBridgeProvider(providerId), shell, initialPrompt);
}
