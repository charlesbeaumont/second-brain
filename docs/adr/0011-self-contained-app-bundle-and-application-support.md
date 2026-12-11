# ADR-0011: Self-contained macOS app bundle and Application Support data directory

- **Status:** Accepted
- **Date:** 2026-12-04
- **Scope:** Runtime & Desktop

## Context

Running the live Based sidecar, database (`tmp/db/`), and Claude Desktop MCP server out of the `~/Workspace/second-brain/` git checkout coupled live personal data to development branches, tests, and `git clean`. Upgrading the app needs to replace code cleanly while preserving the database across schema migrations.

## Decision

Separate code, installed runtime, and user data into three standard macOS locations:

- **Source repo (`~/Workspace/second-brain/`):** Pure development workspace and isolated tests (`pnpm test`).
- **Installed app (`/Applications/Second Brain.app/`):** Self-contained read-only bundle built and installed via `make install`, holding the Tauri shell (`Contents/MacOS/second-brain`), standalone MCP server + MCP Apps HTML (`Contents/Resources/mcp/{server.mjs,app.html}`), prod-only Based runtime (`Contents/Resources/runtime/`), and sidecar launcher (`Contents/Resources/sidecar/run.sh`).
- **User data (`~/Library/Application Support/SecondBrain/`):** Persistent Based DB blocks (`db/`), local `.env` secrets (`chmod 600`), rolling pre-upgrade DB backups (`backups/pre-upgrade-*`, newest 20 kept), and a lightweight symlinked `work/` directory so `.app` stays read-only while Based persists straight into `Application Support/SecondBrain/db/`.

Every `make install` flushes Based to disk, stops the LaunchAgent, snapshots `db/` into `backups/`, swaps `/Applications/Second Brain.app`, restarts the LaunchAgent, and verifies live snippet counts (`make rollback` restores the newest backup in one command).

## Consequences

- `~/Workspace/second-brain/` can be branched, cleaned, or deleted without touching live data, the desktop app, or Claude Desktop's MCP server.
- `claude_desktop_config.json` points permanently to `/Applications/Second Brain.app/Contents/Resources/mcp/server.mjs` and receives upgrades automatically on `make install`.
- Bundled prod runtime increases `.app` size (~250 MB) in exchange for zero coupling to the dev checkout.

## Revisit when

You ship distributed builds to other Macs without `mise`/Node 24 preinstalled (at which point bundle the Node 24 binary inside `Contents/Resources/` too).
