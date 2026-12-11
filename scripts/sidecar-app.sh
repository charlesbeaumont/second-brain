#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
RESOURCES_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
RUNTIME_DIR="$RESOURCES_DIR/runtime"
DATA_DIR="${SECOND_BRAIN_DATA_DIR:-$HOME/Library/Application Support/SecondBrain}"
WORK_DIR="$DATA_DIR/work"
PORT="${SECOND_BRAIN_PORT:-1234}"

export PATH="$HOME/.local/share/mise/installs/node/24.11.1/bin:$HOME/.local/bin:$HOME/.local/share/mise/shims:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
export SECOND_BRAIN_DATA_DIR="$DATA_DIR"
export SECOND_BRAIN_SYNC_DIR="${SECOND_BRAIN_SYNC_DIR:-$DATA_DIR/sync}"

mkdir -p "$DATA_DIR/db" "$WORK_DIR/tmp"

# Sync tiny app source (<150 KB) into writable work dir (Based scanner skips symlinked dirs),
# symlink large read-only node_modules from the .app bundle, and symlink tmp/db to sacred Application Support/db.
for entry in based.ts based.schema.ts based.secrets.ts based.populate.ts based.infra.ts based-typed.ts tsconfig.json types.d.ts package.json; do
  rm -f "$WORK_DIR/$entry"
  if [ -f "$RUNTIME_DIR/$entry" ]; then
    cp "$RUNTIME_DIR/$entry" "$WORK_DIR/$entry"
  fi
done

for dir in packages functions apps; do
  rm -rf "$WORK_DIR/$dir"
  if [ -d "$RUNTIME_DIR/$dir" ]; then
    cp -R "$RUNTIME_DIR/$dir" "$WORK_DIR/$dir"
  fi
done
rm -rf "$WORK_DIR/shared"

ln -sfn "$RUNTIME_DIR/node_modules" "$WORK_DIR/node_modules"

if [ -d "$WORK_DIR/tmp/db" ] && [ ! -L "$WORK_DIR/tmp/db" ]; then
  rm -rf "$WORK_DIR/tmp/db"
fi
ln -sfn "$DATA_DIR/db" "$WORK_DIR/tmp/db"

NODE_BIN="$HOME/.local/share/mise/installs/node/24.11.1/bin/node"
if [ ! -x "$NODE_BIN" ]; then
  NODE_BIN="$(command -v node)"
fi

cd "$WORK_DIR"
exec "$NODE_BIN" "$WORK_DIR/node_modules/@based/sdk/dist/cli-bin.js" dev --port "$PORT"
