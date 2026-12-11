#!/bin/bash
set -euo pipefail

LABEL="com.charlesbeaumont.second-brain.sidecar"
PLIST="$HOME/Library/LaunchAgents/${LABEL}.plist"

launchctl bootout "gui/$(id -u)/${LABEL}" 2>/dev/null || true
rm -f "$PLIST"
echo "Second Brain background helper uninstalled."
