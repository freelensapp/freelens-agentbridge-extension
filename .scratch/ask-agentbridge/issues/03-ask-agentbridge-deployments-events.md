# 03: Ask AgentBridge on Deployments and Events

**What to build:** The Ask AgentBridge action also works from Deployments and Events. Deployment prompts describe the Deployment's identity and typical checks; Event prompts focus on the object involved in the event and carry the event's reason and message. Events with no usable target or message do not show the action.

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] Deployment rows and details toolbars show **Ask AgentBridge** and open the same dialog with target `About Deployment <namespace>/<name>` and the default prompt: “Investigate Deployment &lt;namespace&gt;/&lt;name&gt; in the current cluster. Check its rollout status, ReplicaSets, Pods, and recent events, then explain any problems and next steps.”
- [ ] Event rows and details toolbars show **Ask AgentBridge** when the event has a non-blank message and an involved object with a non-empty kind and name.
- [ ] An Event dialog targets the involved object (kind and qualified name, omitting the namespace separator for cluster-scoped objects) and its default prompt names that object, includes the event's reason and message, and omits the reason separator cleanly when the reason is empty.
- [ ] An Event without a usable involved object or message renders no Ask AgentBridge item rather than an empty action.
- [ ] Existing Pod behavior stays unchanged, and each new target starts from its default prompt on every open.
- [ ] Tests cover Deployment and Event adapters, namespaced and cluster-scoped involved objects, optional reasons, missing-data Events, default prompt text, menu registrations, and the shared Start flow.
