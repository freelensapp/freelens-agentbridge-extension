# 01: Launch a session with a starter prompt

**What to build:** A provider session can be launched interactively with an optional starter prompt already passed to the provider CLI as its first user message. This is the enabling prefactor for Ask AgentBridge: all five providers accept a starter prompt on POSIX shells and Windows PowerShell, while launches without one stay unchanged.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Each supported provider declares how it receives an interactive starter prompt: OpenCode `--prompt`, Claude Code as a positional argument after `--`, Copilot CLI `-i`, Codex CLI as a positional argument after its existing flags and `--`, and Pi as a positional argument after `--`.
- [ ] Session launch accepts an optional starter prompt and passes it through without changing existing launch timing, busy state, failure behavior, or calls with no starter prompt.
- [ ] Generated commands without a starter prompt are byte-for-byte unchanged.
- [ ] Starter prompts are passed as one literal shell argument, never interpolated, for POSIX and Windows PowerShell shells; quotes, `$`, backticks, `!`, `;`, `&`, `|`, newlines, and a leading `-` cannot alter the command.
- [ ] Unit tests cover all five providers and both shells, including special characters and a prompt beginning with `-`, and confirm launching without a prompt stays unchanged.
- [ ] The declared argument shape for each provider is checked against its current CLI reference, and any difference is resolved before moving on.
