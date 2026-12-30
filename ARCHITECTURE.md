# Architecture

## Overview

- Freelens extension that opens per-cluster sessions for OpenCode, Claude Code, GitHub Copilot CLI, OpenAI Codex CLI, or Pi.
- Built on the Freelens v2 extension API (`engines.freelens: ^2.0.0`, ES module package); Freelens 1.x is not supported by this line.
- Follows Freelens' two-process Electron model: renderer owns UI and terminal orchestration; main process owns filesystem, child-process, settings, and shell operations.
- Uses local files only. No server, database, direct Kubernetes client, or provider API integration.

## Structure

- `src/common/`
  - Shared provider registry, the typed IPC contract (`ipc-channels.ts`: channel names, per-channel arguments and results, `ActionResult`), and normalized extension settings.
- `src/main/index.ts`
  - Main entry point; in `onActivate` creates `AgentBridgeMainIpc` (a `Main.Ipc` subclass) and registers one handler per channel from a map typed `IpcHandlers`, so a handler that drifts from the contract fails to compile; reset errors become an `ActionResult` here. `onDeactivate` calls `resetInstance`.
- `src/main/provider-files.ts`
  - Creates isolated workspaces, seeds and resets managed files from the embedded scaffolds, validates declared paths, and exposes safe file I/O.
- `src/main/scaffold-source.ts`
  - Embeds every file under `src/main/scaffolds/` into `dist/main.js` with `import.meta.glob(..., { query: "?raw", import: "default", eager: true, exhaustive: true })`; exposes `readScaffoldFile(providerId, path)` and `listScaffoldFiles()`. `exhaustive` is required, because every provider keeps its config under a dot directory.
- `src/main/get-provider-workdir.ts`
  - Maps cluster IDs to collision-resistant directory names under Freelens `userData`.
- `src/main/harness-artifacts.ts`, `read-frontmatter.ts`
  - Read-only inventory of workspace skills and custom agents; bounded frontmatter metadata extraction.
- `src/main/check-provider.ts`, `open-in-editor.ts`, `extension-settings-store.ts`
  - Provider executable probes, external editor launch, and JSON settings persistence.
- `src/main/provider-selection-store.ts`
  - Per-cluster provider selection persisted as JSON under `userData`; validates the cluster ID and provider ID before writing.
- `src/main/scaffolds/`
  - Provider-native instruction, permission, command, and skill templates seeded into new workspaces. Data, not source: excluded from the main TypeScript program and from knip.
- `src/renderer/index.tsx`
  - Renderer entry point; creates the renderer `Ipc` in `onActivate` and closes any open Ask AgentBridge dialog in `onDeactivate`; registers the cluster page (wrapped by `withPageErrorBoundary`), sidebar menu, Ask AgentBridge resource menu items (wrapped by `withMenuItemErrorBoundary`), the cluster-frame Ask dialog (wrapped by `withClusterFrameErrorBoundary`), and app preferences.
- `src/renderer/ipc.ts`
  - `Renderer.Ipc` subclass and the typed `invoke` (`IpcInvoke`) every renderer module uses to reach main; the one place the host's `Promise<any>` is trusted to match the contract.
- `src/renderer/components/`
  - Error boundary and error page from the extension template, plus wrappers that keep an error inside a page, details panel, resource menu item, or cluster-frame component; a render error replaces or hides only the registered component, not the cluster's whole main area.
- `src/renderer/agentbridge-page-state.ts`
  - React-free page state: workspace inventory scan (coalescing, in-flight gate, stale-result tokens), and reveal/open/reset actions. It observes the shared cluster session with eager Workspace preparation and includes the session state in the snapshot the page reads via `useSyncExternalStore`.
- `src/renderer/agentbridge-page.tsx`, `agentbridge-page.module.scss`
  - The cluster page: the bridge strip, the session bar (the shared selected-provider state, workspace actions and Open session), then the workspace explorer. Renders page and cluster-session state, forwards user intent, asks for Reset confirmation, and shows notifications. The stylesheet is the page's only one and uses host theme variables only; `DESIGN.md` describes its system.
- `src/renderer/bridge-header.tsx`, `provider-marks.tsx`
  - The bridge strip: cluster, provider switcher (a radio group showing each provider's mark and name) and workspace path. `ProviderSwitcher` is shared with the Ask dialog, which passes its own radio-group name and legend. `ProviderMark` draws the five providers' monochrome marks in `currentColor`; each mark's source is recorded beside it.
- `src/renderer/workspace-explorer.tsx`
  - The workspace explorer: a list of the declared files (instructions, guardrails), the capabilities and the workspace's skills and agents, beside a pane that shows the selected item: a file in a full-height editor, a capability with its invocation and seeded file, or an artifact's metadata.
- `src/renderer/copy-button.tsx`, `glyph.tsx`, `agentbridge-icon.tsx`
  - A copy-to-clipboard icon button, `Glyph`, a host icon hidden from screen readers, and `AgentBridgeIcon`, the Freelens marketplace listing icon (two linked arcs around a spark on a teal rounded square) shared by the sidebar, Ask menu item, and dialog header. It passes raw SVG to the host `Icon`; inline fills preserve the marketplace brand colors against the host's `currentColor` icon rule.
- `src/renderer/page-model.ts`
  - React-free view logic for the page: which declared files the explorer lists under which heading (`groupEditors`), the default selection, the shortened workspace path, and whether a capability has run (`capabilityProgress`).
- `src/renderer/ask-prompt.ts`
  - React-free Ask AgentBridge target and starter-prompt wording for Pods, Deployments, and Events: the subject label and default prompt are derived only from object identity, or for an Event from the involved object plus its reason and message. `askTarget` returns `undefined` when the object kind or name is empty or an Event has no message.
- `src/renderer/ask-agentbridge-menu.tsx`
  - Adapters from the host's `Pod`, `Deployment`, and `KubeEvent` models to `AskSubject`, and the generic **Ask AgentBridge** menu item: marketplace icon, toolbar tooltip, click opens the shared dialog state, and invalid Events render nothing.
- `src/renderer/ask-agentbridge-state.ts`
  - Module-level observable `askDialog` holding only the current Ask target, shared by the resource menu items and the cluster-frame dialog; opening sets it and closing clears it.
- `src/renderer/cluster-session.ts`, `renderer-cluster-session.ts`
  - `createClusterSession` is the React-free shared policy for per-cluster provider selection, restore, readiness, optional Workspace preparation, and Session startup. Selection reads that fail are treated as unselected by `provider-selection.ts`; selection writes are best-effort. It coalesces preparation and owns one in-flight launch guard. `renderer-cluster-session.ts` creates the shared renderer instance and supplies host IPC, active-cluster lookup, shell choice, and terminal adapters.
- `src/renderer/ask-agentbridge-dialog.tsx`, `ask-agentbridge-dialog.module.scss`
  - The host `Dialog` of **Ask AgentBridge**, over the current page: target line, provider switcher (the shared `ProviderSwitcher`) and shared cluster-session readiness, editable prompt, **Cancel**, **Open AgentBridge**, and **Start**. The dialog owns its target and prompt and observes the session without eager preparation; **Start** lazily prepares the Workspace if the page has not already prepared it, then launches a fresh session with the trimmed prompt. Errors stay inline while the dialog is open and become notifications if it closed while launching. Styles use host theme variables only, with the shared `_secondary-button.scss` mixin for the bordered secondary action.
- `src/renderer/provider-selection.ts`
  - Per-cluster provider selection, loaded from and saved to main over IPC (`get-selected-provider`, `set-selected-provider`). Not `localStorage`: every renderer origin carries the Freelens proxy's port, which changes on each start, and Freelens clears `localStorage` at startup.
- `src/renderer/provider-file-editor.tsx`, `code-editor.tsx`, `editor-language.ts`
  - Declared-file editor with debounced IPC saves, and a pending save written at once when another file opens; `CodeEditor`, a Monaco editor on the host's Monaco instance (`import { editor } from "monaco-editor"`, mapped to the host global) with the host theme; and the map from a declared file's syntax to a language id the host's Monaco can show.
- `src/renderer/launch-session.ts`, `get-launch-command.ts`
  - Testable terminal launch logic and shell-specific commands (`LaunchShell = "posix" | "windows"`, chosen with `Common.App.isWindows`). An optional initial prompt is appended in the provider's declared shape as one literal shell argument: single-quoted POSIX with `'` as `'\''`, single-quoted PowerShell with ASCII `'` and typographic single quotes U+2018–U+201B doubled. Without a prompt the generated command is unchanged. The shared renderer session forwards `sendCommand` to the host terminal adapter, which queues commands until the shell is ready if needed.
- `src/renderer/capability-hints.ts`
  - Data-driven capability registry; the explorer renders each applicable hint as one item.
- `src/renderer/harness-inventory.ts`
  - Inventory view formatting (ages, kind labels, totals).
- `src/renderer/settings-page.tsx`
  - Both preferences (probe timeout, editor command) in one Extensions preferences block.
- `src/**/*.test.{ts,tsx}`, `test/freelens-extensions.ts`
  - Vitest unit tests and Freelens host stub (`Main`/`Renderer` `LensExtension` and `Ipc`, `Common.App`, `Common.logger`, and the renderer members the tests use).
- `integration/__tests__/`
  - Playwright integration test run inside a Freelens `main` build by the `Integration tests` workflow.
- `vite.config.mjs`, `build/`
  - ESM renderer and main builds, the host-module plugin, standard-decorator lowering, and CSS module declarations, all from the extension template.
- `tsconfig.base.json`, `src/*/tsconfig.json`, `src/tsconfig.json`, `tsconfig.json`, `environment-tests/`
  - One TypeScript program per runtime, plus tests and tooling, and probes proving each runtime's environment stays pure.
- `.github/workflows/`, `docs/`
  - Version/tag/release automation and CI, and contributor, release, and feature documentation.

## Data Flow

- Freelens supplies active cluster ID and host UI APIs to renderer.
- The page and Ask dialog observe one shared renderer cluster session. It restores the selected provider per cluster from main over IPC; until main answers, the page shows neither the previous cluster nor "Choose a provider". Failed selection reads behave as no selection, and writes are best-effort.
- The shared session invokes main IPC to run the selected provider's `<executable> --version`; main returns `ready`, `missing`, or `error`. Only the selected provider is probed, and latest-selection-wins tokens discard stale results.
- When ready, the page observer eagerly requests Workspace preparation for its explorer. The Ask dialog does not require preparation just to open; **Start** prepares lazily if no prepared workdir is already available.
- Main derives `<userData>/agentbridge-sessions/<safe-cluster-id>/<provider-id>/`, verifies real-path containment, and writes missing declared files from the scaffolds embedded in the main bundle.
- Renderer reads and debounced-writes declared provider files through IPC; main rejects undeclared, absolute, traversal, and escaped paths.
- Renderer requests the workspace artifact inventory through IPC; main lists registry-declared artifact roots under the verified workdir and returns metadata only, never file contents.
- Session launch creates a titled Freelens terminal tab (`createTerminalTab({ title })`) and sends one command that changes to the provider workspace and runs the provider executable (`terminalStore.sendCommand(cmd, { tabId, enter: true })`); the host waits for the tab's shell to be ready before typing, and queues the command in the terminal API for the shell's first ready if its 10-second wait expires (for example while a first cluster terminal downloads kubectl). An Ask AgentBridge launch passes the edited starter prompt through `launchProviderSession`, which appends it to the command in the provider's declared initial-prompt shape and quotes it as a literal.
- **Ask AgentBridge:** a resource menu item adapts a Pod, Deployment, or Event into an `AskTarget` and stores it in the shared `askDialog` state. The cluster-frame dialog owns the target and editable default prompt, and observes the same cluster session as the page. Switching provider saves the cluster's choice best-effort and rechecks readiness. When ready, **Start** prepares the Workspace only if needed and launches a fresh terminal tab titled `<provider name> · <subject label>` with the trimmed prompt as the first message. The shared session enforces one in-flight launch, including across dialog close/reopen; success closes the dialog, while a failure shows inline or, if the dialog already closed, a notification. Events without an involved object or message render no menu item. No new IPC channel, main-process handler, or persisted prompt is involved.
- Freelens terminal infrastructure supplies active cluster `KUBECONFIG`; extension does not read or modify Kubernetes credentials.
- Reveal and editor actions cross IPC; main verifies workspace then uses Electron shell or configured editor executable.

## Persistence

- Provider selection: `userData/agentbridge-provider-selections.json`, keyed by cluster ID.
- Provider workspaces: Freelens `userData/agentbridge-sessions/`, partitioned by safe cluster key and provider ID.
- Extension preferences: `userData/agentbridge-extension-settings.json`.
- Workspaces and preferences stay under Electron `userData`, where the 1.x releases kept them, so upgrading to the v2 line keeps the user's files. Provider selections were in `localStorage` before and did not survive a restart, so there is nothing to migrate.
- Reset removes only provider registry `resetPaths`, then restores those files from the embedded scaffolds; instructions and unrelated workspace files remain.

## Key Abstractions

- `AgentBridgeProvider`: registry entry defining executable, probe/launch arguments, docs, editable files, reset scope, and the optional `initialPrompt` declaration of how the CLI accepts an interactive first prompt (flag with separate or joined value, or positional after `--`).
- `InitialPromptArgument`: the provider registry declaration used by `get-launch-command.ts` to append and quote an initial prompt; all bundled providers declare one.
- `AskSubject` / `AskTarget`: React-free description of the selected Pod, Deployment, or Event and the derived subject label and default starter prompt used by the Ask AgentBridge dialog.
- `EditorDefinition`: declared provider file contract containing path, title, syntax, role, and optional scaffold source. `language` is a syntax name (`json`, `markdown`, `toml`, `typescript`), not a Monaco language id; the renderer maps it. Providers declare as many editors as their native layout needs; Pi declares four, because its guardrail hook and its settings are separate files.
- `ProviderCheckResult` / `ProviderState`: the main process probe result and the shared renderer readiness state, which also tracks loading and the prepared Workspace path.
- `ClusterSession`: React-free shared cluster workflow with observable provider/readiness state, cluster observation, selection, retry, and guarded startup; `createClusterSession` is tested with fake IPC and terminal adapters in Node. `AgentBridgePageState` owns page inventory and Workspace actions, while Ask owns its target and prompt.
- `ExtensionSettings`: normalized probe timeout and external editor command/URI scheme.
- `LaunchSessionDeps`: small adapter boundary between framework-independent launch timing and Freelens terminal APIs; `LaunchSessionOptions` carries the title, shell, workspace, provider, and optional `initialPrompt`.
- `CapabilityHint`: data-only capability description whose provider-specific invocation controls applicability; it may name the editor role holding its seeded file and the artifact that proves it has run.
- `ArtifactSource`: registry entry declaring, per artifact kind, the workspace-relative roots scanned for the inventory and their directory layout. A kind may be omitted when the CLI has no such concept — Pi declares skills only, since it has no sub-agents — and the renderer needs no branch for it, because the explorer renders nothing for a group with `count === 0`.
- `HarnessArtifact` / `HarnessArtifactGroup`: normalized inventory record and its derived per-kind rollup (count, mtime range, truncation).
- `IpcContract` / `ipcChannels` (`src/common/ipc-channels.ts`): explicit renderer/main IPC boundary for all privileged operations. `IpcContract` maps each channel to its arguments and result; `IpcInvoke` (renderer) and `IpcHandlers` (main) are derived from it, so neither side casts. Arguments are still untrusted at runtime and validated by main. Names are unprefixed; the host prefixes them per extension and removes the handlers on deactivation.

## External Dependencies

- Freelens `^2.0.0` (v2 extension API): extension lifecycle, cluster context, UI components, notifications, terminal tabs, per-extension IPC, and the host modules.
- Electron (main process only): application paths, filesystem reveal, and external URI handling. The renderer never imports `electron`.
- React 19, MobX 7, and MobX React 10: renderer UI and host-observed state; provided by Freelens at runtime on `globalThis.FreelensExtensionApi`.
- Monaco Editor: the host's instance, also provided on `globalThis.FreelensExtensionApi`; the extension bundles no Monaco and no workers. The host registers the JSON and generic editor workers only, so TypeScript is shown as plain text.
- OpenCode, Claude Code, GitHub Copilot CLI, OpenAI Codex CLI, and Pi: optional user-installed executables discovered on `PATH`; extension does not bundle them.
- Node.js `>=24`: filesystem, hashing, paths, and child-process APIs.
- Kubernetes access: indirect through `KUBECONFIG` inherited by Freelens terminals; Kubernetes RBAC remains authorization boundary.

## Build And Release

- `vite.config.mjs` builds one entry per run, in library mode, as ESM: `vite build` builds the renderer into `dist/renderer.js` and `dist/renderer.css` and empties `dist/`; `vite build --mode main` builds `dist/main.js` next to it. Both emit source maps; nothing is minified.
- `pnpm dev` runs both builds in watch mode for a directory install; the host reloads the extension after each rebuild.
- `build/vite-plugin-host-modules.mjs` replaces imports of `react`, `react-dom`, `react/jsx-runtime`, `mobx`, `mobx-react`, and `monaco-editor` with reads of `globalThis.FreelensExtensionApi`. Its named exports come from the devDependency copy pinned to the host's version; when `require()` of a module fails (monaco-editor's CommonJS entry is an AMD build), it reads the named exports from the ES module entry's source instead. This is the one local change to the template's plugin.
- Main keeps Node builtins and `electron` external; the renderer has nothing external and fails the build on a Node or Electron import.
- Scaffolds are embedded in `dist/main.js`; npm package contains only `dist/**/*`.
- Vitest runs `src/**/*.test.{ts,tsx}` in Node, with jsdom for files that ask for it; TypeScript, Biome, knip, and Trunk provide type, lint, dead-code, and format checks.
- Version tags trigger GitHub Actions build, pack, npm OIDC publication, and GitHub Release creation.

## Architectural Constraints

- Keep privileged filesystem, process, and shell work in main process; renderer accesses it through IPC.
- Renderer and common code use no Node APIs, and main code uses no DOM; the per-runtime TypeScript programs, `environment-tests/`, and Biome's `noNodejsModules` override enforce it.
- Add providers by extending shared registry and adding matching scaffold files, rather than branching UI or file logic.
- Editable paths must be declared in provider registry; containment checks defend against traversal and symlink escape.
- Provider permission files are convenience guardrails, not Kubernetes authorization controls.

## Features
The folder `docs/features` contains a .md document for each most important and documentation-worth feature.
