// React-free target and starter-prompt formatting for Ask AgentBridge, so the
// wording is tested without a DOM or host components.

export interface AskObject {
  readonly kind: string;
  readonly namespace?: string;
  readonly name: string;
}

export interface AskEvent {
  readonly reason?: string;
  readonly message: string;
}

export interface AskSubject {
  readonly kind: "Pod" | "Deployment" | "Event";
  // The object itself for Pod and Deployment; the involved object for Event.
  readonly object: AskObject;
  readonly event?: AskEvent;
}

export interface AskTarget {
  /** "Pod shop/checkout", "Deployment shop/checkout", or the involved kind for an Event. */
  readonly subjectLabel: string;
  readonly defaultPrompt: string;
}

function nonBlank(value: string | undefined): string | undefined {
  const trimmed = value?.trim();

  return trimmed ? trimmed : undefined;
}

export function askTarget(subject: AskSubject): AskTarget | undefined {
  const kind = nonBlank(subject.object.kind);
  const name = nonBlank(subject.object.name);

  if (!kind || !name) return undefined;

  const namespace = nonBlank(subject.object.namespace);
  const qualifiedName = namespace ? `${namespace}/${name}` : name;
  const subjectLabel = `${kind} ${qualifiedName}`;

  switch (subject.kind) {
    case "Pod":
      return {
        subjectLabel,
        defaultPrompt: `Investigate ${kind} ${qualifiedName} in the current cluster. Check its status, recent events, and container logs, then explain the likely cause and next steps.`,
      };
    case "Deployment":
      return {
        subjectLabel,
        defaultPrompt: `Investigate ${kind} ${qualifiedName} in the current cluster. Check its rollout status, ReplicaSets, Pods, and recent events, then explain any problems and next steps.`,
      };
    case "Event": {
      const message = subject.event?.message;

      if (!message?.trim()) return undefined;

      const reason = nonBlank(subject.event?.reason);
      const reported = reason ? `A recent event reported ${reason}: ${message}` : `A recent event reported: ${message}`;

      return {
        subjectLabel,
        defaultPrompt: `Investigate ${kind} ${qualifiedName}. ${reported}. Check the object's current state and recent events, then explain what happened and what to do next.`,
      };
    }
  }

  return undefined;
}
