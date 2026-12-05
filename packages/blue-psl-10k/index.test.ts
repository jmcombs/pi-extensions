/**
 * Smoke test — verifies the extension's default factory loads and registers
 * the footer via setFooter.
 */

import { readFileSync } from "node:fs";
import type {
  ExtensionAPI,
  ExtensionContext,
  SessionStartEvent,
} from "@earendil-works/pi-coding-agent";
import { describe, expect, it, vi } from "vitest";
import factory from "./index.js";

const execFileMock = vi.hoisted(() =>
  vi.fn((...args: unknown[]) => {
    const callback = args.find((arg) => typeof arg === "function") as
      | ((error: Error | null, stdout: string, stderr: string) => void)
      | undefined;
    callback?.(null, "", "");
  }),
);

vi.mock("node:child_process", () => ({
  execFile: (...args: unknown[]) => execFileMock(...args),
}));

interface BluePslThemeFile {
  appearance?: unknown;
}

function readBluePslTheme(): BluePslThemeFile {
  const parsed: unknown = JSON.parse(
    readFileSync(new URL("./themes/blue-psl-10k.json", import.meta.url), "utf8"),
  );
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("themes/blue-psl-10k.json must be an object");
  }
  return parsed as BluePslThemeFile;
}

interface RegistrationLog {
  events: string[];
  commands: string[];
  handlers: Map<string, (event: unknown, ctx: ExtensionContext) => unknown>;
  commandHandlers: Map<string, (args: string, ctx: ExtensionContext) => Promise<void>>;
}

function createApiStub(): { api: ExtensionAPI; log: RegistrationLog } {
  const log: RegistrationLog = {
    events: [],
    commands: [],
    handlers: new Map(),
    commandHandlers: new Map(),
  };

  const notImplemented = (method: string) => () => {
    throw new Error(`ExtensionAPI.${method} not implemented in test stub`);
  };

  const api = {
    on: ((event: string, handler?: (event: unknown, ctx: ExtensionContext) => unknown) => {
      log.events.push(event);
      if (handler) log.handlers.set(event, handler);
    }) as unknown as ExtensionAPI["on"],
    registerTool: notImplemented("registerTool"),
    registerCommand: ((
      name: string,
      command?: { handler?: (args: string, ctx: ExtensionContext) => Promise<void> },
    ) => {
      log.commands.push(name);
      if (command?.handler) log.commandHandlers.set(name, command.handler);
    }) as unknown as ExtensionAPI["registerCommand"],
    registerShortcut: notImplemented("registerShortcut"),
    registerFlag: notImplemented("registerFlag"),
    getFlag: notImplemented("getFlag"),
    registerMessageRenderer: notImplemented("registerMessageRenderer"),
    sendMessage: notImplemented("sendMessage"),
    sendUserMessage: notImplemented("sendUserMessage"),
    appendEntry: notImplemented("appendEntry"),
    setSessionName: notImplemented("setSessionName"),
    getSessionName: notImplemented("getSessionName"),
    setLabel: notImplemented("setLabel"),
    exec: notImplemented("exec"),
    getActiveTools: notImplemented("getActiveTools"),
    getAllTools: notImplemented("getAllTools"),
    setActiveTools: notImplemented("setActiveTools"),
    getCommands: notImplemented("getCommands"),
    setModel: notImplemented("setModel"),
  } as unknown as ExtensionAPI;

  return { api, log };
}

function createContextStub(): ExtensionContext {
  return {
    ui: {
      setFooter: vi.fn(),
      notify: vi.fn(),
      confirm: vi.fn(),
      onInput: vi.fn(),
    },
    sessionManager: {
      getBranch: () => [],
      getCwd: () => "/test",
    },
    getContextUsage: () => undefined,
    model: undefined,
  } as unknown as ExtensionContext;
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve();
  }
}

describe("@jmcombs/pi-blue-psl-10k", () => {
  it("exports a default factory function", () => {
    expect(typeof factory).toBe("function");
  });

  it("registers on session_start and a restore-footer command", () => {
    const { api, log } = createApiStub();
    factory(api);

    expect(log.events).toContain("session_start");
    expect(log.events).toContain("session_shutdown");
    expect(log.commands).toContain("blue-psl-restore-footer");
  });

  it("calls setFooter when session_start fires", () => {
    const { api, log } = createApiStub();
    factory(api);

    const handler = log.handlers.get("session_start");
    expect(handler).toBeDefined();

    const ctx = createContextStub();
    handler?.({ type: "session_start", reason: "startup" } satisfies SessionStartEvent, ctx);

    expect(ctx.ui.setFooter).toHaveBeenCalledOnce();
    log.handlers.get("session_shutdown")?.({}, ctx);
  });

  it("does not run git while rendering the footer", () => {
    const { api, log } = createApiStub();
    factory(api);

    const ctx = createContextStub();
    log.handlers.get("session_start")?.(
      { type: "session_start", reason: "startup" } satisfies SessionStartEvent,
      ctx,
    );
    expect(execFileMock).toHaveBeenCalled();
    execFileMock.mockClear();

    const setFooter = ctx.ui.setFooter as ReturnType<typeof vi.fn>;
    const footerFactory = setFooter.mock.calls[0]?.[0] as (
      tui: { invalidate(): void },
      theme: unknown,
    ) => { render(width: number): string[] };
    const component = footerFactory({ invalidate() {} }, {});
    component.render(80);
    component.render(40);

    expect(execFileMock).not.toHaveBeenCalled();
    log.handlers.get("session_shutdown")?.({}, ctx);
  });

  it("refreshes again when start interrupts an in-flight refresh", async () => {
    const held: Array<(error: Error | null, stdout: string, stderr: string) => void> = [];
    execFileMock.mockImplementation((...args: unknown[]) => {
      const callback = args.find((arg) => typeof arg === "function") as
        | ((error: Error | null, stdout: string, stderr: string) => void)
        | undefined;
      if (callback) held.push(callback);
    });

    const { api, log } = createApiStub();
    factory(api);
    const ctx = createContextStub();
    const start = log.handlers.get("session_start");
    start?.({ type: "session_start", reason: "startup" } satisfies SessionStartEvent, ctx);
    const firstWave = execFileMock.mock.calls.length;
    expect(firstWave).toBeGreaterThan(0);

    start?.({ type: "session_start", reason: "new" } satisfies SessionStartEvent, ctx);
    expect(execFileMock.mock.calls.length).toBe(firstWave);

    try {
      for (const callback of held.splice(0)) callback(new Error("held"), "", "");
      await vi.waitFor(() => {
        expect(execFileMock.mock.calls.length).toBeGreaterThan(firstWave);
      });
    } finally {
      log.handlers.get("session_shutdown")?.({}, ctx);
      execFileMock.mockImplementation((...args: unknown[]) => {
        const callback = args.find((arg) => typeof arg === "function") as
          | ((error: Error | null, stdout: string, stderr: string) => void)
          | undefined;
        callback?.(null, "", "");
      });
    }
  });

  it("stops git polling when the default footer is restored", async () => {
    vi.useFakeTimers();
    try {
      const { api, log } = createApiStub();
      factory(api);
      const ctx = createContextStub();
      log.handlers.get("session_start")?.(
        { type: "session_start", reason: "startup" } satisfies SessionStartEvent,
        ctx,
      );
      await flushMicrotasks();
      const settled = execFileMock.mock.calls.length;
      await flushMicrotasks();
      expect(execFileMock.mock.calls.length).toBe(settled);
      expect(settled).toBeGreaterThan(0);
      execFileMock.mockClear();

      const restore = log.commandHandlers.get("blue-psl-restore-footer");
      expect(restore).toBeDefined();
      await restore?.("", ctx);
      await vi.advanceTimersByTimeAsync(2000);

      expect(execFileMock).not.toHaveBeenCalled();
      log.handlers.get("session_shutdown")?.({}, ctx);
    } finally {
      vi.useRealTimers();
    }
  });

  it("declares appearance light", () => {
    expect(readBluePslTheme().appearance).toBe("light");
  });
});
