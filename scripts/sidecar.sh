#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PORT="${SECOND_BRAIN_PORT:-1234}"

export PATH="$HOME/.local/bin:$HOME/.local/share/mise/shims:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"

cd "$REPO_DIR"
# Note: `--no-watch` runs Based in-memory; keep normal `based dev` so tmp/db/ persists on disk.
exec mise exec -- node ./node_modules/@based/sdk/dist/cli-bin.js dev --port "$PORT"
