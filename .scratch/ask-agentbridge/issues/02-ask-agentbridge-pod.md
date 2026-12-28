# 02: Ask AgentBridge on a Pod

**What to build:** From any Pod's action menu or details toolbar, a user can choose **Ask AgentBridge**, edit a prefilled starter prompt in a dialog, press **Start**, and get a fresh session in the provider's workspace with that prompt as the CLI's first message. The dialog handles an unready provider by showing why Start is unavailable and offering the route to the AgentBridge page.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Pod rows and Pod details toolbars show an **Ask AgentBridge** menu item with the AgentBridge terminal icon and an accessible tooltip in the toolbar.
- [ ] Choosing it opens a modal dialog showing `About Pod <namespace>/<name>`, the selected provider's readiness, and an editable **Prompt** field prefilled with: “Investigate Pod &lt;namespace&gt;/&lt;name&gt; in the current cluster. Check its status, recent events, and container logs, then explain the likely cause and next steps.”
- [ ] The default contains only the Pod's identity, not live status, manifest, events, or logs; editing does not change the default; reopening the dialog starts from the default again.
- [ ] Start is disabled while the prompt is empty or whitespace, while the provider is being checked, when no provider is selected, when the CLI is missing, or when the version check errors.
- [ ] Unready states explain the status and offer **Open AgentBridge**, which closes the dialog and navigates to the AgentBridge page; it never chooses or installs a provider automatically.
- [ ] When the provider is ready, Start prepares the workspace and opens a fresh terminal tab titled `<provider name> · Pod <namespace>/<name>`, passing the trimmed edited prompt as the starter prompt; the dialog closes on success.
- [ ] A failed workspace preparation or launch shows an error inside the dialog, re-enables Start, and preserves the edited prompt; closing the dialog while Start is in flight lets the launch settle, reports a later failure as a notification, and cannot start a second launch.
- [ ] Cancel, Escape, and the host close control discard the prompt without launching anything; the prompt input, Start, and Cancel are disabled while Start is in flight.
- [ ] The menu item and dialog are contained by error boundaries, add no main-process or IPC changes, and work on the extension's current Freelens version floor.
- [ ] Tests cover the Pod target and default prompt, menu adapters and toolbar tooltip, every dialog state, Start success and failure, cancelled dialogs, default resets, and the extension's menu and dialog registrations; the runtime host stub exposes only the new host members needed.
