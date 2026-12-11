#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
APP_SIDECAR="/Applications/Second Brain.app/Contents/Resources/sidecar/run.sh"
DATA_DIR="$HOME/Library/Application Support/SecondBrain"
LABEL="com.charlesbeaumont.second-brain.sidecar"
PLIST="$HOME/Library/LaunchAgents/${LABEL}.plist"
LOG_DIR="$HOME/Library/Logs/SecondBrain"
PORT="${SECOND_BRAIN_PORT:-1234}"

mkdir -p "$HOME/Library/LaunchAgents" "$LOG_DIR" "$DATA_DIR/db"

if [ -x "$APP_SIDECAR" ]; then
  TARGET_SCRIPT="$APP_SIDECAR"
  WORKDIR="$DATA_DIR"
else
  TARGET_SCRIPT="${REPO_DIR}/scripts/sidecar.sh"
  WORKDIR="$REPO_DIR"
fi

launchctl bootout "gui/$(id -u)/${LABEL}" 2>/dev/null || true
sleep 1

if lsof -ti :"$PORT" >/dev/null 2>&1; then
  lsof -ti :"$PORT" | xargs kill 2>/dev/null || true
  sleep 1
fi

cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>${TARGET_SCRIPT}</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${WORKDIR}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>SECOND_BRAIN_PORT</key>
    <string>${PORT}</string>
    <key>SECOND_BRAIN_DATA_DIR</key>
    <string>${DATA_DIR}</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>ThrottleInterval</key>
  <integer>3</integer>
  <key>StandardOutPath</key>
  <string>${LOG_DIR}/sidecar.log</string>
  <key>StandardErrorPath</key>
  <string>${LOG_DIR}/sidecar.err.log</string>
</dict>
</plist>
EOF

launchctl bootstrap "gui/$(id -u)" "$PLIST"

for i in $(seq 1 30); do
  if curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:${PORT}/destinations" | grep -q 200; then
    echo "Second Brain background helper running on http://127.0.0.1:${PORT} (ready in ${i}s)"
    echo "  script: ${TARGET_SCRIPT}"
    echo "  data:   ${DATA_DIR}/db"
    exit 0
  fi
  sleep 1
done

echo "Helper loaded, but port ${PORT} did not answer in 30s. Check ${LOG_DIR}/sidecar.err.log" >&2
exit 1
