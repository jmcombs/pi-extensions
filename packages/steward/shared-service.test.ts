/**
 * Steward is one service for the whole machine, so these tests run several real
 * processes against one config directory. Each is a stand-in for a Pi session
 * (`__fixtures__/session.ts`) running the real extension and the real server.
 *
 * Nothing here can reach the operator's own Steward or `llama-server`: every
 * process gets its own HOME and config, a free port, and a closed llama port.
 */

import { type ChildProcess, fork } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";
import { describe, it } from "vitest";
import type { SessionMessage, SessionRequest } from "./__fixtures__/session.js";

const SESSION = fileURLToPath(new URL("./__fixtures__/session.ts", import.meta.url));
/** Longer than the status bar's 4 s poll, with room for a slow CI machine. */
const SETTLE_MS = 15_000;
/** Two polls: long enough for a session to do something it should not. */
const TWO_POLLS_MS = 8500;

interface Session {
  pid: number;
  /** Runs a slash command and returns what it told the operator. */
  run(command: string): Promise<string>;
  /** What the status bar says now, without colours. */
  bar(): string;
  /** Closes the session the way Pi does. */
  quit(): Promise<void>;
  /** `/new`: the extension is replaced, the process stays. */
  replace(): Promise<void>;
  signal(signal: NodeJS.Signals): void;
}

interface Machine {
  /** The record every session on this machine reads. */
  record: string;
  open(): Promise<Session>;
}

/** One pretend computer: sessions opened on it share a HOME, and nothing else does. */
async function newMachine(
  onTestFinished: (cleanup: () => Promise<void>) => void,
): Promise<Machine> {
  const home = await mkdtemp(path.join(tmpdir(), "steward-shared-"));
  const children: ChildProcess[] = [];
  onTestFinished(async () => {
    for (const child of children) child.kill("SIGKILL");
    await rm(home, { recursive: true, force: true });
  });
  return {
    record: path.join(home, "steward", "service.json"),
    open: () => {
      const child = fork(SESSION, {
        execArgv: ["--import", "tsx"],
        env: {
          // No PATH, so no browser opens and no `lsof` runs.
          PATH: "",
          HOME: home,
          TMPDIR: tmpdir(),
          STEWARD_CONFIG: path.join(home, "steward", "steward.json"),
          STEWARD_LOG_FILE: path.join(home, "absent.log"),
          STEWARD_PORT: "0",
          LLAMA_BASE_URL: "http://127.0.0.1:1",
        },
      });
      children.push(child);
      return openSession(child);
    },
  };
}

async function openSession(child: ChildProcess): Promise<Session> {
  let bar = "";
  let settle: ((notifications: string[]) => void) | null = null;
  const ready = new Promise<void>((resolve, reject) => {
    child.once("exit", (code) => reject(new Error(`the session exited early (${code})`)));
    child.on("message", (message: SessionMessage) => {
      if (message.type === "ready") resolve();
      else if (message.type === "widget") bar = stripVTControlCharacters(message.line);
      else settle?.(message.notifications);
    });
  });
  const ask = (request: SessionRequest): Promise<string> =>
    new Promise<string>((resolve) => {
      settle = (notifications) => resolve(notifications.join("\n"));
      child.send(request);
    });

  await ready;
  if (child.pid === undefined) throw new Error("the session has no pid");
  return {
    pid: child.pid,
    run: (command) => ask({ command }),
    bar: () => bar,
    quit: async () => {
      const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
      await ask({ event: "quit" });
      await exited;
    },
    replace: async () => {
      await ask({ event: "replace" });
    },
    signal: (signal) => {
      child.kill(signal);
    },
  };
}

function urlIn(message: string): string {
  const url = /http:\/\/127\.0\.0\.1:\d+/u.exec(message)?.[0];
  if (url === undefined) throw new Error(`no URL in: ${message}`);
  return url;
}

function portOf(url: string): string {
  return `:${new URL(url).port}`;
}

async function isServing(url: string): Promise<boolean> {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(2000) })).ok;
  } catch {
    return false;
  }
}

async function until(what: string, check: () => boolean | Promise<boolean>): Promise<void> {
  const deadline = Date.now() + SETTLE_MS;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`timed out waiting until ${what}`);
    await delay(50);
  }
}

describe.concurrent("the shared Steward service", { timeout: 60_000 }, () => {
  it("shows in every session, and any session can stop it", async ({ expect, onTestFinished }) => {
    const machine = await newMachine(onTestFinished);
    const [a, b] = await Promise.all([machine.open(), machine.open()]);
    await until("both bars say stopped", () =>
      [a, b].every((session) => session.bar().includes("stopped")),
    );

    const url = urlIn(await a.run("steward_start"));
    await until("both bars show the service", () =>
      [a, b].every((session) => session.bar().includes(portOf(url))),
    );
    expect(urlIn(await b.run("steward_start"))).toBe(url);

    expect(await b.run("steward_stop")).toBe("Steward stopped.");
    expect(await isServing(url)).toBe(false);
    await until("both bars say stopped", () =>
      [a, b].every((session) => session.bar().trim().endsWith("Steward \u{E0B0} stopped \u{E0B0}")),
    );
    expect(await a.run("steward_stop")).toBe("Steward is not running.");

    // Stopped means stopped: neither session may bring it back on its own.
    await delay(TWO_POLLS_MS);
    expect(await isServing(url)).toBe(false);
  });

  it("starts one service when sessions start it at the same moment", async ({
    expect,
    onTestFinished,
  }) => {
    const machine = await newMachine(onTestFinished);
    const sessions = await Promise.all([machine.open(), machine.open(), machine.open()]);

    const urls = await Promise.all(
      sessions.map(async (session) => urlIn(await session.run("steward_start"))),
    );

    expect(new Set(urls).size).toBe(1);
  });

  it("moves to another open session when the one running it closes", async ({
    expect,
    onTestFinished,
  }) => {
    const machine = await newMachine(onTestFinished);
    const [a, b] = await Promise.all([machine.open(), machine.open()]);
    const url = urlIn(await a.run("steward_start"));
    await until("the other bar shows the service", () => b.bar().includes(portOf(url)));

    await a.quit();
    // The same address, so a browser tab left open reconnects.
    await until("the other session serves it", () => isServing(url));

    expect(await b.run("steward_stop")).toBe("Steward stopped.");
    expect(await isServing(url)).toBe(false);
  });

  it("survives /new in the session running it", async ({ expect, onTestFinished }) => {
    const machine = await newMachine(onTestFinished);
    const a = await machine.open();
    const url = urlIn(await a.run("steward_start"));

    await a.replace();
    await until("the replaced session serves it again", () => isServing(url));

    expect(await a.run("steward_stop")).toBe("Steward stopped.");
  });

  it("stays down after the last session closes, until someone starts it", async ({
    expect,
    onTestFinished,
  }) => {
    const machine = await newMachine(onTestFinished);
    const a = await machine.open();
    const url = urlIn(await a.run("steward_start"));
    await a.quit();
    expect(existsSync(machine.record)).toBe(true);

    const later = await machine.open();
    await delay(TWO_POLLS_MS);
    expect(await isServing(url)).toBe(false);
    expect(later.bar()).toContain("stopped");
    expect(await isServing(urlIn(await later.run("steward_start")))).toBe(true);
  });

  it("does not claim a stop it could not make", async ({ expect, onTestFinished }) => {
    const machine = await newMachine(onTestFinished);
    const [a, b] = await Promise.all([machine.open(), machine.open()]);
    const url = urlIn(await a.run("steward_start"));

    // Ctrl-Z: the port is still held, but nobody answers.
    a.signal("SIGSTOP");
    expect(await b.run("steward_stop")).toContain(`(pid ${a.pid}) did not respond`);
    // Still on record: a stop that failed must not make the sessions forget the service.
    expect(existsSync(machine.record)).toBe(true);
    a.signal("SIGCONT");

    // The first request is still queued on the port, so once awake the session may
    // carry it out before this one arrives. Either answer is then true.
    expect(["Steward stopped.", "Steward is not running."]).toContain(await b.run("steward_stop"));
    expect(await isServing(url)).toBe(false);
  });
});
