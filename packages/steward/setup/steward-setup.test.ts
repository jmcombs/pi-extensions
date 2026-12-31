/**
 * The `/steward_initialize` helper script. It is the part of the skill that must
 * not be improvised: the consent hashes Steward matches against, the file mode
 * the reader refuses without, the atomic write, and the measurements that decide
 * whether a collector really streams.
 *
 * It is exercised as a real subprocess, the way the skill invokes it, so the
 * argument parsing and exit codes are proven too — a helper the model calls and
 * whose non-zero exit it never sees is worse than no helper.
 *
 * The load-bearing invariant is the last test in this file: the hash the script
 * writes MUST equal `hashCommand` from the server's config reader. If the two
 * ever diverge, every gauge and every button goes silently dark.
 */

import { type SpawnSyncReturns, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { diffLaunchArgv } from "../core/drift.js";
import { hashCommand } from "../server/steward-config.js";
import { diffRecordedArgv } from "./steward-setup.mjs";

const SCRIPT = join(import.meta.dirname, "steward-setup.mjs");
/** The controllable fake producer the host collector's own tests use. */
const PRODUCER = join(
  import.meta.dirname,
  "..",
  "server",
  "__fixtures__",
  "host-collector",
  "producer.mjs",
);

const COMPLIANT_ARGV = [
  "/opt/homebrew/bin/llama-server",
  "--models-dir",
  "/models",
  "--metrics",
  "--host",
  "127.0.0.1",
  "--port",
  "8080",
];

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "steward-skill-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

interface Run {
  status: number;
  stdout: string;
  stderr: string;
}

function run(args: string[], input?: string): Run {
  const result: SpawnSyncReturns<string> = spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: "utf8",
    input: input ?? "",
  });
  return { status: result.status ?? -1, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

/** Writes a JSON document into the temp dir and returns its path. */
function fixture(name: string, value: unknown): string {
  const path = join(dir, name);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

/**
 * A collector that repeats one line forever. A shell, because `--seconds` counts from
 * the spawn and a busy machine can take most of a second to start Node.
 */
function repeating(line: Record<string, unknown>): string[] {
  const loop = "while :; do printf '%s\\n' \"$0\"; sleep 0.02; done";
  return ["/bin/sh", "-c", loop, JSON.stringify(line)];
}

const READING = { schema: "steward.hostmetrics/1", ts: 1, ramUsedGB: 64, ramTotalGB: 128 };

/** A minimal, valid proposal whose collector streams. */
function proposal(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    memoryTopology: "unified",
    hostCollector: { command: repeating(READING), intervalMs: 20 },
    ...overrides,
  };
}

describe("usage", () => {
  it("prints the subcommands and exits 0", () => {
    const result = run(["help"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("probe-collector");
    expect(result.stdout).toContain("apply");
  });

  it("exits 2 with the usage text on an unknown subcommand", () => {
    const result = run(["frobnicate"]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("unknown subcommand: frobnicate");
  });
});

describe("check-argv", () => {
  it("passes a compliant router argv", () => {
    const result = run(["check-argv", "--argv-json", fixture("argv.json", COMPLIANT_ARGV)]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("router mode");
    expect(result.stdout).not.toContain("FAIL");
  });

  it("fails, and names each breach, on a non-compliant argv", () => {
    const argv = [
      "llama-server",
      "-m",
      "/models/a.gguf",
      "--no-slots",
      "--log-file",
      "/tmp/llama.log",
    ];
    const result = run(["check-argv", "--argv-json", fixture("argv.json", argv)]);
    expect(result.status).toBe(1);
    // Single-model mode, the missing metrics flag, disabled slots and the
    // log-file trap are four independent breaches; all four must be reported,
    // not just the first.
    expect(result.stdout).toContain("not router mode");
    expect(result.stdout).toContain("--metrics is missing");
    expect(result.stdout).toContain("--no-slots disables");
    expect(result.stdout).toContain("--log-file is present");
  });

  it("catches the log-file trap in its environment-variable spelling", () => {
    const argv = [
      "env",
      "LLAMA_ARG_LOG_FILE=/tmp/x.log",
      "llama-server",
      "--models-dir",
      "/m",
      "--metrics",
    ];
    const result = run(["check-argv", "--argv-json", fixture("argv.json", argv)]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("--log-file is present");
  });

  it("reads the argv of a live process", () => {
    const result = run(["check-argv", "--pid", String(process.pid)]);
    // This process is not a compliant llama-server, so the verdict is a failure;
    // what is proven here is that the pid path reads a real command line at all.
    expect(result.stdout).toContain(`pid ${process.pid}`);
    expect(result.stdout).toContain("node");
  });
});

describe("probe-collector", () => {
  it("reports a healthy stream", () => {
    const command = repeating(READING);
    const result = run([
      "probe-collector",
      "--command-json",
      fixture("cmd.json", command),
      "--seconds",
      "1",
      "--topology",
      "unified",
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/valid reading\(s\) in 1s/u);
    expect(result.stdout).toContain("no VRAM fields on unified memory");
  });

  it("fails a producer that stays alive and emits nothing", () => {
    // The block-buffering trap: `macmon … | jq -c …` behaves exactly like this.
    const command = [process.execPath, PRODUCER, "silent", join(dir, "starts")];
    const result = run([
      "probe-collector",
      "--command-json",
      fixture("cmd.json", command),
      "--seconds",
      "1",
    ]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("emitted NOTHING");
    expect(result.stdout).toContain("--unbuffered");
  });

  it("fails a producer whose lines carry no Steward schema", () => {
    const command = repeating({ cpu: 1 });
    const result = run([
      "probe-collector",
      "--command-json",
      fixture("cmd.json", command),
      "--seconds",
      "1",
    ]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("none of them a steward.hostmetrics/1 reading");
  });

  it("fails VRAM reported on unified memory", () => {
    const command = repeating({ ...READING, vramUsedGB: 8, vramTotalGB: 24 });
    const result = run([
      "probe-collector",
      "--command-json",
      fixture("cmd.json", command),
      "--seconds",
      "1",
      "--topology",
      "unified",
    ]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("VRAM is being reported on unified memory");
  });
});

describe("plan", () => {
  it("shows the diff and writes nothing", () => {
    const target = join(dir, "steward.json");
    const result = run([
      "plan",
      "--input",
      fixture("proposal.json", proposal()),
      "--config",
      target,
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("(no config exists today)");
    expect(result.stdout).toContain('+   "memoryTopology": "unified",');
    expect(() => statSync(target)).toThrow();
  });

  it("reads the proposal from stdin", () => {
    const result = run(
      ["plan", "--input", "-", "--config", join(dir, "steward.json")],
      JSON.stringify(proposal()),
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Diff");
  });

  it("refuses a proposal with a bad topology", () => {
    const result = run([
      "plan",
      "--input",
      fixture("proposal.json", proposal({ memoryTopology: "shared" })),
      "--config",
      join(dir, "steward.json"),
    ]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('memoryTopology must be "unified" or "discrete"');
    expect(result.stdout).toContain("nothing would be written");
  });

  it("refuses a half-written control block rather than dropping an action", () => {
    const result = run([
      "plan",
      "--input",
      fixture("proposal.json", proposal({ control: { start: ["a"], stop: ["b"] } })),
      "--config",
      join(dir, "steward.json"),
    ]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("control needs all three");
  });

  it("carries the launch-argv breaches through into the proposal review", () => {
    const result = run([
      "plan",
      "--input",
      fixture(
        "proposal.json",
        proposal({
          llama: { launchArgv: ["llama-server", "-m", "/a.gguf"], mechanism: "launchd" },
        }),
      ),
      "--config",
      join(dir, "steward.json"),
    ]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("not router mode");
  });

  it("warns in the proposal review when launch argv has both model sources", () => {
    const result = run([
      "plan",
      "--input",
      fixture(
        "proposal.json",
        proposal({
          llama: {
            launchArgv: [
              "llama-server",
              "--models-dir",
              "/models",
              "--models-preset",
              "/models.ini",
              "--metrics",
            ],
            mechanism: "launchd",
          },
        }),
      ),
      "--config",
      join(dir, "steward.json"),
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Proposal review");
    expect(result.stdout).toContain("--models-dir and --models-preset are both set");
    expect(result.stdout).toContain("drop");
    expect(result.stdout).toContain("Diff");
  });

  it("warns statically about the two collector shapes that emit nothing", () => {
    // Both are reviewed without running anything: jq block-buffers behind a pipe
    // and produces zero lines, and `-s 1` exits after one sample instead of
    // streaming. Neither blocks the write — the probe is the real verdict.
    const result = run([
      "plan",
      "--input",
      fixture(
        "proposal.json",
        proposal({
          hostCollector: {
            command: ["sh", "-c", "macmon pipe -s 1 | jq -c '.'"],
            intervalMs: 1000,
          },
        }),
      ),
      "--config",
      join(dir, "steward.json"),
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("without --unbuffered");
    expect(result.stdout).toContain("macmon without `-s 0`");
  });

  it("warns about a log under /tmp without blocking it", () => {
    const result = run([
      "plan",
      "--input",
      fixture("proposal.json", proposal({ log: { path: "/tmp/llama-router.log" } })),
      "--config",
      join(dir, "steward.json"),
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("the log lives under /tmp");
  });

  it("warns that launchd's bootout breaks a later start", () => {
    const control = {
      start: ["launchctl", "kickstart", "gui/501/x"],
      stop: ["launchctl", "bootout", "gui/501/x"],
      restart: ["launchctl", "kickstart", "-k", "gui/501/x"],
    };
    const result = run([
      "plan",
      "--input",
      fixture("proposal.json", proposal({ control })),
      "--config",
      join(dir, "steward.json"),
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("bootout");
    expect(result.stdout).toContain("kill SIGTERM");
  });
});

describe("apply", () => {
  it("writes the artifact at mode 600 and prints how to revert", () => {
    const target = join(dir, "nested", "steward.json");
    const result = run([
      "apply",
      "--input",
      fixture("proposal.json", proposal({ log: { path: "/var/log/llama.log" } })),
      "--config",
      target,
    ]);
    expect(result.status).toBe(0);
    expect((statSync(target).mode & 0o777).toString(8)).toBe("600");
    expect(result.stdout).toContain(`rm ${target}`);

    const written = JSON.parse(readFileSync(target, "utf8"));
    expect(written.memoryTopology).toBe("unified");
    expect(written.log).toEqual({ path: "/var/log/llama.log" });
  });

  it("backs the previous config up and names the restore command", () => {
    const target = join(dir, "steward.json");
    writeFileSync(target, JSON.stringify({ memoryTopology: "discrete" }));
    const result = run([
      "apply",
      "--input",
      fixture("proposal.json", proposal()),
      "--config",
      target,
    ]);
    expect(result.status).toBe(0);
    const backup = /cp (\S+) /u.exec(result.stdout)?.[1];
    expect(backup).toBeDefined();
    expect(JSON.parse(readFileSync(backup as string, "utf8"))).toEqual({
      memoryTopology: "discrete",
    });
  });

  it("writes nothing when the proposal is invalid", () => {
    const target = join(dir, "steward.json");
    const result = run([
      "apply",
      "--input",
      fixture("proposal.json", { memoryTopology: "unified" }),
      "--config",
      target,
    ]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("nothing was written");
    expect(() => statSync(target)).toThrow();
  });
});

describe("verify", () => {
  /** Applies a proposal and returns the config path it landed at. */
  function applied(overrides: Record<string, unknown> = {}): string {
    const target = join(dir, "steward.json");
    const result = run([
      "apply",
      "--input",
      fixture("proposal.json", proposal(overrides)),
      "--config",
      target,
    ]);
    expect(result.status).toBe(0);
    return target;
  }

  it("passes a freshly applied config", () => {
    const target = applied();
    const result = run(["verify", "--config", target, "--seconds", "1"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("the collector command is consented");
    expect(result.stdout).toContain("All checks passed");
  });

  it("reports a missing config rather than throwing", () => {
    const result = run(["verify", "--config", join(dir, "absent.json")]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("no config at");
  });

  it("fails when a command was edited after consent was recorded", () => {
    const target = applied();
    const config = JSON.parse(readFileSync(target, "utf8"));
    config.hostCollector.command = [process.execPath, PRODUCER, "noise"];
    writeFileSync(target, JSON.stringify(config, null, 2), { mode: 0o600 });

    const result = run(["verify", "--config", target, "--skip-collector"]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("no matching consent hash");
  });

  it("fails a world-writable config, as the reader does", () => {
    const target = applied();
    // 0o666 is what a careless `chmod` leaves behind; Steward refuses it because
    // anyone on the box could then choose what it executes.
    spawnSync("chmod", ["666", target]);
    const result = run(["verify", "--config", target, "--skip-collector"]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("world-writable");
  });

  it("proves stderr capture from a real combined log", () => {
    const log = join(dir, "router.log");
    writeFileSync(
      log,
      [
        "0.08.955.549 I srv          load:   --alias",
        "[54241] 0.00.051.128 I srv    load_model: loading model 'x.gguf'",
        "0.17.590.624 I srv  proxy_reques: proxying request to model X on port 54241",
      ].join("\n"),
    );
    const target = applied({ log: { path: log } });
    const result = run(["verify", "--config", target, "--skip-collector"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("stderr IS captured");
    expect(result.stdout).toContain("stdout IS captured");
  });

  it("fails a log that only ever caught stdout", () => {
    const log = join(dir, "router.log");
    // Forwarded child lines only: exactly what a StandardOutPath-only redirect
    // produces, and it loses every router error.
    writeFileSync(log, "[54241] 0.00.051.128 I srv load_model: loading\n[54241] hello\n");
    const target = applied({ log: { path: log } });
    const result = run(["verify", "--config", target, "--skip-collector"]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("stderr does NOT look captured");
  });

  it("fails a plist that splits the two streams", () => {
    const log = join(dir, "router.log");
    writeFileSync(log, "0.08.955.549 I srv load: x\n");
    const plist = join(dir, "com.llama.router.plist");
    writeFileSync(
      plist,
      `<plist version="1.0"><dict>
  <key>StandardOutPath</key><string>${log}</string>
  <key>StandardErrorPath</key><string>${log}.err</string>
</dict></plist>`,
    );
    const target = applied({ log: { path: log } });
    const result = run(["verify", "--config", target, "--skip-collector", "--plist", plist]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("name different files");
  });

  it("accepts a plist that redirects both streams to the recorded log", () => {
    const log = join(dir, "router.log");
    writeFileSync(log, "0.08.955.549 I srv load: x\n");
    const plist = join(dir, "com.llama.router.plist");
    writeFileSync(
      plist,
      `<plist version="1.0"><dict>
  <key>StandardOutPath</key><string>${log}</string>
  <key>StandardErrorPath</key><string>${log}</string>
</dict></plist>`,
    );
    const target = applied({ log: { path: log } });
    const result = run(["verify", "--config", target, "--skip-collector", "--plist", plist]);
    expect(result.stdout).toContain(`both streams redirect to ${log}`);
  });

  it("reports drift between the record and the live process", () => {
    const target = applied({
      llama: { launchArgv: COMPLIANT_ARGV, mechanism: "launchd", label: "com.llama.router" },
    });
    const result = run([
      "verify",
      "--config",
      target,
      "--skip-collector",
      "--pid",
      String(process.pid),
    ]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("does not match the recorded launch argv");
  });
});

describe("consent hashing", () => {
  it("writes exactly the hashes the server's reader matches against", () => {
    const target = join(dir, "steward.json");
    const control = {
      start: ["launchctl", "kickstart", "gui/501/com.llama.router"],
      stop: ["launchctl", "kill", "SIGTERM", "gui/501/com.llama.router"],
      restart: ["launchctl", "kickstart", "-k", "gui/501/com.llama.router"],
    };
    const result = run([
      "apply",
      "--input",
      fixture("proposal.json", proposal({ control })),
      "--config",
      target,
    ]);
    expect(result.status).toBe(0);

    const written = JSON.parse(readFileSync(target, "utf8"));
    // The invariant the whole artifact rests on. `hashCommand` here is the
    // server's own implementation, imported directly: if the script's join or
    // digest ever drifts from it, Steward silently refuses to spawn the
    // collector and offers none of the buttons.
    expect(written.consent[hashCommand(written.hostCollector.command)]).toBe(true);
    for (const action of ["start", "stop", "restart"] as const) {
      expect(written.consent[hashCommand(control[action])]).toBe(true);
    }
    expect(Object.keys(written.consent)).toHaveLength(4);
  });
});

/**
 * The skill's `verify` must reach the same verdict as the dashboard's drift
 * notice. It used to compare `recorded.join(" ") === live`, which hard-FAILED
 * two correctly configured machines the dashboard called clean: one whose argv
 * carried a quoted value with a space (`ps` returns it unquoted) and one whose
 * flags had merely been re-ordered. `core/drift.ts` is explicit that a
 * fabricated verdict costs as much trust as a missed one.
 *
 * The two implementations are separate on purpose — the shipped script imports
 * only `node:` builtins so it runs on the oldest Node the package supports,
 * which predates default TypeScript stripping. This test is what keeps them
 * from drifting apart, exactly as the `hashCommand` invariant above does.
 */
describe("diffRecordedArgv parity with core/drift.ts", () => {
  const ROUTER = [
    "/opt/homebrew/bin/llama-server",
    "--models-dir",
    "/Users/x/.local/share/llama/models",
    "--metrics",
    "--host",
    "127.0.0.1",
    "--port",
    "8080",
  ];

  const cases: Array<{ name: string; recorded: string[]; observed: string }> = [
    { name: "exact match", recorded: ROUTER, observed: ROUTER.join(" ") },
    {
      name: "flags re-ordered — same server, must be clean",
      recorded: ROUTER,
      observed:
        "/opt/homebrew/bin/llama-server --host 127.0.0.1 --port 8080 --metrics " +
        "--models-dir /Users/x/.local/share/llama/models",
    },
    {
      name: "quoted value with a space, unquoted by ps",
      recorded: ["/opt/homebrew/bin/llama-server", "--alias", "Fast Model", "--metrics"],
      observed: "/opt/homebrew/bin/llama-server --alias Fast Model --metrics",
    },
    {
      name: "--flag=value spelling vs --flag value",
      recorded: ROUTER,
      observed:
        "/opt/homebrew/bin/llama-server --models-dir=/Users/x/.local/share/llama/models " +
        "--metrics --host=127.0.0.1 --port=8080",
    },
    {
      name: "a flag genuinely removed",
      recorded: ROUTER,
      observed:
        "/opt/homebrew/bin/llama-server --models-dir /Users/x/.local/share/llama/models " +
        "--host 127.0.0.1 --port 8080",
    },
    {
      name: "a flag genuinely added",
      recorded: ROUTER,
      observed: `${ROUTER.join(" ")} --no-slots`,
    },
    {
      name: "truncated mid-token — no verdict",
      recorded: ROUTER,
      observed: "/opt/homebrew/bin/llama-server --models-dir /Users/x/.local/share/llama/mod",
    },
    {
      name: "truncated at a token boundary — that is a real edit, not truncation",
      recorded: ROUTER,
      observed: "/opt/homebrew/bin/llama-server --models-dir /Users/x/.local/share/llama/models",
    },
    { name: "ps placeholder", recorded: ROUTER, observed: "(llama-server)" },
    { name: "empty recorded argv", recorded: [], observed: ROUTER.join(" ") },
    {
      name: "the binary itself changed",
      recorded: ROUTER,
      observed: ROUTER.join(" ").replace("/opt/homebrew/bin", "/usr/local/bin"),
    },
  ];

  for (const { name, recorded, observed } of cases) {
    it(`agrees with the dashboard: ${name}`, () => {
      const mine = diffRecordedArgv(recorded, observed);
      const theirs = diffLaunchArgv(recorded, observed);
      expect(mine.status).toBe(theirs.status);
      // Narrow on `mine`; `theirs.status` narrows only the dashboard's type.
      // The assertion above has already proven the two agree on status.
      if (mine.status === "drifted" && theirs.status === "drifted") {
        expect(mine.added).toEqual(theirs.added);
        expect(mine.removed).toEqual(theirs.removed);
      }
    });
  }

  it("never fabricates drift on a re-ordered argv", () => {
    const reordered = "/opt/homebrew/bin/llama-server --port 8080 --host 127.0.0.1 --metrics";
    const recorded = [
      "/opt/homebrew/bin/llama-server",
      "--metrics",
      "--host",
      "127.0.0.1",
      "--port",
      "8080",
    ];
    expect(diffRecordedArgv(recorded, reordered).status).toBe("clean");
    // The old implementation returned a hard FAIL here.
    expect(recorded.join(" ") === reordered).toBe(false);
  });
});

/**
 * `check-plist` and `check-log` exist because `verify` cannot reach either until
 * a `steward.json` has been written — which is after the plist was edited and the
 * service restarted. That left Rule 2, the contract line whose breach is silent
 * and total, uncheckable while it was still cheap to fix.
 */
describe("check-plist / check-log before anything is applied", () => {
  function plist(body: string): string {
    const path = join(dir, "agent.plist");
    writeFileSync(path, `<plist version="1.0"><dict>${body}</dict></plist>`);
    return path;
  }

  it("passes a plist that sends both streams to one file", () => {
    const path = plist(
      "<key>StandardOutPath</key><string>/tmp/r.log</string>" +
        "<key>StandardErrorPath</key><string>/tmp/r.log</string>",
    );
    const result = run(["check-plist", "--plist", path, "--expect-log", "/tmp/r.log"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("both streams redirect to");
  });

  it("fails a stdout-only plist — the silent-loss trap", () => {
    const path = plist("<key>StandardOutPath</key><string>/tmp/r.log</string>");
    const result = run(["check-plist", "--plist", path, "--expect-log", "/tmp/r.log"]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("does not set both");
  });

  it("fails when the redirect names a different file than expected", () => {
    const path = plist(
      "<key>StandardOutPath</key><string>/tmp/other.log</string>" +
        "<key>StandardErrorPath</key><string>/tmp/other.log</string>",
    );
    const result = run(["check-plist", "--plist", path, "--expect-log", "/tmp/r.log"]);
    expect(result.status).toBe(1);
  });

  it("needs both flags, and says which is missing", () => {
    expect(run(["check-plist", "--plist", "/x.plist"]).status).toBe(2);
    expect(run(["check-log"]).stderr).toContain("--log");
  });

  it("check-log reads a real combined log", () => {
    const path = join(dir, "router.log");
    writeFileSync(path, "0.08.955.549 I srv load: loading\n[54241] child line\n");
    const result = run(["check-log", "--log", path]);
    expect(result.status).toBe(0);
  });
});

describe("router mode is asserted, not merely inferred from absence", () => {
  it("warns when neither --models-dir nor --models-preset is present", () => {
    // Previously this passed as "router mode" purely because no -m was found,
    // which reads as compliant while leaving Steward an empty catalogue.
    const argv = ["/opt/homebrew/bin/llama-server", "--metrics", "--port", "8080"];
    const result = run(["check-argv", "--argv-json", fixture("argv.json", argv)]);
    expect(result.stdout).toContain("no model source in the argv");
  });

  it("confirms router mode when a model source is present", () => {
    const result = run(["check-argv", "--argv-json", fixture("argv.json", COMPLIANT_ARGV)]);
    expect(result.stdout).toContain("serves a model directory or preset");
  });

  it("warns when --models-dir and --models-preset are both set, without failing", () => {
    const argv = [
      "/opt/homebrew/bin/llama-server",
      "--models-dir",
      "/models",
      "--models-preset",
      "/models.ini",
      "--metrics",
    ];
    const result = run(["check-argv", "--argv-json", fixture("argv.json", argv)]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("serves a model directory or preset");
    expect(result.stdout).toContain("--models-dir and --models-preset are both set");
    expect(result.stdout).toContain("shows up");
    expect(result.stdout).toContain("drop");
  });

  it("catches the overlap in equals-form and environment-variable spellings", () => {
    const equalsForm = [
      "llama-server",
      "--models-dir=/models",
      "--models-preset=/models.ini",
      "--metrics",
    ];
    const equals = run(["check-argv", "--argv-json", fixture("equals.json", equalsForm)]);
    expect(equals.status).toBe(0);
    expect(equals.stdout).toContain("--models-dir and --models-preset are both set");

    const envForm = [
      "env",
      "LLAMA_ARG_MODELS_DIR=/models",
      "LLAMA_ARG_MODELS_PRESET=/models.ini",
      "llama-server",
      "--metrics",
    ];
    const env = run(["check-argv", "--argv-json", fixture("env.json", envForm)]);
    expect(env.status).toBe(0);
    expect(env.stdout).toContain("--models-dir and --models-preset are both set");
  });

  it("does not warn when only --models-preset is present", () => {
    const argv = ["/opt/homebrew/bin/llama-server", "--models-preset", "/models.ini", "--metrics"];
    const result = run(["check-argv", "--argv-json", fixture("argv.json", argv)]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("serves a model directory or preset");
    expect(result.stdout).not.toContain("--models-dir and --models-preset are both set");
  });
});
