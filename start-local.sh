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
Usage: ./start-local.sh [options]

Builds the LevelScope web bundle (unless --skip-build is passed) and starts the
Cloudflare Pages local server serving both the static web app and all /api/*
edge functions on a single local port.

Options:
  --port <port>     Port to listen on (default: $PORT or 8788)
  --host <ip>       Host/IP to bind (default: $HOST or 127.0.0.1)
  --skip-build      Skip `pnpm run build:web` and serve existing dist/
  --multi-port      Run scripts/dev-server.mjs (port 8788 + proxies 8081/5000/3000)
  --node            Force Node local server instead of wrangler pages dev
  -h, --help        Show this help message
EOF
}

PORT="${PORT:-8788}"
HOST="${HOST:-127.0.0.1}"
SKIP_BUILD="${SKIP_BUILD:-0}"
MULTI_PORT=0
FORCE_NODE=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --port)
      PORT="${2:?--port requires a value}"
      shift 2
      ;;
    --host)
      HOST="${2:?--host requires a value}"
      shift 2
      ;;
    --skip-build)
      SKIP_BUILD=1
      shift
      ;;
    --multi-port)
      MULTI_PORT=1
      shift
      ;;
    --node)
      FORCE_NODE=1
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

if [[ "$SKIP_BUILD" != "1" ]] || [[ ! -d "$REPO_ROOT/artifacts/levelscope/dist" ]]; then
  echo "Building LevelScope web bundle (artifacts/levelscope/dist)..."
  pnpm run build:web
fi

supports_wrangler_workerd() {
  if [[ "$(uname -s)" != "Darwin" ]]; then
    return 0
  fi

  local os_ver major minor
  os_ver="$(sw_vers -productVersion 2>/dev/null || echo "0.0")"
  major="${os_ver%%.*}"
  minor="${os_ver#*.}"
  minor="${minor%%.*}"

  if (( major > 13 )) || { (( major == 13 )) && (( minor >= 5 )); }; then
    return 0
  fi
  return 1
}

if [[ "$MULTI_PORT" == "1" ]]; then
  echo "Starting multi-port local server via scripts/dev-server.mjs..."
  exec node "$REPO_ROOT/scripts/dev-server.mjs"
fi

if [[ "$FORCE_NODE" == "1" ]] || ! supports_wrangler_workerd; then
  if [[ "$FORCE_NODE" != "1" ]]; then
    echo "macOS $(sw_vers -productVersion 2>/dev/null || echo unknown) is below workerd's 13.5 minimum; using Node local server."
  fi
  echo "Starting LevelScope local server (Web UI + /api/* functions) on http://${HOST}:${PORT} ..."
  exec pnpm --filter @workspace/scripts exec tsx src/local-server.ts --port "$PORT" --host "$HOST"
fi

echo "Starting LevelScope local server (Web UI + /api/* functions) on http://${HOST}:${PORT} ..."
exec pnpm exec wrangler pages dev "$REPO_ROOT/artifacts/levelscope/dist" --port "$PORT" --ip "$HOST"
