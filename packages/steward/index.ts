/**
 * @jmcombs/pi-steward — Steward, the llama.cpp control panel for Pi.
 *
 * Steward is a single-page operator dashboard for the local `llama-server`
 * that backs Pi's llama.cpp provider. It answers four questions at a glance —
 * is the service up, which models are resident, is the box healthy, and what
 * is the server doing right now — and lets the operator act on all of them
 * without a terminal.
 *
 * This file is the extension's entry point. Pi loads it via jiti, so
 * TypeScript works without a build step. `/steward_start` brings up a loopback
 * server, `/steward_dashboard` opens it in a browser (starting it if needed), and
 * `/steward_stop` shuts it down. There is one server for the whole machine: any
 * Pi session can start or stop it, and every session's status bar shows the same
 * state. `/steward_initialize` connects the machine in the first place.
 * `STEWARD_PORT` chooses the port; a port that is already taken costs an
 * ephemeral one, not the dashboard.
 *
 * See:
 *   - CONTRIBUTING.md (project conventions)
 *   - TEMPLATE.md at the repo root (how this package was scaffolded)
 *   - https://pi.dev/docs/extensions
 */

import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { ConnectionContext } from "./core/llama-connection.js";
import type { StewardDataSource } from "./core/source.js";
import type { StewardServer } from "./server/index.js";
import { buildInitPrompt, setupScriptPath } from "./setup/init-prompt.js";

/**
 * The environment variable that moves the dashboard off its default port,
 * matching `scripts/dev.ts`. `0` asks the OS for any free port.
 */
const PORT_VARIABLE = "STEWARD_PORT";

/**
 * The server, when THIS process is the one running it. Never the answer to "is
 * Steward up?" — another session may be running it, so that question goes to
 * `./server/shared-service.ts`.
 */
let server: StewardServer | null = null;
/**
 * This process's starts and stops run one at a time on this chain, so a session
 * shutdown that lands mid-start stops the server that start produced instead of
 * missing it. The lock in `./server/shared-service.ts` does the same job between
 * processes.
 */
let queue: Promise<void> = Promise.resolve();

/** Compares two URLs ignoring a trailing slash or `/v1`, which mean the same server. */
function normalizeLoose(url: string): string {
  return url.trim().replace(/\/+$/u, "").replace(/\/v1$/u, "");
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function enqueue<T>(step: () => Promise<T>): Promise<T> {
  const next = queue.then(step);
  // One failed step must not poison the chain for the next command.
  queue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function isAddressInUse(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error)) return false;
  return (error as { code?: unknown }).code === "EADDRINUSE";
}

/**
 * The port the operator asked for, or `null` when they did not. Throws on a
 * value that is set but unusable, rather than quietly binding somewhere else.
 */
function configuredPort(): number | null {
  const raw = process.env[PORT_VARIABLE];
  if (raw === undefined || raw.trim() === "") return null;
  const port = Number.parseInt(raw.trim(), 10);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`${PORT_VARIABLE}=${raw} is not a port number between 0 and 65535`);
  }
  return port;
}

interface Dashboard {
  url: string;
  /** The preferred port, when it was taken and the server landed elsewhere. */
  displaced: number | null;
}

interface Launched extends Dashboard {
  instance: StewardServer;
}

/** Builds one fresh source, or `undefined` to let the server use its mock. */
type SourceFactory = () => StewardDataSource;

/**
 * A factory for the live source. Building it needs the connection, which we
 * resolve once from the command's context — inside Pi that reads the operator's
 * configured provider auth. Everything is imported lazily so the extension costs
 * nothing until the dashboard is actually asked for.
 *
 * Unconditional on purpose. This used to be gated behind `STEWARD_SOURCE=llama`,
 * which made the config wiring below unreachable unless the operator had opted
 * in *before* the machine was configured — so `/steward_initialize` followed by
 * `/steward_dashboard` in the same session showed a simulated dashboard, and only a fresh
 * Pi session ever showed the machine. The gate defeated the exact feature the
 * wiring exists to provide.
 *
 * A machine with nothing to read is not a reason to invent one: panels that
 * cannot be filled report themselves disconnected.
 */
async function sourceFactory(ctx: ConnectionContext): Promise<SourceFactory | undefined> {
  const { resolveLlamaConnection } = await import("./core/llama-connection.js");
  const { LlamaSource } = await import("./core/llama-source.js");
  const { createDisconnectedSource } = await import("./core/disconnected-source.js");
  const { createListenerProbe } = await import("./server/service-probe.js");
  const { createConfigWiring } = await import("./server/config-wiring.js");
  // Read the artifact before resolving the connection: its baseUrl decides
  // which server Steward watches, and the resolver needs it up front.
  const { readStewardConfig } = await import("./server/steward-config.js");
  const recorded = readStewardConfig();
  const connection = await resolveLlamaConnection(ctx, process.env, recorded?.baseUrl ?? null);
  const probeService = createListenerProbe();

  return () => {
    // Everything `steward.json` decides — the host collector, the service
    // control commands, the drift baseline, the log tail — comes from the
    // wiring, which reads the artifact now and keeps reading it as it changes.
    // That is what lets an operator run `/steward_initialize` with the dashboard
    // already open: the panels wire themselves up on the next repaint instead of
    // waiting for a new Pi session, and a config that is deleted takes its
    // collector and its buttons with it.
    //
    // A fresh wiring per source, for the same reason the collector was always
    // built per source: a start that fails to bind closes the source it was
    // handed (killing its collector and stopping its watcher), so a retry must
    // not reuse a spent one.
    const wiring = createConfigWiring();
    return new LlamaSource({
      connection,
      fallback: createDisconnectedSource(),
      probeService,
      ...wiring.parts,
      rewire: wiring.rewire,
    });
  };
}

/**
 * What Pi's llama.cpp provider config says **on disk**, or `null` when it cannot
 * be read.
 *
 * Pi resolves that file once at startup and keeps the value in memory, so an
 * edit made by `/steward_initialize` does not reach the running session — chat
 * keeps dialling the old address until Pi restarts. Comparing disk against the
 * live value is what lets the widget say "restart pi" instead of printing two
 * ports and leaving the operator to guess.
 *
 * Best-effort and read-only: a missing file, a changed shape, or anything else
 * simply yields `null` and the widget falls back to the vaguer wording.
 */
async function providerUrlOnDisk(): Promise<string | null> {
  try {
    const { readFileSync } = await import("node:fs");
    const { homedir } = await import("node:os");
    const { join } = await import("node:path");
    const raw = readFileSync(join(homedir(), ".pi", "agent", "auth.json"), "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const entry = (parsed as Record<string, unknown>)["llama.cpp"];
    if (typeof entry !== "object" || entry === null) return null;
    const env = (entry as Record<string, unknown>).env;
    const url =
      typeof env === "object" && env !== null
        ? (env as Record<string, unknown>).LLAMA_BASE_URL
        : undefined;
    return typeof url === "string" && url.trim() !== "" ? url.trim() : null;
  } catch {
    return null;
  }
}

async function launch(
  makeSource: SourceFactory | undefined,
  serviceId: string,
  port: number | null,
): Promise<Launched> {
  // Imported lazily so loading the extension costs nothing until the dashboard
  // is actually asked for.
  const { createStewardServer, DEFAULT_PORT } = await import("./server/index.js");
  const preferred = port ?? configuredPort() ?? DEFAULT_PORT;

  // A fresh source per attempt: a start that fails to bind closes the source it
  // was given, so the fallback attempt must not be handed a spent one.
  const first = createStewardServer({ port: preferred, source: makeSource?.(), serviceId });
  try {
    return { instance: first, url: await first.start(), displaced: null };
  } catch (error) {
    if (!isAddressInUse(error)) throw error;
  }

  // A particular port is a convenience, not a requirement: a dev server left
  // running holds it far more often than anything is actually wrong, and the
  // operator gets a URL either way.
  const fallback = createStewardServer({ port: 0, source: makeSource?.(), serviceId });
  try {
    return { instance: fallback, url: await fallback.start(), displaced: preferred };
  } catch (error) {
    throw new Error(
      `port ${preferred} is in use and no other port could be bound (${describe(error)})`,
    );
  }
}

/**
 * Runs the service in this process and records it for the other sessions. Call
 * with the service lock held and only once nothing else is running it.
 */
async function hostService(ctx: ConnectionContext, port: number | null): Promise<Dashboard> {
  const { writeServiceRecord } = await import("./server/shared-service.js");
  // Only reachable with a server still up if its record was deleted by hand.
  // Stopping one that is already stopped does nothing.
  await server?.stop();
  const id = randomUUID();
  const launched = await launch(await sourceFactory(ctx), id, port);
  server = launched.instance;
  try {
    writeServiceRecord({ id, url: launched.url, pid: process.pid });
  } catch (error) {
    // A server the other sessions cannot find is the state this all prevents.
    await launched.instance.stop();
    throw error;
  }
  return { url: launched.url, displaced: launched.displaced };
}

/** The one service, started here if no session is running it. */
function ensureService(ctx: ConnectionContext): Promise<Dashboard> {
  return enqueue(async () => {
    const { probeService, readServiceRecord, withServiceLock } = await import(
      "./server/shared-service.js"
    );
    return withServiceLock(async () => {
      const record = readServiceRecord();
      const state = record === null ? "down" : (await probeService(record)).state;
      if (record === null || state === "down") return hostService(ctx, null);
      if (state === "unresponsive") {
        throw new Error(`the service at ${record.url} (pid ${record.pid}) did not respond`);
      }
      return { url: record.url, displaced: null };
    });
  });
}

/**
 * Picks the service up after the session running it went away, on the same port
 * so an open browser tab reconnects. Does nothing if it was stopped on purpose,
 * or if another session got there first.
 */
function resumeService(ctx: ConnectionContext, abandoned: () => boolean): Promise<void> {
  return enqueue(async () => {
    const { probeService, readServiceRecord, withServiceLock } = await import(
      "./server/shared-service.js"
    );
    await withServiceLock(async () => {
      const record = readServiceRecord();
      if (record === null || (await probeService(record)).state !== "down") return;
      if (abandoned()) return;
      await hostService(ctx, Number(new URL(record.url).port));
    });
  });
}

/**
 * Stops the one service, whichever session is running it. Resolves `true` when
 * there was one to stop, `false` when there was not.
 */
function stopService(): Promise<boolean> {
  return enqueue(async () => {
    const { clearServiceRecord, readServiceRecord, requestServiceStop, withServiceLock } =
      await import("./server/shared-service.js");
    return withServiceLock(async () => {
      const record = readServiceRecord();
      const stoppedHere = await stopHosting();
      const stoppedElsewhere = record !== null && (await requestServiceStop(record));
      clearServiceRecord();
      return stoppedHere || stoppedElsewhere;
    });
  });
}

/** Stops the server only if this process is running it. */
async function stopHosting(): Promise<boolean> {
  const instance = server;
  server = null;
  if (instance === null || instance.url === null) return false;
  await instance.stop();
  return true;
}

/** Hands the URL to the platform's opener. Rejects if the opener cannot run. */
function openInBrowser(url: string): Promise<void> {
  const command =
    process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
  // `start` is a shell builtin on Windows, and its first argument is the
  // window title — hence the empty string before the URL.
  const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];

  return new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { stdio: "ignore", detached: true });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

export default function (pi: ExtensionAPI): void {
  // Starting the server and opening a browser are separate commands: an
  // operator on a headless box, or one who just wants the widget live, has no
  // use for a browser, and someone whose tab is closed should not have to stop
  // and restart the server to get it back.
  pi.registerCommand("steward_start", {
    description: "Start the Steward dashboard service, shared by every Pi session.",
    handler: async (_args, ctx) => {
      let dashboard: Dashboard;
      try {
        dashboard = await ensureService(ctx);
      } catch (error) {
        ctx.ui.notify(`Steward could not start: ${describe(error)}`, "error");
        return;
      }
      const where =
        dashboard.displaced === null
          ? `Steward is serving at ${dashboard.url}`
          : `Steward is serving at ${dashboard.url} — port ${dashboard.displaced} was already in use`;
      ctx.ui.notify(`${where}. Open it with /steward_dashboard.`, "info");
      void refreshWidget(ctx);
      trackService(ctx);
    },
  });

  pi.registerCommand("steward_dashboard", {
    description: "Open the Steward dashboard in your browser, starting it if needed.",
    handler: async (_args, ctx) => {
      let dashboard: Dashboard;
      try {
        dashboard = await ensureService(ctx);
      } catch (error) {
        ctx.ui.notify(`Steward could not start: ${describe(error)}`, "error");
        return;
      }

      const where =
        dashboard.displaced === null
          ? `Steward is serving at ${dashboard.url}`
          : `Steward is serving at ${dashboard.url} — port ${dashboard.displaced} was already in use`;
      // The URL goes out before the browser is touched, so a headless or
      // locked-down environment still gets something it can act on.
      ctx.ui.notify(where, "info");
      try {
        await openInBrowser(dashboard.url);
        void refreshWidget(ctx);
        trackService(ctx);
      } catch (error) {
        ctx.ui.notify(`Steward could not open a browser (${describe(error)})`, "warning");
      }
    },
  });

  pi.registerCommand("steward_stop", {
    description: "Stop the Steward dashboard service, whichever Pi session started it.",
    handler: async (_args, ctx) => {
      try {
        // Asked inside the queue, not before it: a start still in flight owns
        // a server this stop is responsible for, and the answer is only true
        // once that start has settled.
        const stopped = await stopService();
        ctx.ui.notify(stopped ? "Steward stopped." : "Steward is not running.", "info");
        void refreshWidget(ctx);
      } catch (error) {
        ctx.ui.notify(`Steward could not stop cleanly: ${describe(error)}`, "warning");
      }
    },
  });

  pi.registerCommand("steward_initialize", {
    description:
      "Connect this machine to Steward — review the local llama.cpp setup and propose the configuration it needs.",
    handler: async (_args, ctx) => {
      // Delivered as a message rather than a prompt template because the
      // helper's absolute path is only knowable at runtime: the package can be
      // installed anywhere, and templates substitute positional arguments only.
      // `display: false` keeps the instructions out of the transcript — they are
      // a brief for the model, not something the operator needs to read back.
      if (typeof pi.sendMessage !== "function") {
        ctx.ui.notify(
          "This Pi host cannot deliver the setup brief (sendMessage is unavailable).",
          "error",
        );
        return;
      }
      pi.sendMessage(
        {
          customType: "steward-initialize",
          content: buildInitPrompt(setupScriptPath()),
          display: false,
        },
        { triggerTurn: true },
      );
    },
  });

  /**
   * Re-reads the shared state for as long as the session lives, because another
   * session can start or stop the service at any time. While it is stopped this
   * is one small file read; while it is up, one loopback request that all
   * sessions share the answer to.
   */
  const trackService = (ctx: ExtensionContext): void => {
    if (widgetTimer !== null) return;
    widgetTimer = setInterval(() => void refreshWidget(ctx), WIDGET_POLL_MS);
    widgetTimer.unref?.();
  };

  const stopTracking = (): void => {
    if (widgetTimer === null) return;
    clearInterval(widgetTimer);
    widgetTimer = null;
  };

  // The footer chip. Refreshed on the timer above, and at once at the moments the
  // operator's eyes are on it: session start, and around each turn.
  //
  // Guarded on `hasUI` and on the method itself: Pi runs headless, and oh-my-pi
  // ships a subset shim, so the commands must keep working with no chip.
  const STATUS_WIDGET_KEY = "steward-status";
  /**
   * How often the bar re-reads, and so how far behind another session's start or
   * stop it can be. Slower than the dashboard's own poll: a status bar does not
   * need per-second resolution.
   */
  const WIDGET_POLL_MS = 4000;
  let widgetInFlight = false;
  let lastWidgetLine: string | null = null;
  let widgetTimer: ReturnType<typeof setInterval> | null = null;
  /** Set at session shutdown, after which this instance must not start anything. */
  let closed = false;
  /**
   * Whether this session has seen the service up since it was last stopped. Only
   * then may it resume one that vanished: a record left by a crash last week is
   * not a reason for a new session to start a dashboard nobody asked for.
   */
  let sawService = false;
  const refreshWidget = async (ctx: ExtensionContext): Promise<void> => {
    // Feature-detected, not gated on `hasUI`. `session_start` is emitted from
    // `bindExtensions` during startup, when the TUI may not have come up yet and
    // `hasUI` is still false — gating on it meant the chip did not appear until
    // the first turn ended. Setting a status headless is harmless: nothing
    // renders it.
    if (widgetInFlight) return;
    widgetInFlight = true;
    try {
      // Inside the `try`: a context whose session was replaced throws on access.
      if (typeof ctx.ui?.setWidget !== "function") return;
      const { formatStatusWidget, resolveGlyph } = await import("./core/status-widget.js");
      const { readStewardConfig } = await import("./server/steward-config.js");
      const glyph = resolveGlyph(process.env);

      const { probeService, readServiceRecord } = await import("./server/shared-service.js");
      let service = readServiceRecord();
      let status = service === null ? null : await probeService(service);
      if (status === null) sawService = false;
      else if (status.state !== "down") sawService = true;
      else if (sawService && !closed && ctx.hasUI) {
        // The session running it closed without anyone asking for a stop. Only
        // an interactive session takes over; a one-shot run would drop it again.
        await resumeService(ctx as unknown as ConnectionContext, () => closed);
        service = readServiceRecord();
        status = service === null ? null : await probeService(service);
      }
      const portalUrl =
        service === null || status === null || status.state === "down" ? null : service.url;
      const recorded = readStewardConfig();
      const stewardBaseUrl = recorded?.baseUrl ?? null;
      // Where Pi would send a chat.  when that cannot be established —
      // never the loopback default, which would render an unknown as a
      // plausible-looking misconfiguration.
      const { providerBaseUrlOrNull } = await import("./core/llama-connection.js");
      const providerBaseUrl = await providerBaseUrlOrNull(ctx as unknown as ConnectionContext);

      // The service's own reading. A stopped Steward has nothing to say about
      // llama.cpp.
      const snapshot = status?.state === "up" ? status.snapshot : null;

      // Does the file already say what Steward watches? If so the mismatch is a
      // stale session, not a bad config, and the fix is a restart.
      const onDisk = await providerUrlOnDisk();
      const providerFileAgrees =
        onDisk !== null &&
        stewardBaseUrl !== null &&
        normalizeLoose(onDisk) === normalizeLoose(stewardBaseUrl);

      const line = formatStatusWidget(
        {
          portalUrl,
          snapshot,
          providerBaseUrl,
          stewardBaseUrl,
          providerFileAgrees,
        },
        glyph,
      );
      // Repaint only on change. The poll below runs every few seconds and the
      // line is usually identical; redrawing it regardless would flicker the
      // editor for nothing.
      if (line !== lastWidgetLine) {
        lastWidgetLine = line;
        ctx.ui.setWidget(STATUS_WIDGET_KEY, [line], { placement: "aboveEditor" });
      }
    } catch {
      // Informational only: never let it disturb the loop. The previous line
      // stays on screen rather than being cleared to nothing.
    } finally {
      widgetInFlight = false;
    }
  };

  // `on` is not part of every host's extension API — oh-my-pi ships a subset
  // shim — so it is feature-detected rather than assumed. Without it a server
  // this session is running simply outlives it until the process exits.
  if (typeof pi.on === "function") {
    // No refresh below is awaited: a suspended session running the service must
    // not hold up this one while the request to it times out.
    pi.on("session_start", async (_event, ctx) => {
      // `/new`, `/resume`, `/fork` and `/reload` replace this extension inside
      // one process. A service that process was running went down with the old
      // instance, and it is this one's to bring back.
      const { readServiceRecord } = await import("./server/shared-service.js");
      if (readServiceRecord()?.pid === process.pid) sawService = true;
      trackService(ctx);
      void refreshWidget(ctx);
    });
    // Also around each turn, the next moments the operator looks at the footer.
    pi.on("turn_start", (_event, ctx) => {
      void refreshWidget(ctx);
    });
    pi.on("turn_end", (_event, ctx) => {
      void refreshWidget(ctx);
    });
    pi.on("session_shutdown", async () => {
      closed = true;
      stopTracking();
      // The record stays: this session is leaving, nobody asked for a stop, and
      // another open session picks the service up.
      await enqueue(stopHosting);
    });
  }
}
