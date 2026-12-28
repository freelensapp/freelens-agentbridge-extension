// React-free target and starter-prompt formatting for Ask AgentBridge, so the
// wording is tested without a DOM or host components.

export interface AskObject {
  readonly kind: string;
  readonly namespace?: string;
  readonly name: string;
}

export interface AskSubject {
  readonly kind: "Pod";
  readonly object: AskObject;
}

export interface AskTarget {
  /** "Pod shop/checkout". */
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
  }

  return undefined;
}
