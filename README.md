<div align="center">

# AgentBridge

**The agent harness for Freelens: an AI coding agent in every Kubernetes
cluster, one click away.**

[![npm](https://img.shields.io/npm/v/%40freelensapp%2Fagentbridge-extension)](https://www.npmjs.com/package/@freelensapp/agentbridge-extension)
[![release](https://img.shields.io/github/v/release/freelensapp/freelens-agentbridge-extension?display_name=tag&sort=semver)](https://github.com/freelensapp/freelens-agentbridge-extension/releases/latest)
[![Unit tests](https://github.com/freelensapp/freelens-agentbridge-extension/actions/workflows/unit-tests.yaml/badge.svg?branch=main)](https://github.com/freelensapp/freelens-agentbridge-extension/actions/workflows/unit-tests.yaml)
[![Integration tests](https://github.com/freelensapp/freelens-agentbridge-extension/actions/workflows/integration-tests.yaml/badge.svg?branch=main)](https://github.com/freelensapp/freelens-agentbridge-extension/actions/workflows/integration-tests.yaml)
![Freelens >= 2.0.0](https://img.shields.io/badge/freelens-%3E%3D2.0.0-02a7a0)
[![License: MIT](https://img.shields.io/github/license/freelensapp/freelens-agentbridge-extension)](./LICENSE)

[Quick start](#quick-start) ·
[Screenshots](#screenshots) ·
[How it works](#how-it-works) ·
[Configuration](docs/guide/configuration.md)

</div>

Pick OpenCode, Claude Code, GitHub Copilot CLI, OpenAI Codex CLI, or Pi per
cluster, click **Open session**, and the agent starts in a docked Freelens
terminal with `KUBECONFIG` already pointed at the cluster you're looking at.
Or choose **Ask AgentBridge** on a Pod, Deployment, or Event to open the same
kind of session with an editable starter prompt about that object. See the
[Ask AgentBridge demo](#ask-agentbridge) or [watch the 30-second video](docs/videos/ask-agentbridge-social.mp4).

![Demo: opening AgentBridge on a cluster, picking OpenCode, opening a session, and asking which pods have no resource limits](docs/images/agentbridge-demo.gif)

_From the cluster to an answer, with the agent's work sped up 3×. Its piped
`kubectl … | jq` commands are not on the read-only allow list, so the
guardrails stop them for approval first._

## Why AgentBridge

- 🎯 **No context mistakes.** Every session inherits the `KUBECONFIG` of the
  cluster open in Freelens, so the agent always talks to the right one.
- 🗂️ **A workspace per cluster.** Each cluster and provider pair keeps its own
  instructions, guardrails, and skills, so notes for `prod` never leak into
  `staging`.
- 🛡️ **Safe by default.** Seeded guardrails allow read-only `kubectl`/`helm`
  and ask before everything else.
- 🔀 **Your agent, your model.** Switch providers per cluster at any time.
  AgentBridge seeds behavior, never a model.
- ✏️ **Edit in place.** Instructions, guardrails, and commands open in
  Freelens' own editor with autosave. **Reset** restores the defaults.

> [!IMPORTANT]
> Guardrails control what the agent asks before doing, not what it can do.
> **Kubernetes RBAC and your kubeconfig are the security boundary.** The agent
> can never do more against the cluster than the kubeconfig Freelens hands it
> allows, so pair sensitive clusters with a read-only context.

## Supported providers

| Provider                                                                                     | CLI       | Models                                    | Guardrails                     |
| -------------------------------------------------------------------------------------------- | --------- | ----------------------------------------- | ------------------------------ |
| [OpenCode](https://opencode.ai/docs/)                                                        | `opencode` | Any vendor, your API keys or OAuth        | [Permission patterns](docs/guide/providers/opencode.md) |
| [Claude Code](https://docs.anthropic.com/en/docs/claude-code/setup)                          | `claude`  | Anthropic                                 | [Allow / ask / deny lists](docs/guide/providers/claude.md) |
| [GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli) | `copilot` | GitHub's curated list, one subscription   | [Interactive approvals](docs/guide/providers/copilot.md) |
| [OpenAI Codex CLI](https://developers.openai.com/codex/cli/)                                 | `codex`   | OpenAI, or any vendor via custom provider | [Sandbox + approval policy](docs/guide/providers/codex.md) |
| [Pi](https://pi.dev/)                                                                        | `pi`      | Any vendor, your API keys or OAuth        | [TypeScript guard](docs/guide/providers/pi.md) |

AgentBridge finds the CLI on `PATH` (it never bundles or updates it) and
checks it with `--version` before offering a session.

## Quick start

**Requirements:** Freelens >= 2.0.0 on macOS, Linux, or Windows (PowerShell),
and at least one provider CLI from the table above on `PATH`. Freelens 1.x is
supported only by the 1.x releases of this extension.

1. **Install the extension.** In Freelens, open Extensions
   (`ctrl`+`shift`+`E` / `cmd`+`shift`+`E`) and install
   `@freelensapp/agentbridge-extension`, or open
   [freelens://app/extensions/install/%40freelensapp%2Fagentbridge-extension](freelens://app/extensions/install/%40freelensapp%2Fagentbridge-extension).
   No restart is needed.
2. **Open a cluster** and click **Freelens Agent Bridge** in the sidebar.
3. **Pick a provider** and press **Open session**.
4. **Or ask about a resource.** In a Pod, Deployment, or Event's row menu or
   details toolbar, choose **Ask AgentBridge**, switch the provider if you want
   a different one, edit the starter prompt if you like, and press **Start**. It
   uses the same workspace as **Open session**, and opens the CLI in a fresh
   terminal tab with your prompt as its first message. The prompt is not saved.
   See the [demo below](#ask-agentbridge) and
   [Ask AgentBridge](docs/features/ask-agentbridge.md).

Repeat on any other cluster: every workspace is independent.

![The first visit to a cluster: pick a provider in the strip at the top](docs/images/agentbridge-intro.png)

<details>
<summary>Installing from a release tarball</summary>

The field at the top of the Extensions page also takes the URL of a release
tarball or the path to a tarball or a directory. Each
[release](https://github.com/freelensapp/freelens-agentbridge-extension/releases)
has the extension as `freelensapp-agentbridge-extension-<version>.tgz`; use a
release whose major version matches your Freelens version.

</details>

## Try asking

```text
The checkout pods in namespace shop keep restarting. Find out why and fix it.
Which pods in this cluster have no resource limits set?
Compare the image tags running in staging with what the Helm chart defines.
A PVC is stuck in Pending — figure out which StorageClass is the problem.
Summarize the warning events from the last hour and group them by cause.
```

Read-only commands such as `kubectl get`, `describe`, and `logs` run
immediately. Anything that changes the cluster waits for your approval.

Or start from the resource itself with **Ask AgentBridge**. The dialog prefills
an editable prompt for that object; for example:

- **Pod:** `Why is Pod shop-demo/checkout-545c4dd787-clkxr failing? Check its events and container logs, then suggest a fix.`
- **Deployment:** `Did the latest rollout of Deployment shop-demo/checkout degrade? Compare ReplicaSets, Pods, and recent events, then explain what to check next.`
- **Event:** `Investigate this Warning event for Pod shop-demo/checkout: what changed and what should I check next?`

## Screenshots

### The page

The bridge strip at the top links the cluster, the provider, and its
workspace. Below it, the workspace explorer lists what the agent reads, what it
may do, and what it has learned; the selected item opens on the right.

![The AgentBridge page in Freelens: OpenCode selected for the kind-lan-dev cluster, ready to open a session, with its instructions file open in the workspace explorer](docs/images/agentbridge-homepage.png)

### A session in the dock

**Open session** starts the CLI in a Freelens terminal tab, inside the
workspace and against the cluster on screen, while the page stays in view.

![An OpenCode session in the Freelens dock, listing the pods that have no resource limits](docs/images/agentbridge-session.png)

### Ask AgentBridge

From a Pod, Deployment, or Event's row menu or details toolbar, **Ask
AgentBridge** opens a dialog with the cluster's provider, an inline provider
switcher, and an editable starter prompt. **Start** opens a fresh session in
the dock with your prompt as its first message.

![Demo: Ask AgentBridge on a crashing Pod in Freelens; the dialog switches provider and edits the prompt, then an OpenCode session diagnoses the missing DATABASE_URL](docs/images/ask-agentbridge-demo.gif)

_Recorded on Freelens 2.2.0 with OpenCode 2.7.0; the crashing
`shop-demo/checkout` Pod is synthetic. [Watch the captioned
video](docs/videos/ask-agentbridge-social.mp4) or the
[clean version](docs/videos/ask-agentbridge-social-clean.mp4)._

### An incident, end to end

One prompt, from a crash-looping deployment to a verified fix. The agent reads
logs, events, and endpoints on its own, then stops for approval before each
change.

![Demo: an OpenCode session asked why the checkout pods in shop-demo keep restarting. It reads the logs, events, and endpoints, finds a misspelled ConfigMap key and a Service selector that matches no pods, patches both after approval, restarts the rollout, and verifies it](docs/images/agentbridge-incident.gif)

_A synthetic incident in a throwaway namespace on a local kind cluster, with
the agent's work sped up 6× and its change approvals in real time. It found
two causes: the app needs `PAYMENT_API_URL`, but its ConfigMap spelled the key
`PAYMENT_API_URI`, and the `checkout` Service selected no pods. It patched
both, restarted the rollout, checked the endpoints and the storefront, and
noted that the same fixes belong in the manifests._

### Guardrails

Edited in place with autosave: read-only `kubectl` and `helm` run, everything
else asks first.

![The OpenCode guardrails open in the workspace explorer, with the reminder that RBAC is the security boundary](docs/images/opencode-permission-settings.png)

### More of the page

| Build a cluster map                                                                                                   | Skills the agent wrote                                                                                              |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| ![The Build a cluster map capability, built, with its command ready to copy](docs/images/agentbridge-cluster-map.png) | ![A namespace map skill written in a session, with its path](docs/images/agentbridge-skill.png)                     |
| One command maps the cluster into a skill per namespace, so later sessions start already knowing it.                  | Every skill and agent in the workspace is listed, newest first, with where it came from.                            |
| **Reset, with the exact paths**                                                                                       | **A missing CLI is never installed for you**                                                                        |
| ![The Reset confirmation listing the files it restores](docs/images/agentbridge-reset.png)                            | ![Claude Code not installed, with the installation guide one click away](docs/images/agentbridge-not-installed.png) |
| The confirmation names every file it puts back; instructions and skills stay as they are.                             | AgentBridge only checks the `PATH`, then links the official installation guide.                                     |

## How it works

Each cluster and provider pair gets a persistent workspace:

```text
<userData>/agentbridge-sessions/<safe-cluster-id>/<provider-id>/
```

On first open, AgentBridge seeds the workspace with the provider's native
files. It only creates files that are missing, so your edits are never
overwritten.

| Provider           | Instructions file                 | Guardrails                                             | Command / skill                             |
| ------------------ | --------------------------------- | ------------------------------------------------------ | ------------------------------------------- |
| OpenCode           | `AGENTS.md`                       | `.opencode/opencode.json`                              | `.opencode/command/build-cluster-map.md`    |
| Claude Code        | `CLAUDE.md`                       | `.claude/settings.json`                                | `.claude/commands/build-cluster-map.md`     |
| GitHub Copilot CLI | `.github/copilot-instructions.md` | `.github/copilot/settings.json`                        | `.github/skills/build-cluster-map/SKILL.md` |
| OpenAI Codex CLI   | `AGENTS.md`                       | `.codex/config.toml`                                   | `.agents/skills/build-cluster-map/SKILL.md` |
| Pi                 | `AGENTS.md`                       | `.pi/extensions/kubectl-guard.ts`, `.pi/settings.json` | `.pi/prompts/build-cluster-map.md`          |

**Reset button** deletes and re-seeds exactly the "Guardrails" and
"Command / skill" columns above for the selected provider, discarding any
edits to those files. The instructions file, workspace skills and agents,
and anything else the agent created are preserved. The confirm dialog lists
the exact paths before removing anything.

A session is a Freelens terminal tab, which already carries the cluster's
`KUBECONFIG`. AgentBridge changes into the workspace and starts the CLI, and
the agent picks up its instruction and guardrail files as it would in any
project directory. The first terminal opened on a cluster may spend a moment
downloading Freelens' version-matched `kubectl`; the session command waits in
the terminal until the shell is ready.

**Ask AgentBridge** uses the same session launch, provider check, workspace
preparation, and terminal tab as **Open session**. The difference is that it
starts the CLI with a starter prompt about the selected Pod, Deployment, or
Event, and lets you switch the cluster's provider in the dialog; see
[Ask AgentBridge](docs/features/ask-agentbridge.md) and the
[demo video](docs/videos/ask-agentbridge-social.mp4).

## Configuration

Write cluster-specific notes into the instructions file, tune guardrails per
cluster, and set the probe timeout and editor command in
**Preferences → Extensions → Freelens Agent Bridge**. The
[configuration guide](docs/guide/configuration.md) covers it all, with a page
per provider:
[OpenCode](docs/guide/providers/opencode.md) ·
[Claude Code](docs/guide/providers/claude.md) ·
[Copilot CLI](docs/guide/providers/copilot.md) ·
[Codex CLI](docs/guide/providers/codex.md) ·
[Pi](docs/guide/providers/pi.md).

## Building from source

```sh
pnpm install
pnpm build   # or `pnpm dev` to rebuild and hot-reload on every change
```

Dev setup, testing, and debugging are in [CONTRIBUTING.md](./CONTRIBUTING.md).

## Learn more

- [Kubernetes AI Engineering using AgentBridge extension](https://leopoldocapuano.substack.com/p/kubernetes-ai-engineering-is-a-context?r=6laezn&utm_medium=ios)

Built by [@leo-capvano](https://github.com/leo-capvano) and the Freelens
community. Contributions welcome: see [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

[MIT](./LICENSE) © 2025-2026 Freelens Authors
