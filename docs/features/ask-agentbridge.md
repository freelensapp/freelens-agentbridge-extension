# Ask AgentBridge

Ask AgentBridge starts a session from the resource you are already looking at.
It does not add a new kind of session: it opens the same provider session as
**Open session** on the AgentBridge page, with an editable starter prompt about
a Pod, Deployment, or Event as the CLI's first message, and lets you switch the
cluster's provider before starting.

![Demo: Ask AgentBridge on a crashing Pod in Freelens; the dialog switches provider and edits the prompt, then an OpenCode session diagnoses the missing DATABASE_URL](../images/ask-agentbridge-demo.gif)

[Watch the 30-second captioned video](../videos/ask-agentbridge-social.mp4) ·
[clean version](../videos/ask-agentbridge-social-clean.mp4).

## Where it appears

**Ask AgentBridge** is a resource action, not a dock tab:

- Pods, Deployments, and Events show it in their row menu and in their details
  toolbar.
- The item uses AgentBridge's marketplace icon, two linked arcs around a spark
  on a teal rounded square, and the title **Ask AgentBridge**. The same icon is
  the cluster page's sidebar icon and the dialog header icon. In a details
  toolbar the icon is interactive and carries the **Ask AgentBridge** tooltip.
- An Event only shows the item when its involved object has a non-empty kind and
  name and its message is not blank. Without those there is nothing useful to
  ask about, so the item renders nothing.
- Pods and Deployments always have an identity; no live state, manifest, events,
  or logs are read for the prompt. The agent fetches current state in the
  session.

![The Ask AgentBridge item in a Pod's row menu](../images/ask-agentbridge-menu.png)

Choosing the item opens a modal **Ask AgentBridge** dialog over the current
page. It shows:

- the target, as `About Pod shop/checkout`, `About Deployment shop/checkout`, or
  the Event's involved object;
- a provider switcher for all five providers, showing the cluster's selected
  provider and its readiness;
- an editable **Prompt** field with the starter prompt;
- **Cancel**, **Start**, and, when the provider cannot start a session,
  **Open AgentBridge**.

Choosing another provider in the dialog saves it for the cluster, the same as
the switcher on the AgentBridge page, and checks its readiness in place. The
prompt edit is kept when switching providers. While a launch is in flight the
provider switcher is disabled.

The starter prompt is never saved. Editing it does not change the default;
closing the dialog discards the edit, and reopening it starts from the default
again.

![The Ask AgentBridge dialog with the provider switcher, OpenCode readiness, and editable starter prompt](../images/ask-agentbridge-dialog.png)

## Default prompts

Pod and Deployment prompts contain only the object's identity. `{namespace}`
is omitted together with its `/` separator for a cluster-scoped object.

**Pod**

```text
Investigate Pod {namespace}/{name} in the current cluster. Check its status, recent events, and container logs, then explain the likely cause and next steps.
```

**Deployment**

```text
Investigate Deployment {namespace}/{name} in the current cluster. Check its rollout status, ReplicaSets, Pods, and recent events, then explain any problems and next steps.
```

**Event**

The subject is the Event's involved object. `{involved}` is its kind and
qualified name, `{reason}` is omitted with its separator when the Event has no
reason, and `{message}` is the Event's message with its existing newlines kept.

```text
Investigate {involved}. A recent event reported {reason}: {message}. Check the object's current state and recent events, then explain what happened and what to do next.
```

With an empty reason, the second sentence reads
`A recent event reported: {message}.`

## Examples

### Diagnose a crashing Pod

Choose **Ask AgentBridge** from a Pod's row menu or details toolbar, switch to
OpenCode if needed, and edit the prompt to:

```text
Why is Pod shop-demo/checkout-545c4dd787-clkxr failing? Check its events and container logs, then suggest a fix.
```

The agent runs read-only `kubectl` commands, reads events and logs, and
explains the cause and suggested fix without changing the cluster. The
[recorded demo](../videos/ask-agentbridge-social.mp4) shows this flow with a
synthetic Pod whose container exits because `DATABASE_URL` is unset.

![The OpenCode session opened by Ask AgentBridge, diagnosing the crash-looping checkout Pod](../images/ask-agentbridge-session.png)

### Check a Deployment rollout

From a Deployment's row menu or details toolbar, choose **Ask AgentBridge** and
adjust the starter prompt, for example:

```text
Did the latest rollout of Deployment shop-demo/checkout degrade? Compare ReplicaSets, Pods, and recent events, then explain what to check next.
```

### Understand a warning Event

From an Event's row menu or details toolbar, choose **Ask AgentBridge**. The
prompt names the involved object and quotes the Event's reason and message:

```text
Investigate Pod shop-demo/checkout-545c4dd787-clkxr. A recent event reported BackOff: Back-off restarting failed container checkout in pod checkout-545c4dd787-clkxr. Check the object's current state and recent events, then explain what happened and what to do next.
```

Every prompt is editable before **Start**. Switching provider in the dialog
keeps the edited prompt, and closing the dialog discards it.

## Dialog states

| State                            | Provider line                                          | Start                                     | Exit                                                             |
| -------------------------------- | ------------------------------------------------------ | ----------------------------------------- | ---------------------------------------------------------------- |
| Checking the selected provider   | `Checking Claude Code…`                                | Disabled                                  | **Cancel**                                                       |
| No provider selected             | `No provider selected for this cluster`                | Disabled                                  | **Cancel** or **Open AgentBridge**                               |
| Provider CLI missing             | `Claude Code is not installed`                         | Disabled                                  | **Cancel** or **Open AgentBridge**                               |
| Version check error or timeout   | `Claude Code did not answer its version check` and the error | Disabled                              | **Cancel** or **Open AgentBridge**                               |
| Ready                            | `Claude Code v<version>`                               | Enabled unless the trimmed prompt is empty | **Cancel** or **Start**                                          |
| Starting                         | Provider line stays visible                            | Waiting, disabled                         | Closes on success; inline error on failure                       |

**Open AgentBridge** closes the dialog and navigates to the cluster's
AgentBridge page for the workspace explorer, retrying the version check, and
the installation guide. The dialog switches between the supported providers
and checks them in place, but it never installs a provider CLI.

When the provider is ready, **Start** prepares its workspace and launches a
fresh session in a new terminal tab titled
`<provider name> · <subject label>`, for example
`Claude Code · Pod shop/checkout` or `Codex · Deployment shop/checkout`. It
passes the trimmed edited prompt as the CLI's initial prompt. On success the
dialog closes and the host selects the new terminal tab.

If workspace preparation or the terminal launch fails while the dialog is open,
the dialog shows the error inline, re-enables **Start**, and preserves the
edited prompt. The host's command send resolves when the shell is ready or,
after its 10-second wait, when the command is queued in the terminal API for
the shell's first ready. A cluster's first terminal may spend that time
downloading its version-matched kubectl; the queued launch command still runs
once the shell starts, so a slow shell preparation is not reported as a launch
failure. While **Start** is in flight, the provider switcher, prompt field,
**Start**, and **Cancel** are disabled, and reopening the dialog does not clear
that busy guard. Closing the dialog through the host (Escape, a click outside,
or navigation) does not cancel a launch already in flight; a failure that
arrives after the dialog is gone becomes a host error notification. A second
launch cannot start until the first launch settles.

## Launching with an initial prompt

The session uses the same provider check, workspace preparation, terminal tab,
and inherited `KUBECONFIG` as **Open session** on the AgentBridge page. The
provider registry declares how each CLI receives an interactive initial prompt:

| Provider             | Invocation                           |
| -------------------- | ------------------------------------ |
| OpenCode             | `opencode --prompt=<prompt>`         |
| Claude Code          | `claude -- <prompt>`                 |
| GitHub Copilot CLI   | `copilot -i=<prompt>`                |
| OpenAI Codex CLI     | `codex <existing flags> -- <prompt>` |
| Pi                   | `pi -- <prompt>`                     |

The shapes were checked against OpenCode 2.6.7, Claude Code 2.1.358, GitHub
Copilot CLI 1.0.129, OpenAI Codex CLI 0.167.0, and Pi 1.5.0, and each provider
was launched through the dialog in Freelens dev with a prompt beginning with
`-`. OpenCode and Copilot CLI parse a separated flag value that starts with `-`
as another option, so their flag and value are joined with `=`. Claude Code,
Codex CLI, and Pi take a positional prompt after `--`.

The prompt is quoted as one shell literal:

- **POSIX shell:** single-quoted, with each `'` written as `'\''`.
- **Windows PowerShell:** single-quoted, with each single quote — ASCII `'` and
  the typographic quotes U+2018–U+201B — written as `''`.

The quotes keep spaces, double and single quotes, `$`, backticks, `!`, `;`,
`&`, `|`, newlines, and a leading `-` inside the one prompt argument; prompt
text cannot break out of its argument or alter the command. Existing quoting of
the workspace path is unchanged.

Because the prompt travels as a command-line argument, it is visible in the
terminal, in process arguments, and in shell history. An Event's message can
contain sensitive text; the user sees and can edit it before pressing **Start**.
AgentBridge never stores the prompt or keeps prompt history.

## Implementation

- `src/renderer/ask-prompt.ts` holds the React-free target and prompt wording
  for Pods, Deployments, and Events.
- `src/renderer/ask-agentbridge-menu.tsx` adapts the host's Pod, Deployment, and
  Event models into targets and renders the menu item.
- `src/renderer/agentbridge-icon.tsx` holds the marketplace icon mark and wraps
  the host `Icon` with it; the sidebar, resource action, and dialog header share
  it.
- `src/renderer/ask-agentbridge-state.ts` holds the module-level observable
  target shared by the resource menu items and the cluster-frame dialog.
- `src/renderer/ask-agentbridge-flow.ts` holds the React-free provider check,
  provider save, and launch workflows, plus the module-level in-flight launch
  guard shared by dialog instances.
- `src/renderer/ask-agentbridge-dialog.tsx` and its CSS module render the host
  `Dialog`, the shared `ProviderSwitcher`, the selected provider's check through
  the existing IPC channels, and the existing launch preparation and terminal
  launch.
- `src/renderer/index.tsx` registers the three resource menu items and the
  cluster-frame dialog, each inside the extension's error boundary.
- `src/common/agentbridge-providers.ts` declares each provider's
  `initialPrompt` shape; `src/renderer/get-launch-command.ts` and
  `src/renderer/launch-session.ts` append and quote it. `renderer-launch.ts`
  forwards the host's command send, which delivers or queues the launch command
  until the terminal shell is ready.

The feature adds no main-process handler, IPC channel, persistence, or host
version requirement. It uses the resource menu registrations, a cluster-frame
component, and the host's `Dialog`, all available at the extension's Freelens
`^2.0.0` floor.

## Known limitations

- Only Pods, Deployments, and Events have the action; custom resources, other
  built-in kinds, and multi-object selections do not.
- Prompts are not saved, recalled, or shared between dialogs.
- The prompt is part of the shell command, so it can appear in process arguments
  and shell history, and an Event's message may contain sensitive text.
- AgentBridge does not observe the session after launch: there are no
  notifications, status indicators, or transcripts for Ask sessions; the
  terminal remains the interface.
- The feature depends on each provider CLI's initial-prompt argument. A CLI
  version that changes or lacks that argument needs a provider registry update.
- A cluster's first terminal may download Freelens' version-matched kubectl
  before the shell starts; the launch command waits in the terminal API and
  runs when the shell is ready. Set the cluster's **Path to kubectl binary** or
  turn off **Download kubectl binaries** in Freelens preferences to avoid the
  download.
