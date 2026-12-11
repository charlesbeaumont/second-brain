#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
APP_SRC="$REPO_DIR/clients/desktop/target/release/bundle/macos/Second Brain.app"
OUT_DIR="$REPO_DIR/dist"
ARCH="${RELEASE_ARCH:-$(uname -m)}"
VERSION="${RELEASE_VERSION:-$(node -p "require('$REPO_DIR/clients/desktop/tauri.conf.json').version || '0.1.0'")}"

run_pnpm() {
  if command -v mise >/dev/null 2>&1 && [ -z "${CI:-}" ]; then
    mise x node@24.11.1 pnpm@11 -- pnpm "$@"
  else
    pnpm "$@"
  fi
}

cd "$REPO_DIR"

echo "1/4 Building standalone MCP server & inline MCP Apps UI..."
run_pnpm mcp:build

echo "2/4 Building release Tauri v2 Second Brain.app..."
(cd "$REPO_DIR/clients/desktop" && run_pnpm exec tauri build --bundles app)

echo "3/4 Packaging self-contained runtime, sidecar, and MCP inside Second Brain.app..."
STAGE_DIR="/tmp/second-brain-release-stage"
STAGE_APP="$STAGE_DIR/Second Brain.app"
rm -rf "$STAGE_DIR"
mkdir -p "$STAGE_DIR" "$OUT_DIR"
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
(cd "$RES_DIR/runtime" && (run_pnpm install --prod --offline >/dev/null 2>&1 || run_pnpm install --prod >/dev/null))
rm -f "$RES_DIR/runtime/.npmrc" "$RES_DIR/runtime/pnpm-workspace.yaml"

# Ad-hoc sign the self-contained bundle so macOS accepts the embedded resources cleanly
codesign --force --deep --sign - "$STAGE_APP" >/dev/null 2>&1 || true

echo "4/4 Creating DMG, ZIP, and SHA256SUMS in dist/..."
BASE_NAME="Second-Brain-${VERSION}-macos-${ARCH}"
DMG_PATH="$OUT_DIR/${BASE_NAME}.dmg"
ZIP_PATH="$OUT_DIR/${BASE_NAME}.zip"
DMG_ROOT="$STAGE_DIR/dmg-root"

rm -rf "$DMG_ROOT" "$DMG_PATH" "$ZIP_PATH"
mkdir -p "$DMG_ROOT"
ditto "$STAGE_APP" "$DMG_ROOT/Second Brain.app"
ln -s /Applications "$DMG_ROOT/Applications"

hdiutil create \
  -volname "Second Brain" \
  -srcfolder "$DMG_ROOT" \
  -ov \
  -format UDZO \
  "$DMG_PATH" >/dev/null

ditto -c -k --sequesterRsrc --keepParent "$STAGE_APP" "$ZIP_PATH"
(cd "$OUT_DIR" && shasum -a 256 "${BASE_NAME}.dmg" "${BASE_NAME}.zip" > SHA256SUMS.txt)

rm -rf "$STAGE_DIR"
echo "Release artifacts ready:"
ls -lh "$DMG_PATH" "$ZIP_PATH" "$OUT_DIR/SHA256SUMS.txt"
