// Minimal stub of `@freelensapp/extensions` for unit tests.
//
// The published package is a shim that reads `Common`, `Main` and `Renderer`
// off `globalThis.FreelensExtensionApi`, which the Freelens host sets before it
// loads an extension. A Vitest process has no host, so importing the real
// package throws. `vitest.config.ts` aliases the import to this file instead.
// The package ships no mocks of its own to use in its place.
//
// Only the surface the tests exercise is stubbed here, and only at runtime: the
// tests are type-checked against the real declaration of the package. Extend it
// as the tests need more of the host API; a test that needs a member to behave
// differently mocks the module itself with `vi.mock`.
import { createElement, useEffect } from "react";
import { vi } from "vitest";

class LensExtension {
  onActivate() {}
  onDeactivate() {}
}

// The host's `Ipc` classes are singletons per subclass, created with the
// extension instance.
class Ipc {
  static createInstance() {
    return new this();
  }

  static resetInstance() {}
}

function Icon(props: Record<string, any>) {
  const {
    material,
    svg,
    tooltip,
    interactive,
    className,
    "aria-hidden": ariaHidden,
    "aria-label": ariaLabel,
    onClick,
  } = props;

  return createElement("i", {
    className,
    "aria-hidden": ariaHidden,
    "aria-label": ariaLabel,
    "data-material": material,
    "data-svg": typeof svg === "string" ? "true" : undefined,
    "data-tooltip": typeof tooltip === "string" ? tooltip : undefined,
    "data-interactive": interactive ? "true" : undefined,
    onClick,
  });
}

// Renders its children in a native button, so tests can find and click it by
// its label; `href` makes it a link, as the host's does.
function Button({ label, children, href, onClick, disabled, waiting }: Record<string, any>) {
  return href
    ? createElement("a", { href }, label, children)
    : createElement(
        "button",
        {
          type: "button",
          onClick,
          disabled,
          "data-waiting": typeof waiting === "boolean" ? String(waiting) : undefined,
        },
        label,
        children,
      );
}

function MenuItem({ children, onClick }: Record<string, any>) {
  return createElement("li", { role: "menuitem", onClick }, children);
}

function Dialog({ isOpen, close, children }: Record<string, any>) {
  useEffect(() => {
    if (!isOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.code === "Escape") close?.();
    };

    document.body.addEventListener("keydown", onKeyDown);
    return () => document.body.removeEventListener("keydown", onKeyDown);
  }, [isOpen, close]);

  return isOpen ? createElement("div", { "data-testid": "host-dialog" }, children) : null;
}

function Avatar({ title }: { title: string }) {
  return createElement("span", { "data-avatar": title });
}

class Pod {
  static kind = "Pod";
  static apiBase = "/api/v1/pods";
}

class Deployment {
  static kind = "Deployment";
  static apiBase = "/apis/apps/v1/deployments";
}

class KubeEvent {
  static kind = "Event";
  static apiBase = "/api/v1/events";
}

function apiVersionFromApiBase(apiBase: string | undefined): string | undefined {
  if (!apiBase) return undefined;

  const named = apiBase.match(/^\/apis\/([^/]+)\/([^/]+)\//);
  if (named) return `${named[1]}/${named[2]}`;

  return apiBase.match(/^\/api\/([^/]+)\//)?.[1];
}

function menuItemFor(
  kubeObjectClass: { kind?: string; apiBase?: string },
  registration: { MenuItem: unknown; apiVersions?: readonly string[]; visible?: unknown },
) {
  const apiVersions = registration.apiVersions
    ? [...registration.apiVersions]
    : [apiVersionFromApiBase(kubeObjectClass.apiBase)].filter(Boolean);

  if (!kubeObjectClass.kind || apiVersions.length === 0) {
    throw new Error("menuItemFor: the class has no static kind or parseable apiBase");
  }

  return {
    kind: kubeObjectClass.kind,
    apiVersions,
    components: { MenuItem: registration.MenuItem },
    ...(registration.visible === undefined ? {} : { visible: registration.visible }),
  };
}

export const Main = {
  LensExtension,
  Ipc,
};

export const Renderer = {
  LensExtension,
  Ipc,
  Catalog: {
    getActiveCluster: vi.fn(),
  },
  K8sApi: {
    Pod,
    Deployment,
    KubeEvent,
    menuItemFor,
  },
  Component: {
    Icon,
    Button,
    MenuItem,
    Dialog,
    Avatar,
    createTerminalTab: vi.fn(() => ({ id: "tab-1" })),
    terminalStore: {
      sendCommand: vi.fn(async () => {}),
      getTerminalApi: vi.fn(() => ({ isReady: true })),
    },
    Notifications: {
      ok: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
    },
  },
};

export const Common = {
  App: {
    isWindows: false,
    isMac: false,
    isLinux: true,
  },
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
};
