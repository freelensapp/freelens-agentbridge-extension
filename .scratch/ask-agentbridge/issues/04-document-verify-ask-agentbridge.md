# 04: Document and verify Ask AgentBridge

**What to build:** Ask AgentBridge is documented for users and maintainers, the completed backlog item is removed, and the initial-prompt flow has been verified in Freelens dev against a kind cluster and the installed provider CLIs.

**Blocked by:** 02, 03

**Status:** ready-for-agent

- [ ] README describes **Ask AgentBridge** in the quick start and shows how it relates to **Open session**.
- [ ] A feature document explains the resource action, dialog states, default prompts, fresh-session behavior, and that the starter prompt appears in terminal and process arguments and shell history and is never stored by AgentBridge.
- [ ] Architecture notes cover the renderer modules, provider initial-prompt declarations, command construction with literal quoting, and the Ask data flow.
- [ ] The completed Ask AgentBridge item is removed from the backlog; glossary terms **Ask AgentBridge** and **Starter prompt** remain accurate.
- [ ] Manual smoke in Freelens dev with a kind cluster verifies Pod, Deployment, and Event actions; editing and starting; provider-unready states and Open AgentBridge; Cancel, Escape, and default reset; workspace preparation, terminal title, and first message.
- [ ] Each installed provider CLI's initial-prompt invocation is confirmed, especially a prompt beginning with `-`; any provider not installed is checked against its current CLI reference and noted, and any non-obvious argument or quoting rule is recorded as a gotcha and reflected in the provider declarations.
