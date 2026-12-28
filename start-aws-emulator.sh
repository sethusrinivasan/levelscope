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
Usage: ./start-aws-emulator.sh [options]

Builds the LevelScope web bundle (unless --skip-build is passed) and starts the
zero-LocalStack, zero-Docker AWS Emulator (S3 + CloudFront PriceClass_100 +
API Gateway HTTP API v2 + Lambda arm64 + DynamoDB user_profiles store) locally.

Options:
  --port <port>     Port to listen on (default: $PORT or 8789)
  --host <ip>       Host/IP to bind (default: $HOST or 127.0.0.1)
  --env <name>      Environment tag value: dev | staging | prod (default: dev)
  --skip-build      Skip `pnpm run build:web` and serve existing dist/
  -h, --help        Show this help message
EOF
}

PORT="${PORT:-8789}"
HOST="${HOST:-127.0.0.1}"
ENV_NAME="${ENVIRONMENT:-dev}"
SKIP_BUILD="${SKIP_BUILD:-0}"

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
    --env)
      ENV_NAME="${2:?--env requires a value}"
      shift 2
      ;;
    --skip-build)
      SKIP_BUILD=1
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

case "$ENV_NAME" in
  dev|staging|prod) ;;
  *)
    echo "Error: --env must be one of: dev, staging, prod (got '$ENV_NAME')." >&2
    exit 1
    ;;
esac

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

echo "Starting LevelScope AWS Emulator on http://${HOST}:${PORT} (env=${ENV_NAME})..."
exec pnpm --filter @workspace/scripts exec tsx ../aws/emulator.ts \
  --port "$PORT" \
  --host "$HOST" \
  --env "$ENV_NAME"
