# Design: Ask AgentBridge from a resource

- **Backlog:** [item 2a](../backlog.md#2-context-aware-entry-points-ui)
- **Date:** 2026-12-28
- **Status:** implemented
- **Scope:** Pods, Deployments, and Events only

## 1. Problem and goal

Today AgentBridge can start a session only from its own page. To investigate a
Pod, Deployment, or Event, the user has to remember its name and namespace, go
to the AgentBridge page, open a session, and retype the starter prompt in the
terminal. There is no path from a Freelens resource to the agent.

The goal is an **Ask AgentBridge** action in a resource's menu that opens a
small prompt dialog. The dialog starts with an editable prompt about that
resource, and **Start** opens a normal AgentBridge session in a new terminal
tab with the edited prompt as the provider CLI's initial prompt.

The feature is a convenience around the existing session launch. It adds no
main-process capability, no new persistence, no new provider integration, and
no dock tab. Freelens 2.3's `dockTabs` API is not needed.

## 2. Decisions

Decisions taken during the design interview:

| #   | Question                              | Decision                                                                                                                              |
| --- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | What happens on **Ask AgentBridge**?  | Open a dialog with an editable starter prompt and a **Start** button; no session starts until the user presses **Start**                 |
| 2   | Which resources get the action?       | Pods, Deployments, and Events                                                                                                          |
| 3   | What do Pod and Deployment prompts say? | Only the object's identity: kind, namespace, and name; the agent queries live state itself                                           |
| 4   | New session or continue one?          | Always a fresh session in a new terminal tab                                                                                          |
| 5   | When the provider is not ready?       | Show its status in the dialog, disable **Start**, let the user switch provider in place, and offer **Open AgentBridge** for the page's installation guide and retry |
| 6   | What does an Event refer to?          | Its involved object; the default prompt also contains the event's reason and message                                                  |
| 7   | Default prompt per kind?              | Yes: one default for Pod, one for Deployment, and one for Event                                                                        |
| 8   | What happens to edited prompts?       | Nothing is saved; every dialog opens with the default prompt again and closing discards edits                                          |
| 9   | Can the dialog change provider?       | Yes: a provider switcher saves the cluster's choice and checks it in place while keeping the prompt                                     |
| 10  | What icon does the action use?        | AgentBridge's AI spark-in-a-speech-bubble mark, not the terminal glyph                                                                 |

### Consequences worth recording

- **The terminal remains the session.** Starting from the dialog uses the same
  provider check, workspace preparation, terminal tab, and inherited
  `KUBECONFIG` as **Open session** on the page. Closing the terminal tab ends
  the session, as before.
- **Provider selection is shared.** The dialog switches the cluster's provider
  in place and saves it through the same selection store as the AgentBridge
  page. It never installs a CLI; **Open AgentBridge** still reaches the page's
  workspace explorer, retry check, and installation guide.
- **Events are the one exception to identity-only prompts.** An Event's own
  name is usually generated, while its reason and message and the object it
  points at are the useful clues. The prompt remains editable, so the user can
  remove anything before starting.
- **No persistence.** There is no prompt history, saved draft, or per-resource
  memory. The prompt exists only in the dialog and in the shell command that
  launches the session.
- **No host-version gate.** The feature uses resource menu items, a cluster
  frame component, and the host's `Dialog`, all available in the extension's
  current Freelens `^2.0.0` floor. No dependency bump is required.

### Out of scope

Other built-in kinds · custom resources · multi-object selections · installing
a provider CLI from the dialog · prompt history or per-object saved prompts ·
session status, notifications, or transcripts · continuing an earlier session ·
dock tabs · changes to the main process or IPC contract.

## 3. User flow

1. The user opens the action menu of a Pod, Deployment, or Event, either from
   its row or from its details toolbar. Both show the same **Ask AgentBridge**
   item.
2. Choosing it opens a modal **Ask AgentBridge** dialog over the current page.
   It shows:
   - the target, for example `About Pod shop/checkout`;
   - a provider switcher for all five providers, showing the cluster's selected
     provider and its readiness;
   - a labeled, editable multiline prompt containing the default for the
     target;
   - **Cancel** and **Start** buttons, plus **Open AgentBridge** when the
     provider cannot start a session.
3. The user leaves the default prompt as it is or edits it, then presses
   **Start**.
4. **Start** prepares the provider's workspace and opens a new terminal tab
   running the provider CLI in that workspace with the edited prompt as its
   initial prompt. When launching succeeds, the dialog closes and the terminal
   tab is selected by the host.
5. If launching fails, the dialog stays open with the user's prompt intact and
   shows the error; **Start** can be pressed again.
6. **Cancel**, Escape, or the host's dialog close discards the prompt and opens
   nothing. Opening the dialog again recovers the default prompt for the
   target.

### 3.1 Prompt defaults

The Pod and Deployment defaults use only the object's identity:
`{namespace}/{name}`, or `{name}` for a cluster-scoped object.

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
qualified name; `{reason}` is omitted with its separator when the Event has no
reason.

```text
Investigate {involved}. A recent event reported {reason}: {message}. Check the object's current state and recent events, then explain what happened and what to do next.
```

With an empty reason, the second sentence reads `A recent event reported:
{message}.`

The prompt starts as one paragraph. Newlines the Event's message already
contains are kept.

### 3.2 Dialog states

| State                         | Provider line                                                         | Start                                      | Exit                                                          |
| ----------------------------- | --------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------- |
| Checking selected provider    | `Checking Claude Code…`                                               | Disabled                                   | **Cancel**                                                     |
| No provider selected          | `No provider selected for this cluster`                               | Disabled                                   | **Cancel** or **Open AgentBridge**                             |
| Provider CLI missing          | `Claude Code is not installed`                                         | Disabled                                   | **Cancel** or **Open AgentBridge**                             |
| Provider check error or timeout | `Claude Code did not answer its version check` plus the error message | Disabled                                | **Cancel** or **Open AgentBridge**                             |
| Ready                         | `Claude Code v<version>`                                              | Enabled unless the trimmed prompt is empty | **Cancel** or **Start**                                        |
| Starting                      | Provider line stays visible                                            | Waiting, disabled                          | Dialog closes on success; inline error on failure              |

Choosing another provider in the dialog saves it for the cluster, the same as
the switcher on the AgentBridge page, and checks its readiness in place; the
prompt edit is kept. **Open AgentBridge** closes the dialog and navigates to
the cluster's AgentBridge page for the workspace explorer, retrying the check,
or the installation guide. The dialog never installs a provider CLI.

While **Start** is in progress, the provider switcher, prompt field, **Start**,
and **Cancel** are disabled. Closing the dialog through the host (Escape or a
click outside) does not cancel a launch already in flight. If such a launch
fails after the dialog is gone, a host error notification reports it; a second
launch cannot start.

## 4. Domain language

Two terms are added to `GLOSSARY.md`:

- **Ask AgentBridge** — the resource action that opens the starter-prompt
  dialog for a Pod, Deployment, or Event.
- **Starter prompt** — the editable text precomposed for an Ask AgentBridge
  target; it is the first message of the session the user starts. This replaces
  the informal "precompiled prompt", which sounds like compiled code, and
  "question", which is a different concept in the AI extension.

The dialog remains part of the session launch, not a new kind of session. A
**session** is still one launch of a provider CLI in a workspace, inside a
Freelens terminal tab.

## 5. Design

### 5.1 Resource targets and prompt construction

A React-free module, `src/renderer/ask-prompt.ts`, owns all text and target
formatting so the behaviour is tested without a DOM or host components.

```ts
export interface AskSubject {
  kind: "Pod" | "Deployment" | "Event";
  // The object itself for Pod and Deployment; the involved object for Event.
  object: { kind: string; namespace?: string; name: string };
  event?: { reason?: string; message: string };
}

export interface AskTarget {
  /** "Pod shop/checkout", "Deployment shop/checkout", or the involved kind for an Event. */
  readonly subjectLabel: string;
  readonly defaultPrompt: string;
}

export function askTarget(subject: AskSubject): AskTarget | undefined;
```

- `askTarget` returns `undefined` for an empty object kind/name or an Event
  without a message; it treats an absent namespace as cluster-scoped and omits
  the `/` separator.
- Menu adapters in `src/renderer/ask-agentbridge-menu.tsx` build an `AskSubject`
  from the host's model:
  - `Pod` and `Deployment`: `object.kind`, `metadata.namespace`, `metadata.name`.
  - `KubeEvent`: its `involvedObject` and `reason`/`message`. An Event without
    an involved object kind/name or without a non-blank message yields no
    target, so the menu item renders nothing.
- No other resource data enters the target, prompt, or command line. The
  cluster is the one the terminal is already connected to; the prompt does not
  include a cluster name or API token.

### 5.2 Resource menu items

`kubeObjectMenuItems` in `src/renderer/index.tsx` registers one item each for:

- `Renderer.K8sApi.Pod`
- `Renderer.K8sApi.Deployment`
- `Renderer.K8sApi.KubeEvent`

Each registration is built with `Renderer.K8sApi.menuItemFor(...)` so the host
checks the component against the registered kind, and wrapped with the existing
`withMenuItemErrorBoundary`. The item renders the host's `MenuItem` with the
AgentBridge AI spark icon and the title **Ask AgentBridge**; in a details
toolbar the icon is interactive and carries the tooltip **Ask AgentBridge**.
The same AI spark mark is the cluster page's sidebar icon and the dialog header
icon. Clicking it opens the dialog through the shared target state and does not
start anything.

No `visible` computed is needed. The menu item stays available when the
provider is missing or unset; the dialog explains that state and offers
**Open AgentBridge**.

### 5.3 Dialog state and component

Three small units keep this feature out of the page state:

- **`src/renderer/ask-agentbridge-state.ts`** — a module-level observable
  `askDialog` with `target`, `open(target)`, and `close()`. Menu items, the
  cluster-frame dialog, and nothing else share it. This follows the same pattern
  as the Ask AI dialog: the menu item unmounts with its menu, while the dialog is
  a sibling in the cluster frame.
- **`src/renderer/ask-agentbridge-dialog.tsx`** plus a CSS module — the host
  `Dialog` with an accessible label, target line, shared `ProviderSwitcher`,
  provider readiness line, textarea labeled **Prompt**, and the **Cancel**,
  **Open AgentBridge**, and **Start** buttons. Styles use the host theme
  variables and match the existing page's visual language.
- **`src/renderer/index.tsx`** — a `clusterFrameComponents` entry rendering the
  dialog inside the extension's existing `ErrorBoundary`. It receives the
  extension instance so **Open AgentBridge** can close the dialog and call
  `this.navigate("agentbridge")`.

The dialog component holds the editable prompt in local state, initialized
from `target.defaultPrompt` when the content mounts. Closing unmounts the
content, so the next open starts from the default again. There is no prompt
store and no IPC write of prompt text.

Provider readiness loads whenever the dialog opens:

1. Get the cluster id from the active cluster of the cluster frame.
2. Call the existing `get-selected-provider` IPC channel.
3. If a provider was returned, call the existing `check-provider` channel.
4. Ignore any result whose dialog target has since changed or closed.

Switching provider in the dialog calls the existing `set-selected-provider`
channel best-effort, shows the new provider as checking, and calls
`check-provider` for it; a stale check from the previous provider is ignored
and the prompt stays as edited.

No new IPC channel or main-process handler is needed. The dialog uses the
existing provider registry and `isProbeTimeout` wording for error hints.

**Start** does the existing launch preparation, in order:

1. Confirm the selected provider is ready and the trimmed prompt is non-empty.
2. Call `prepare-workspace` for the cluster and provider.
3. Call `launchProviderSession` with the prepared workspace, provider id, shell
   selection (`Common.App.isWindows`), title, and the edited prompt.
4. Close the dialog on success. On any failure, show the error inline in the
   dialog, re-enable **Start**, and keep the prompt.

The module-level dialog state is only a reference to the current target; it is
cleared when the dialog closes. A separate module-level in-flight flag records
that a launch is pending and is cleared when it settles, so closing and
reopening the dialog cannot start a second launch. Neither outlives the
extension activation, and no timers or subscriptions are kept in them.

### 5.4 Launching with an initial prompt

The provider CLIs can all start an interactive session with an initial prompt
argument. The provider registry gains the declaration of that argument shape:

| Provider     | Interactive initial-prompt shape       |
| ------------ | -------------------------------------- |
| OpenCode     | `opencode --prompt=<prompt>`           |
| Claude Code  | `claude -- <prompt>`                   |
| Copilot CLI  | `copilot -i=<prompt>`                  |
| Codex CLI    | `codex <existing flags> -- <prompt>`   |
| Pi           | `pi -- <prompt>`                       |

The flag shapes come from the CLIs' current reference documentation and help
output. The implementation must confirm each one against an installed CLI,
especially an edited prompt that begins with `-`. OpenCode 2.6.7 and Copilot
CLI 1.0.129 parse a separated flag value beginning with `-` as another option,
so their flag and prompt are joined with `=`; where a CLI accepts a positional
prompt after `--`, it is used so a leading hyphen cannot be parsed as an
option.

Changes:

- `AgentBridgeProvider` gains an optional declaration describing its
  initial-prompt argument (a flag such as `--prompt` or `-i`, or a positional
  argument after `--`). All five providers declare one.
- `buildLaunchCommand(workdir, provider, shell, initialPrompt?)` and
  `getLaunchCommand(workdir, providerId, shell, initialPrompt?)` append the
  prompt in that provider's shape after the static `launchArgs`. Without an
  initial prompt the generated command is byte-for-byte what it is today.
- `launchProviderSession` accepts `initialPrompt?: string` and passes it to
  `getLaunchCommand`. Its existing timing, busy state, error behaviour, and
  `onSettled` callback stay unchanged.
- Prompt text is **quoted as a literal for the target shell**, never inserted
  as trusted text:
  - POSIX shell: single-quoted literal with each `'` written as `'\''`.
  - Windows PowerShell: single-quoted literal with each single quote — ASCII
    `'` and the typographic quotes U+2018–U+201B — doubled to `''`.
  These forms prevent expansion of `$`, backticks, `!`, `;`, `&`, `|`, quotes,
  and newlines. Existing quoting of the workspace path stays untouched.
- The Ask session uses the provider and target in its terminal title:
  `<provider name> · <subjectLabel>`, for example
  `Claude Code · Deployment shop/checkout`.

The prompt is passed on the command line, so it is visible in the terminal,
process arguments, and shell history, as a typed user message would be. The
prompt text is never stored by AgentBridge. This limitation is noted in the
feature documentation.

### 5.5 Failure modes

| Situation                                           | Behaviour                                                                 |
| --------------------------------------------------- | ------------------------------------------------------------------------- |
| Event has no involved object kind/name or message    | Ask AgentBridge item is not rendered for that Event                       |
| Provider checking or switching                      | Dialog shows checking; Start disabled; prompt preserved                   |
| No provider selected, missing CLI, or probe error    | Dialog shows status; Start disabled; switcher changes provider in place; Open AgentBridge navigates to page |
| Prompt empty or whitespace                           | Start disabled                                                            |
| Workspace preparation fails                          | Inline error in dialog; Start enabled again; prompt preserved              |
| Terminal creation or command send fails              | Inline error in dialog; Start enabled again; prompt preserved              |
| Dialog or menu item throws while rendering           | Existing extension error boundary contains it; other UI remains            |
| User closes dialog while launch is in flight         | Launch settles; failure becomes a notification; no second launch can start |

No Kubernetes API call is made for the prompt, and no object data is written to
disk.

## 6. Testing

Unit tests follow the repository conventions: colocated Vitest files, pure
logic in Node, component tests with jsdom and the host stub extended only with
the host surface they need.

- **`src/renderer/ask-prompt.test.ts`** — target labels and defaults for Pod,
  Deployment, and Event; namespaced versus cluster-scoped formatting; Event
  uses the involved object and includes reason and message; optional Event
  reason; missing involved object or blank message yields no target; no
  cluster data in the default prompts.
- **`src/common/agentbridge-providers.test.ts`** — all five providers declare
  an initial-prompt shape.
- **`src/renderer/get-launch-command.test.ts`** — each provider's command with
  an initial prompt on POSIX and Windows; no prompt leaves existing command
  output unchanged; Codex keeps its sandbox flags; quoting tests cover spaces,
  single and double quotes, `$`, backticks, `!`, `;`, `&`, `|`, newlines, and a
  leading `-`; prompt text cannot break out of its quoted argument.
- **`src/renderer/launch-session.test.ts`** — `initialPrompt` reaches
  `getLaunchCommand`, title changes for an Ask session, and failures still
  settle.
- **`src/renderer/ask-agentbridge-menu.test.tsx`** — Clicking Ask AgentBridge
  opens the dialog target; Pod, Deployment, and Event adapters; Event without
  message/involved object renders nothing; toolbar variant passes tooltip and
  icon; error boundary hides the item on render failure.
- **`src/renderer/ask-agentbridge-dialog.test.tsx`** — default prompt prefilled
  and editable; empty/whitespace prompt disables Start; provider checking,
  unselected, missing, error, and ready states; switching provider in place
  saves the selection, rechecks readiness, preserves the prompt, ignores stale
  checks, and launches with the new provider; **Open AgentBridge** closes and
  navigates; **Cancel** closes without launching; **Start** prepares the
  workspace and launches with the edited prompt, closes on success, keeps the
  prompt and shows an error on failure; reopening resets to the default.
- **`src/renderer/index.test.tsx`** — replace the current “does not register
  any kube-object menu items” assertion with the three expected registrations
  and verify the cluster-frame dialog component is registered.
- **`test/freelens-extensions.ts`** — add the host runtime members the new
  tests exercise (`Dialog`, `MenuItem`, `K8sApi` model classes and
  `menuItemFor`, `Pod`, `Deployment`, `KubeEvent`, and the selected-provider
  callbacks already stubbed for the page).

Manual checks in Freelens dev against a kind cluster:

- Ask from a Pod row and a Pod details toolbar; the dialog opens over the Pods
  page and the default prompt names the Pod.
- Edit the prompt, press **Start**, and see the CLI open in a new terminal tab
  in the provider's workspace with the edited prompt as its first message.
- Check an Event about an object: the prompt names the involved object and
  includes the event's reason and message.
- With no provider selected and with a missing CLI, Start is disabled and
  **Open AgentBridge** reaches the existing page flow.
- Cancel, Escape, and reopen always restore the default prompt.
- Spot-check the initial prompt with each installed provider CLI, including a
  prompt beginning with `-`; record any CLI whose argument shape differs from
  the table above.

## 7. Documentation to update

When implemented:

- `README.md` — add **Ask AgentBridge** to the quick-start overview and show
  the resource action next to **Open session**.
- `docs/features/ask-agentbridge.md` — new feature document covering the menu
  action, dialog states, default prompts, and the process-argument/history
  limitation.
- `ARCHITECTURE.md` — add the new renderer modules, the provider registry's
  initial-prompt declaration and command builder change, and the Ask flow under
  Data Flow.
- `docs/backlog.md` — remove item 2a once the feature ships.
- `GLOSSARY.md` — already updated with **Ask AgentBridge** and **Starter
  prompt**.
- `GOTCHAS.md` — only if verification of a provider CLI finds a non-obvious
  argument or quoting rule worth recording.

## 8. Implementation order

1. `ask-prompt.ts` with target/default-prompt tests.
2. Provider registry initial-prompt declarations and the command builder's
   literal quoting, with tests. Confirm CLI flags with installed CLIs.
3. Dialog state and menu items, with component tests and host stub additions.
4. Dialog component with provider readiness, Start flow, error handling, and
   tests.
5. Register menu items and the cluster-frame dialog in `index.tsx`, update the
   registration tests, and wrap both in the existing error boundaries.
6. Manual smoke in Freelens dev with all five providers.
7. Update README, feature docs, architecture, and backlog.

Each step keeps `pnpm test:unit`, `pnpm type:check`, and `pnpm lint:check`
green.

## 9. Known limitations

- Only Pods, Deployments, and Events are supported; custom resources and other
  built-in kinds are not in the menu.
- A prompt cannot be saved or recalled; closing the dialog or restarting
  Freelens loses edits.
- The prompt is part of the shell command, so it can appear in process
  arguments and shell history, and an Event's message may contain sensitive
  text. The user sees and can edit it before pressing Start.
- AgentBridge does not observe the session after launch, so there are no
  notifications, status dots, or transcripts for Ask sessions; the terminal
  remains the interface.
- The feature relies on each provider CLI's initial-prompt argument; a CLI
  version that changes or lacks that argument needs a provider registry update.
- A cluster's first terminal may download Freelens' version-matched kubectl
  before the shell starts; the host's command send queues the launch command
  and flushes it when the shell is ready.
