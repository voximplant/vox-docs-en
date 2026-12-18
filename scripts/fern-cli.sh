#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
FERN_CLI="$ROOT_DIR/node_modules/fern-api/cli.cjs"

if [[ ! -f "$FERN_CLI" ]]; then
  echo "fern-api CLI not found at $FERN_CLI" >&2
  exit 1
fi

choose_node() {
  local candidates=()

  if [[ -n "${FERN_NODE_BIN:-}" ]]; then
    candidates+=("$FERN_NODE_BIN")
  fi

  candidates+=(
    "/opt/homebrew/bin/node"
    "$HOME/.nvm/versions/node/v20.19.5/bin/node"
    "/usr/local/bin/node"
    "$(command -v node || true)"
  )

  for candidate in "${candidates[@]}"; do
    [[ -n "$candidate" ]] || continue
    [[ -x "$candidate" ]] || continue

    local major
    major="$("$candidate" -p 'process.versions.node.split(".")[0]')"
    if [[ "$major" -ge 20 ]]; then
      echo "$candidate"
      return 0
    fi
  done

  return 1
}

NODE_BIN="$(choose_node)" || {
  echo "Fern requires Node 20+. Set FERN_NODE_BIN to a suitable node binary." >&2
  exit 1
}

exec "$NODE_BIN" "$FERN_CLI" "$@"
