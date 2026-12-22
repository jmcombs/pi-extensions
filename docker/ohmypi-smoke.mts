/**
 * Extension load check — STOCK oh-my-pi side (op absent). Run under Bun.
 *
 * Thin wrapper over the package-agnostic harness (`smoke-harness.mts`). Drives
 * omp's OWN extension loader (`loadExtensions` from
 * `@oh-my-pi/pi-coding-agent/.../extensibility/extensions`, path passed in
 * `OMP_LOADER`) over every auto-discovered `packages/*` extension that is
 * compatible with oh-my-pi (private packages, `agent-files`, and a declared host
 * exception are excluded + logged before load) and asserts each remaining package's
 * expected, platform-aware surface. omlx is skipped here: it is declared
 * incompatible with oh-my-pi in `extension-host-exceptions.json`.
 * Provider ids are captured by invoking the factory against a stub `ExtensionAPI`
 * that records `registerProvider` (string name or `Provider.id`) and records
 * `registerCommand` instead of rejecting it. Relay stays provider-only. omlx is
 * not imported on this host.
 *
 * Packages that remain in the oh-my-pi run work on STOCK omp because they
 * feature-detect optional pi host APIs (namespace import + runtime check) instead
 * of statically importing them — so they link under omp's compat shim, which omits
 * some exports. Consequently `@jmcombs/pi-1password`'s `user_bash` hook is asserted
 * ABSENT here (pi-only),
 * while its agent-bash tool + `1p_diagnose` are present.
 *
 * Prints one machine-checkable `OHMYPI-SMOKE:` summary line; exits non-zero on any
 * unexpected non-load or missing/extra surface.
 */

import { captureProviders, type LoadResult, runHarness } from "./smoke-harness.mts";

const loaderPath = process.env.OMP_LOADER;
if (!loaderPath) {
  console.error("FAIL: OMP_LOADER env not set");
  process.exit(1);
}

const { loadExtensions } = (await import(loaderPath)) as {
  loadExtensions: (paths: string[], cwd: string) => Promise<LoadResult>;
};

// process.cwd() is the repo root in both hosts of this smoke: the Docker image sets
// WORKDIR /app, and the runner-native CI job runs from the checkout root.
const repoRoot = process.cwd();

const code = await runHarness({
  platform: "oh-my-pi",
  repoRoot,
  cwd: repoRoot,
  summaryPrefix: "OHMYPI-SMOKE:",
  packageName: process.env.OMP_SMOKE_PACKAGE,
  legacyOmp: process.env.OMP_SMOKE_LEGACY === "1",
  extra: { "omp-version": process.env.OMP_VERSION ?? "unknown" },
  loadExtensions: (paths, dir) => loadExtensions(paths, dir),
  invokeFactory: async (absPath) => {
    const mod = (await import(absPath)) as {
      default: (api: unknown) => unknown | Promise<unknown>;
    };
    return captureProviders(mod.default);
  },
});

process.exit(code);
