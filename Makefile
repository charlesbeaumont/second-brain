# Second Brain — icon, background helper, MCP, and Tauri v2 desktop app tasks.
#
#   make icon              redraw resources/AppIcon-1024.png, AppIcon.icns, TrayIcon.png
#   make mcp-build         build standalone mcp/dist/server.mjs and mcp/dist/app.html
#   make app               build release Second Brain.app (Tauri v2)
#   make install           build, auto-backup Application Support DB, install /Applications/Second Brain.app + helper
#   make rollback          restore ~/Library/Application Support/SecondBrain/db from newest pre-upgrade backup
#   make helper-install    install & start the warm local Based LaunchAgent (port 1234)
#   make helper-uninstall  stop & remove the LaunchAgent
#   make helper-status     check whether the warm Based helper is responding

APP_BUNDLE := clients/desktop/target/release/bundle/macos/Second Brain.app

.PHONY: icon mcp-build helper-install helper-uninstall helper-status app open install release rollback rebuild-from-sync ios ios-open

icon:
	mkdir -p resources
	swift scripts/icon-brain.swift resources 1-bengara-shironeri
	mv resources/1-bengara-shironeri.png resources/AppIcon-1024.png
	swift scripts/icon-brain.swift --tray resources/TrayIcon.png
	swift scripts/icon-brain.swift --ios clients/ios/Resources/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png
	rm -rf resources/AppIcon.iconset
	mkdir -p resources/AppIcon.iconset
	for s in 16 32 128 256 512; do \
		sips -z $$s $$s resources/AppIcon-1024.png --out resources/AppIcon.iconset/icon_$${s}x$${s}.png >/dev/null; \
		sips -z $$((s*2)) $$((s*2)) resources/AppIcon-1024.png --out resources/AppIcon.iconset/icon_$${s}x$${s}@2x.png >/dev/null; \
	done
	iconutil -c icns resources/AppIcon.iconset -o resources/AppIcon.icns
	rm -rf resources/AppIcon.iconset

mcp-build:
	mise exec -- pnpm mcp:build

helper-install:
	./scripts/install-helper.sh

helper-uninstall:
	./scripts/uninstall-helper.sh

helper-status:
	@if curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:1234/destinations | grep -q 200; then \
		echo "Second Brain helper: UP (http://127.0.0.1:1234)"; \
		echo "  data:    $$HOME/Library/Application Support/SecondBrain/db"; \
		echo "  backups: $$(ls -1d "$$HOME/Library/Application Support/SecondBrain/backups"/pre-upgrade-* 2>/dev/null | wc -l | tr -d ' ') snapshots"; \
	else \
		echo "Second Brain helper: DOWN"; exit 1; \
	fi

app:
	cd clients/desktop && mise exec -- pnpm exec tauri build --bundles app

open: install
	open "/Applications/Second Brain.app"

install:
	./scripts/install-app.sh

release:
	./scripts/package-release.sh

rollback:
	./scripts/rollback.sh

rebuild-from-sync:
	mise exec -- node -e " \
		import { createClient } from './based-typed.ts'; \
		const c = createClient({ url: 'ws://127.0.0.1:1234', silent: true }); \
		const r = await c.call('sync-oplog', { action: 'rebuild' }); \
		console.log('Rebuilt from cloud sync log:', JSON.stringify(r)); \
		const b = await c.call('backfill-embeddings'); \
		console.log('Re-embedded locally:', JSON.stringify(b)); \
		await c.destroy(); \
	"

ios:
	xcodegen generate --spec clients/ios/project.yml --project clients/ios
	xcodebuild -project clients/ios/SecondBrain.xcodeproj -scheme SecondBrain -sdk iphonesimulator -configuration Debug CODE_SIGNING_ALLOWED=NO build

ios-open:
	xcodegen generate --spec clients/ios/project.yml --project clients/ios
	open clients/ios/SecondBrain.xcodeproj
