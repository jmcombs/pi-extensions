<div align="center">
  <img src="https://raw.githubusercontent.com/jmcombs/pi-extensions/main/assets/steward/preview.png" width="250" alt="@jmcombs/pi-steward">
  <br>
  <a href="https://www.npmjs.com/package/@jmcombs/pi-steward"><img src="https://img.shields.io/npm/v/@jmcombs/pi-steward.svg" alt="npm version"></a>
  <a href="https://www.npmjs.com/package/@jmcombs/pi-steward"><img src="https://img.shields.io/npm/dm/@jmcombs/pi-steward.svg" alt="npm downloads"></a>
  <a href="https://opensource.org/licenses/MIT"><img src="https://img.shields.io/badge/License-MIT-yellow.svg" alt="License: MIT"></a>
  <a href="https://github.com/jmcombs/pi-extensions/stargazers"><img src="https://img.shields.io/github/stars/jmcombs/pi-extensions?style=social" alt="GitHub stars"></a>
  <a href="https://github.com/jmcombs/pi-extensions/issues"><img src="https://img.shields.io/github/issues/jmcombs/pi-extensions" alt="Open issues"></a>
  <a href="https://github.com/sponsors/jmcombs"><img src="https://img.shields.io/badge/Sponsor-30363D?style=flat&logo=GitHub-Sponsors&logoColor=EA4AAA" alt="Sponsor"></a>
</div>

# @jmcombs/pi-steward

**Hosts:** pi ✓ · oh-my-pi ✓

> **Steward — the llama.cpp control panel for [Pi](https://pi.dev).** _How may we serve your models?_

A single-page operator dashboard for the local `llama-server` behind Pi's llama.cpp provider, plus a
status bar inside Pi itself. It answers four questions at a glance, and lets you act on all of them
without leaving your editor:

1. **Is the service up**, and for how long?
2. **Which models are resident**, and what is each costing you in memory?
3. **Is the box healthy** — GPU, CPU, memory, temperature?
4. **What is the server doing right now** — slots, throughput, requests, and its live log?

Start, stop and restart the service; load and unload models; watch the log — all from the dashboard.

<div align="center">
  <img src="https://raw.githubusercontent.com/jmcombs/pi-extensions/main/assets/steward/dashboard.png" width="900" alt="The Steward dashboard">
</div>

## Requirements

|                                              |                                                                                                                                                    |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Node**                                     | ≥ 22.13                                                                                                                                            |
| **[Pi](https://pi.dev)**                     | any recent version                                                                                                                                 |
| **`llama-server`**                           | running in **router mode** — `--models-dir` and/or `--models-preset`, with no `-m`/`--model`/`-hf`. Pi's own llama.cpp provider requires this too. |
| **A [Nerd Font](https://www.nerdfonts.com)** | for the status bar's mark and separators. Set `STEWARD_GLYPH=""` to drop the mark if you would rather not install one.                             |

`/steward_initialize` checks everything else — metrics, slots, log capture, host sensors — and offers
to fix whatever is missing.

## Install

```bash
# Globally (recommended)
pi install npm:@jmcombs/pi-steward

# For a single session, without installing
pi -e ./packages/steward
```

See the [Pi packages documentation](https://pi.dev/docs/packages) for git, local path,
project-scoped install, and filtering options.

## Quick start

Start Pi, then:

```
/steward_initialize     1. connect this machine — review, approve, done
/steward_start          2. start the dashboard service
/steward_dashboard      3. open it in your browser
```

That is the whole path. Step 1 is once per machine, and step 2 covers every Pi session you have
open. `/steward_dashboard` starts the service for you, so you can skip straight to it.

## Commands

| Command               | What it does                                                                                                                                                                                                                  |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/steward_initialize` | Connects this machine to Steward. Works out how `llama-server` runs here, proposes the changes it needs, and writes `steward.json` — **asking before every change**. Run once per machine, or again whenever the setup moves. |
| `/steward_start`      | Starts the dashboard service on `127.0.0.1:8788`, shared by every Pi session. Prints the URL and opens nothing — useful on a headless box, or when you only want the status bar.                                              |
| `/steward_dashboard`  | Opens the dashboard in your browser, starting the service first if it is not already running.                                                                                                                                 |
| `/steward_stop`       | Stops the dashboard service, whichever Pi session started it.                                                                                                                                                                 |

### One service, every session

There is one dashboard service per machine, not one per Pi session. Start or stop it from any
session, and the status bar in the others follows within a few seconds.

- The service runs inside one of your Pi sessions. If that session closes, another open one takes
  over at the same address, so an open browser tab reconnects.
- When the last Pi session closes, the service stops. It stays stopped until you start it again.
- `/steward_stop` stops the dashboard, not `llama-server`. Use the dashboard's own Stop button for
  that.
- Sessions still running Steward 2.0.0 or earlier do not take part. Restart them after upgrading.

## The status bar

Steward draws a line above the editor whenever it has something to say. It reports **Steward's own
state** first, with `llama.cpp` as detail.

<div align="center">
  <img src="https://raw.githubusercontent.com/jmcombs/pi-extensions/main/assets/steward/status-states.svg" width="620" alt="Steward status bar states">
</div>

- **Everything up** — the dashboard is on `:8788`, `llama.cpp` answers on `:8080`, and 1 of its 10
  models is resident. The count is models holding weights in memory, not models on disk.
- **llama.cpp down** — Steward is fine and says so in green; the server gets its own red block. The
  dashboard still opens, and Start is there if you recorded one.
- **Not read yet** — Steward is up but has not completed a read. Deliberately its own colour: an
  absent reading is not a healthy one.
- **Dashboard not running** — nobody has started it, or it was stopped, in any session. Nothing is said about
  `llama.cpp`, because Steward is not watching it.
- **Pointed elsewhere** — Pi is dialling a different address than the server Steward watches, so
  chat fails while everything else looks healthy. The bar names the fix.

Three colours, and only three: **green** started, **red** stopped, **orange** running but something
needs a person.

It refreshes every few seconds, and reads the same data the dashboard does — no extra connection
to your server from each session.

## Configuration

Run `/steward_initialize` and let your clanker set me up. It reviews the local environment, captures
how `llama.cpp` is currently configured, works out what is needed for Pi, Steward and `llama.cpp` to
run together, then hands you a plan to approve. Nothing is applied before you say so.

It writes `~/.config/steward/steward.json` at mode `0600` — the collector, the log path, the base
URL, the service commands, and a consent hash for every command Steward may run. Steward ignores
that file if it is not owned by you or is world-writable, because it is a code-execution surface.

While the service runs, `service.json` beside it records where, so every session can find it.

### Environment variables

| Variable           | Default                          | Purpose                                                                                                            |
| ------------------ | -------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `STEWARD_CONFIG`   | `~/.config/steward/steward.json` | Where the artifact lives.                                                                                          |
| `STEWARD_PORT`     | `8788`                           | Dashboard port. `0` asks the OS for any free port; a port already taken costs an ephemeral one, not the dashboard. |
| `STEWARD_LOG_FILE` | —                                | Overrides the recorded `log.path` for the log console.                                                             |
| `STEWARD_GLYPH`    | `󰢍`                              | The status bar's mark. `""` drops it; any other value replaces it.                                                 |

## Development

```bash
# From the repo root
npx vitest run packages/steward     # tests
node scripts/typecheck.mjs          # types
npx biome check packages/steward    # lint and format

# Run the dashboard without Pi
npx tsx packages/steward/scripts/dev.ts
```

## License

MIT © [Jeremy Combs](https://github.com/jmcombs)
