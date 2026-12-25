#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
APP_SRC="$REPO_DIR/clients/desktop/target/release/bundle/macos/Second Brain.app"
APP_DST="/Applications/Second Brain.app"
DATA_DIR="$HOME/Library/Application Support/SecondBrain"
BACKUP_DIR="$DATA_DIR/backups"
LABEL="com.charlesbeaumont.second-brain.sidecar"
PORT="${SECOND_BRAIN_PORT:-1234}"

cd "$REPO_DIR"

echo "1/6 Building standalone MCP server & inline MCP Apps UI..."
mise exec -- pnpm mcp:build

echo "2/6 Building release Tauri v2 Second Brain.app..."
(cd "$REPO_DIR/clients/desktop" && mise exec -- pnpm exec tauri build --bundles app)

echo "3/6 Packaging runtime, sidecar, and MCP inside staged Second Brain.app..."
STAGE_DIR="/tmp/second-brain-stage"
STAGE_APP="$STAGE_DIR/Second Brain.app"
rm -rf "$STAGE_DIR"
mkdir -p "$STAGE_DIR"
ditto "$APP_SRC" "$STAGE_APP"
RES_DIR="$STAGE_APP/Contents/Resources"
rm -rf "$RES_DIR/mcp" "$RES_DIR/sidecar" "$RES_DIR/runtime"
mkdir -p "$RES_DIR/mcp" "$RES_DIR/sidecar" "$RES_DIR/runtime"

cp "$REPO_DIR/clients/mcp/dist/server.mjs" "$RES_DIR/mcp/server.mjs"
cp "$REPO_DIR/clients/mcp/dist/app.html" "$RES_DIR/mcp/app.html"
ln -sfn "../runtime/node_modules" "$RES_DIR/mcp/node_modules"

cp "$REPO_DIR/scripts/sidecar-app.sh" "$RES_DIR/sidecar/run.sh"
chmod +x "$RES_DIR/sidecar/run.sh"

for entry in based.ts based.schema.ts based.secrets.ts based.populate.ts based.infra.ts based-typed.ts tsconfig.json types.d.ts; do
  if [ -e "$REPO_DIR/$entry" ]; then
    cp "$REPO_DIR/$entry" "$RES_DIR/runtime/$entry"
  fi
done
cp -R "$REPO_DIR/packages" "$RES_DIR/runtime/packages"
cp -R "$REPO_DIR/functions" "$RES_DIR/runtime/functions"
cp -R "$REPO_DIR/apps" "$RES_DIR/runtime/apps"

# Minimal prod-only package.json for the Based runtime (MCP is already self-contained)
node -e "
const fs = require('node:fs');
const pkg = JSON.parse(fs.readFileSync('$REPO_DIR/package.json', 'utf8'));
const prod = {
  name: pkg.name,
  private: true,
  type: 'module',
  packageManager: pkg.packageManager,
  dependencies: {
    '@based/sdk': pkg.dependencies['@based/sdk'],
    'lucide-react': pkg.dependencies['lucide-react'],
    'react': pkg.dependencies['react'],
    'react-dom': pkg.dependencies['react-dom'],
  },
};
fs.writeFileSync('$RES_DIR/runtime/package.json', JSON.stringify(prod, null, 2) + '\n');
"
cp "$REPO_DIR/pnpm-workspace.yaml" "$RES_DIR/runtime/pnpm-workspace.yaml"
cp "$REPO_DIR/.npmrc" "$RES_DIR/runtime/.npmrc"
(cd "$RES_DIR/runtime" && mise x node@24.11.1 pnpm@11 -- pnpm install --prod --offline >/dev/null 2>&1 || mise x node@24.11.1 pnpm@11 -- pnpm install --prod >/dev/null)
rm -f "$RES_DIR/runtime/.npmrc" "$RES_DIR/runtime/pnpm-workspace.yaml"

echo "4/6 Stopping running app & helper cleanly and backing up Application Support DB..."
if pgrep -x "second-brain" >/dev/null; then
  pkill -x "second-brain" || true
  sleep 0.5
fi

# Flush Based DB to disk before stopping LaunchAgent
if curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:${PORT}/destinations" | grep -q 200; then
  mise exec -- node -e "
    import { createClient } from './based-typed.ts';
    const c = createClient({ url: 'ws://127.0.0.1:${PORT}', silent: true });
    await c.setAuthState({ token: 'local', type: 'based' });
    await c.call('based:db-save', { db: 'default' }).catch(() => {});
    await c.destroy();
  " 2>/dev/null || true
fi

launchctl bootout "gui/$(id -u)/${LABEL}" 2>/dev/null || true
sleep 1

mkdir -p "$DATA_DIR/db" "$BACKUP_DIR"

# First-time migration from dev checkout tmp/db -> Application Support/SecondBrain/db
if [ ! -d "$DATA_DIR/db/default" ] && [ -d "$REPO_DIR/tmp/db/default" ]; then
  echo "    Migrating existing local DB from repo tmp/db -> $DATA_DIR/db ..."
  ditto "$REPO_DIR/tmp/db" "$DATA_DIR/db"
fi

# First-time .env copy into Application Support
if [ ! -f "$DATA_DIR/.env" ] && [ -f "$REPO_DIR/.env" ]; then
  cp "$REPO_DIR/.env" "$DATA_DIR/.env"
  chmod 600 "$DATA_DIR/.env"
fi

# Rolling pre-upgrade snapshot (keep newest 20)
if [ -d "$DATA_DIR/db/default" ]; then
  STAMP="$(date +%Y%m%d-%H%M%S)"
  ditto "$DATA_DIR/db" "$BACKUP_DIR/pre-upgrade-${STAMP}"
  echo "    Backup saved: $BACKUP_DIR/pre-upgrade-${STAMP}"
  ls -1dt "$BACKUP_DIR"/pre-upgrade-* 2>/dev/null | tail -n +21 | while IFS= read -r OLD; do
    rm -rf "$OLD"
  done
fi

# Clear ephemeral dev web-bundle cache in work dir so the new bundle serves cleanly
rm -rf "$DATA_DIR/work/tmp/dev"

echo "5/6 Installing /Applications/Second Brain.app..."
rm -rf "$APP_DST"
ditto "$STAGE_APP" "$APP_DST"
rm -rf "$STAGE_DIR"
codesign --force --deep --sign - --timestamp=none "$APP_DST" >/dev/null 2>&1 || true

echo "6/6 Starting background helper from /Applications/Second Brain.app..."
"$REPO_DIR/scripts/install-helper.sh"

mise exec -- node -e "
  import { createClient } from './based-typed.ts';
  const c = createClient({ url: 'ws://127.0.0.1:${PORT}', silent: true });
  const s = await c.query('snippets', { limit: 1000 }).get();
  const e = await c.query('entities').get();
  console.log('Verified live data in Application Support -> snippets:', s.length, '| people:', e.people.length, '| projects:', e.projects.length, '| topics:', e.topics.length, '| embedded:', e.embeddedCount.count);
  await c.destroy();
"
