/**
 * One Pi session, as far as Steward can tell: a separate process that loads the
 * extension and drives it over IPC. `../shared-service.test.ts` forks several,
 * because a single process cannot show whether state is shared between them.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import factory from "../index.js";

type Handler = (...args: unknown[]) => Promise<void> | void;

export type SessionRequest = { command: string } | { event: string };

export type SessionMessage =
  { type: "ready" } | { type: "done"; notifications: string[] } | { type: "widget"; line: string };

const report = (message: SessionMessage): void => {
  // A status bar read can still be finishing after the session has quit.
  if (process.connected) process.send?.(message);
};

let notifications: string[] = [];
let commands = new Map<string, Handler>();
let listeners = new Map<string, Handler>();

const ctx = {
  hasUI: true,
  ui: {
    notify: (message: string) => {
      notifications.push(message);
    },
    setWidget: (_key: string, lines: string[]) => {
      report({ type: "widget", line: lines.join("\n") });
    },
  },
};

/** What Pi does at startup, and again for `/new`, `/resume`, `/fork` and `/reload`. */
async function load(): Promise<void> {
  commands = new Map();
  listeners = new Map();
  factory({
    on: (event: string, handler: Handler) => {
      listeners.set(event, handler);
    },
    registerCommand: (name: string, options: { handler: Handler }) => {
      commands.set(name, options.handler);
    },
  } as unknown as ExtensionAPI);
  await listeners.get("session_start")?.({}, ctx);
}

process.on("message", (request: SessionRequest) => {
  void (async () => {
    notifications = [];
    if ("command" in request) {
      await commands.get(request.command)?.("", ctx);
    } else {
      await listeners.get("session_shutdown")?.({}, ctx);
      if (request.event === "replace") await load();
    }
    report({ type: "done", notifications });
    if ("event" in request && request.event === "quit") process.disconnect();
  })();
});

await load();
report({ type: "ready" });
