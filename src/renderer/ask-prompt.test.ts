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
});
