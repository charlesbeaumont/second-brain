#!/bin/bash
set -euo pipefail

DATA_DIR="$HOME/Library/Application Support/SecondBrain"
BACKUP_DIR="$DATA_DIR/backups"
LABEL="com.charlesbeaumont.second-brain.sidecar"

LATEST="$(ls -1dt "$BACKUP_DIR"/pre-upgrade-* 2>/dev/null | head -n 1 || true)"
if [ -z "$LATEST" ]; then
  echo "No backups found in $BACKUP_DIR" >&2
  exit 1
fi

echo "Restoring Second Brain DB from: $LATEST"
launchctl bootout "gui/$(id -u)/${LABEL}" 2>/dev/null || true
sleep 1

rm -rf "$DATA_DIR/db"
ditto "$LATEST" "$DATA_DIR/db"

# Tells the next sync to apply the whole log, so notes newer than the backup come back
mkdir -p "$DATA_DIR/sync"
touch "$DATA_DIR/sync/pending-apply"

launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/${LABEL}.plist"
echo "Rollback complete."
