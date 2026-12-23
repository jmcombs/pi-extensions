/**
 * How every Pi session on the machine agrees on ONE dashboard service.
 *
 * The dashboard runs inside a Pi process, so on its own a session can only know
 * about the server it started itself. Pi has no API for sharing state between
 * sessions, so this module supplies the three things they need in common:
 *
 *   - **A record** (`service.json`, beside `steward.json`) saying where the
 *     service is. It is removed only by an explicit stop. A session that merely
 *     exits leaves it behind, which is how the others tell "stopped" from "the
 *     session that was running it closed" — see `resumeService` in `../index.ts`.
 *   - **A lock**, held across every start and stop, so two sessions starting at
 *     once end up with one server.
 *   - **Two requests** to whichever session is running it: read the state, and
 *     stop. Both carry the record's `id`, so an unrelated program that has since
 *     taken the port is never mistaken for Steward, and a web page cannot stop
 *     the service.
 *
 * A record is a claim, never proof: every reader probes before believing it.
 */

import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import type { Snapshot } from "../core/types.js";
import { stewardConfigPath } from "./steward-config.js";

/** Reads the service's state. Answers only a request carrying its id. */
export const SERVICE_PATH = "/api/steward";
/** Stops the service, whichever session is running it. */
export const SERVICE_STOP_PATH = "/api/steward/stop";
/** Names the instance a request is meant for. */
export const SERVICE_ID_HEADER = "x-steward-id";

/** Longer than the server's own wait for a snapshot, so silence means a hung process. */
const REQUEST_TIMEOUT_MS = 3000;
/** How long an accepted stop may take to release the port. */
const STOP_DEADLINE_MS = 5000;
const STOP_POLL_MS = 50;
/** A lock this old, with nobody refreshing it, belonged to a process that died. */
const LOCK_STALE_MS = 10_000;
const LOCK_RETRY_MS = 100;
/** Outlasts {@link LOCK_STALE_MS}, so a dead holder delays a command, not fails it. */
const LOCK_RETRIES = 150;

export interface ServiceRecord {
  /** Random per start. Also the secret the two requests carry. */
  id: string;
  /** `http://127.0.0.1:<port>` */
  url: string;
  /** The Pi process running the service. */
  pid: number;
}

export type ServiceStatus =
  | { state: "up"; snapshot: Snapshot | null }
  /** Something holds the port but did not answer: a suspended or hung session. */
  | { state: "unresponsive" }
  | { state: "down" };

function recordPath(): string {
  return join(dirname(stewardConfigPath()), "service.json");
}

/** The recorded service, or `null` when there is none this module could have written. */
export function readServiceRecord(): ServiceRecord | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(recordPath(), "utf8"));
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const { id, url, pid } = parsed as Record<string, unknown>;
  if (typeof id !== "string" || typeof url !== "string" || typeof pid !== "number") return null;
  if (!/^http:\/\/127\.0\.0\.1:\d+$/u.test(url)) return null;
  return { id, url, pid };
}

export function writeServiceRecord(record: ServiceRecord): void {
  // Renamed into place: another session may be reading at any moment.
  const temporary = `${recordPath()}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(record)}\n`, { mode: 0o600 });
  renameSync(temporary, recordPath());
}

export function clearServiceRecord(): void {
  rmSync(recordPath(), { force: true });
}

/** Runs `step` while no other session can start or stop the service. */
export async function withServiceLock<T>(step: () => Promise<T>): Promise<T> {
  const { lock } = await import("proper-lockfile");
  mkdirSync(dirname(recordPath()), { recursive: true, mode: 0o700 });
  const release = await lock(recordPath(), {
    // The record itself usually does not exist yet.
    realpath: false,
    stale: LOCK_STALE_MS,
    retries: {
      retries: LOCK_RETRIES,
      factor: 1,
      minTimeout: LOCK_RETRY_MS,
      maxTimeout: LOCK_RETRY_MS,
    },
    // The default throws from a timer, which would take Pi down with it.
    onCompromised: () => undefined,
  });
  try {
    return await step();
  } finally {
    // Rejects only if the lock was lost, and then there is nothing to release.
    await release().catch(() => undefined);
  }
}

interface Reply {
  status: number;
  body: string;
}

/**
 * `node:http` rather than `fetch`: Pi can route `fetch` through a proxy, and a
 * proxy's error page would read as "the service is down".
 */
function send(record: ServiceRecord, method: "GET" | "POST", path: string): Promise<Reply> {
  return new Promise<Reply>((resolve, reject) => {
    const req = request(
      `${record.url}${path}`,
      {
        method,
        agent: false,
        headers: { [SERVICE_ID_HEADER]: record.id },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk: string) => {
          body += chunk;
        });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.end();
  });
}

function isRefused(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ECONNREFUSED";
}

/** Asks the recorded service for its state. Never rejects. */
export async function probeService(record: ServiceRecord): Promise<ServiceStatus> {
  try {
    const reply = await send(record, "GET", SERVICE_PATH);
    // Anything but 200 is some other program on a port Steward used to hold.
    if (reply.status !== 200) return { state: "down" };
    const { snapshot } = JSON.parse(reply.body) as { snapshot: Snapshot | null };
    return { state: "up", snapshot };
  } catch (error) {
    return { state: isRefused(error) ? "down" : "unresponsive" };
  }
}

/**
 * Stops the recorded service and waits until it is really gone. Resolves
 * `false` when it was not running, and rejects when it is but would not stop.
 */
export async function requestServiceStop(record: ServiceRecord): Promise<boolean> {
  const stuck = `the service at ${record.url} (pid ${record.pid}) did not respond`;
  try {
    const reply = await send(record, "POST", SERVICE_STOP_PATH);
    if (reply.status !== 202) return false;
  } catch (error) {
    if (isRefused(error)) return false;
    // A connection cut short can mean the service stopped while this request
    // was arriving, so look before reporting a failure.
    if ((await probeService(record)).state !== "down") throw new Error(stuck);
    return true;
  }
  const deadline = Date.now() + STOP_DEADLINE_MS;
  while ((await probeService(record)).state !== "down") {
    if (Date.now() >= deadline) throw new Error(stuck);
    await delay(STOP_POLL_MS);
  }
  return true;
}
