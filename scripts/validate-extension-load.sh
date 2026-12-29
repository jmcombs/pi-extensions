#!/usr/bin/env bash
#
# Extension load check — the Docker path.
#
# Builds the op-less interactive-onboarding image and runs the non-interactive
# extension-load smokes inside it, proving that every non-private packages/*
# extension loads and registers its expected, platform-aware surface on each host
# it is not declared incompatible with, on real pi and stock oh-my-pi, with the
# 1Password CLI (`op`) absent. A declared host exception is skipped, not loaded.
#
# The Docker path is used deliberately: a contributor machine may have `op`
# installed, but the container has NO `op` binary and NO access to the host
# ~/.pi (its own throwaway PI_CODING_AGENT_DIR; no volumes are mounted), so
# op-absence is guaranteed regardless of the host. The runner-native CI job
# proves the same two loaders on a runner where `op` is already absent.
#
# Usage: npm run validate:extension-load   (or: bash scripts/validate-extension-load.sh)
# Exits non-zero if either loader fails to load a package or register its surface.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IMAGE="pi-ext-extension-load:latest"
DOCKERFILE="docker/interactive-onboarding.Dockerfile"

export DOCKER_BUILDKIT=1

if ! command -v docker >/dev/null 2>&1; then
  echo "FAIL: docker is not available in PATH" >&2
  exit 1
fi

echo "==> Building $IMAGE (no op binary, isolated)…"
docker build -f "$REPO_ROOT/$DOCKERFILE" -t "$IMAGE" "$REPO_ROOT"

echo "==> Running extension load check (no host ~/.pi mounted, no volumes)…"
set +e
docker run --rm "$IMAGE" bash docker/smoke-both.sh
RUN_EXIT=$?
set -e

if [ "$RUN_EXIT" -ne 0 ]; then
  echo "FAIL: extension load check exited $RUN_EXIT" >&2
  exit 1
fi

echo "PASS: every compatible non-private extension loads + registers its expected surface on pi and stock oh-my-pi (op absent). prompt-enhancer is not run on oh-my-pi here; CI checks it on current omp."
