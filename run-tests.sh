#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"
cd "$REPO_ROOT"

add_node_paths() {
  local extra_paths=(
    "$HOME/.local/bin"
    "/opt/homebrew/bin"
    "/usr/local/bin"
    "$HOME/.local/share/pnpm"
    "$HOME/Library/pnpm"
    "$HOME/.volta/bin"
    "$HOME/.asdf/shims"
    "$HOME/.local/share/mise/shims"
    "$HOME/.local/share/fnm/aliases/default/bin"
  )

  if [[ -d "$HOME/.nvm/versions/node" ]]; then
    local latest_nvm
    latest_nvm="$(ls -1 "$HOME/.nvm/versions/node" 2>/dev/null | (sort -V 2>/dev/null || sort) | tail -n 1 || true)"
    if [[ -n "$latest_nvm" ]]; then
      extra_paths+=("$HOME/.nvm/versions/node/$latest_nvm/bin")
    fi
  fi

  local dir
  for dir in "${extra_paths[@]}"; do
    if [[ -d "$dir" ]] && [[ ":$PATH:" != *":$dir:"* ]]; then
      export PATH="$dir:$PATH"
    fi
  done
}

usage() {
  cat <<'EOF'
Usage: ./run-tests.sh [options]

Runs all LevelScope test suites and verification checks.

Options:
  --tests-only      Run only the Node test suites (`pnpm run test`)
  --skip-build      Skip the web production bundle check (`pnpm run build:web`)
  --ci              Also verify the GitHub Pages web build (`build:web:gh-pages`)
  -h, --help        Show this help message

By default, runs all test suites (`pnpm run test`), workspace typechecks
(`pnpm run typecheck`), Cloudflare Functions typechecks (`tsc -p tsconfig.functions.json`),
and the web production build (`pnpm run build:web`) to catch Metro bundling errors.
EOF
}

TESTS_ONLY=0
SKIP_BUILD=0
RUN_CI_BUILD=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --tests-only)
      TESTS_ONLY=1
      shift
      ;;
    --skip-build)
      SKIP_BUILD=1
      shift
      ;;
    --ci)
      RUN_CI_BUILD=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

add_node_paths

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js (>= 20.x) is required but was not found in PATH." >&2
  exit 1
fi

if ! command -v pnpm >/dev/null 2>&1; then
  echo "Error: pnpm (>= 9.x) is required but was not found in PATH." >&2
  exit 1
fi

if [[ ! -d "$REPO_ROOT/node_modules" ]]; then
  echo "Installing workspace dependencies with pnpm..."
  pnpm install --frozen-lockfile=false
fi

echo "==> Running all test suites (pnpm run test)..."
pnpm run test

if [[ "$TESTS_ONLY" == "1" ]]; then
  echo "==> All test suites passed."
  exit 0
fi

echo "==> Running workspace typechecks (pnpm run typecheck)..."
pnpm run typecheck

echo "==> Verifying Cloudflare Functions types (tsc -p tsconfig.functions.json)..."
pnpm exec tsc -p "$REPO_ROOT/tsconfig.functions.json"

if [[ "$SKIP_BUILD" != "1" ]]; then
  echo "==> Verifying web production build (pnpm run build:web)..."
  pnpm run build:web
fi

if [[ "$RUN_CI_BUILD" == "1" ]]; then
  echo "==> Verifying GitHub Pages web build (build:web:gh-pages)..."
  pnpm --filter @workspace/levelscope run build:web:gh-pages
fi

echo "==> All tests and checks passed."
