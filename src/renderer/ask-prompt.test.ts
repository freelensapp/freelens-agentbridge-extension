import { describe, expect, it } from "vitest";
import { askTarget } from "./ask-prompt";

describe("askTarget", () => {
  it("builds a namespaced Pod target with a starter prompt that names only its identity", () => {
    expect(askTarget({ kind: "Pod", object: { kind: "Pod", namespace: "shop", name: "checkout" } })).toEqual({
      subjectLabel: "Pod shop/checkout",
      defaultPrompt:
        "Investigate Pod shop/checkout in the current cluster. Check its status, recent events, and container logs, then explain the likely cause and next steps.",
    });
  });

  it("omits the namespace separator for a cluster-scoped object", () => {
    expect(askTarget({ kind: "Pod", object: { kind: "Pod", name: "checkout" } })).toEqual({
      subjectLabel: "Pod checkout",
      defaultPrompt:
        "Investigate Pod checkout in the current cluster. Check its status, recent events, and container logs, then explain the likely cause and next steps.",
    });

    expect(askTarget({ kind: "Pod", object: { kind: "Pod", namespace: "  ", name: "checkout" } })).toEqual({
      subjectLabel: "Pod checkout",
      defaultPrompt:
        "Investigate Pod checkout in the current cluster. Check its status, recent events, and container logs, then explain the likely cause and next steps.",
    });
  });

  it("returns no target without an object kind or name", () => {
    expect(askTarget({ kind: "Pod", object: { kind: " ", namespace: "shop", name: "checkout" } })).toBeUndefined();
    expect(askTarget({ kind: "Pod", object: { kind: "Pod", namespace: "shop", name: " " } })).toBeUndefined();
  });

  it("builds a Deployment target with the rollout-focused starter prompt", () => {
    expect(
      askTarget({ kind: "Deployment", object: { kind: "Deployment", namespace: "shop", name: "checkout" } }),
    ).toEqual({
      subjectLabel: "Deployment shop/checkout",
      defaultPrompt:
        "Investigate Deployment shop/checkout in the current cluster. Check its rollout status, ReplicaSets, Pods, and recent events, then explain any problems and next steps.",
    });

    expect(askTarget({ kind: "Deployment", object: { kind: "Deployment", name: "checkout" } })).toEqual({
      subjectLabel: "Deployment checkout",
      defaultPrompt:
        "Investigate Deployment checkout in the current cluster. Check its rollout status, ReplicaSets, Pods, and recent events, then explain any problems and next steps.",
    });
  });

  it("builds an Event target around its involved object, reason, and message", () => {
    expect(
      askTarget({
        kind: "Event",
        object: { kind: "Pod", namespace: "shop", name: "checkout" },
        event: { reason: "BackOff", message: "Back-off restarting failed container" },
      }),
    ).toEqual({
      subjectLabel: "Pod shop/checkout",
      defaultPrompt:
        "Investigate Pod shop/checkout. A recent event reported BackOff: Back-off restarting failed container. Check the object's current state and recent events, then explain what happened and what to do next.",
    });
  });

  it("omits the namespace for a cluster-scoped involved object and the reason separator when the reason is empty", () => {
    expect(
      askTarget({
        kind: "Event",
        object: { kind: "Node", name: "node-1" },
        event: { message: "Node lost connection" },
      }),
    ).toEqual({
      subjectLabel: "Node node-1",
      defaultPrompt:
        "Investigate Node node-1. A recent event reported: Node lost connection. Check the object's current state and recent events, then explain what happened and what to do next.",
    });

    for (const reason of ["", "   "]) {
      expect(
        askTarget({
          kind: "Event",
          object: { kind: "Pod", namespace: "shop", name: "checkout" },
          event: { reason, message: "Back-off restarting failed container" },
        })?.defaultPrompt,
      ).toContain("A recent event reported: Back-off restarting failed container.");
    }
  });

  it("keeps newlines already in an Event's message", () => {
    const target = askTarget({
      kind: "Event",
      object: { kind: "Pod", namespace: "shop", name: "checkout" },
      event: { reason: "Failed", message: "first line\nsecond line" },
    });

    expect(target?.defaultPrompt).toContain("A recent event reported Failed: first line\nsecond line.");
  });

  it("returns no target for an Event without a message or usable involved object", () => {
    const involved = { kind: "Pod", namespace: "shop", name: "checkout" };

    expect(askTarget({ kind: "Event", object: involved })).toBeUndefined();
    expect(
      askTarget({ kind: "Event", object: involved, event: { reason: "BackOff", message: "   " } }),
    ).toBeUndefined();
    expect(
      askTarget({ kind: "Event", object: { kind: " ", namespace: "shop", name: "checkout" }, event: { message: "x" } }),
    ).toBeUndefined();
    expect(
      askTarget({ kind: "Event", object: { kind: "Pod", namespace: "shop", name: " " }, event: { message: "x" } }),
    ).toBeUndefined();
  });
});
