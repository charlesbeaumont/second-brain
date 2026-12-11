# ADR-0014: Personal Cloudflare Worker + D1 monotonic op-log sync relay

- **Status:** Accepted
- **Date:** 2026-12-10
- **Scope:** Architecture

## Context

GitHub's Contents API (ADR-0013) introduced unnecessary friction for a personal sync engine: full-file Base64 uploads, SHA-1 diffing, 409 conflict retries, and OAuth Device Flow / Safari suspension quirks on iOS. Meanwhile, Based Cloud is still early access, personal iCloud is disallowed on work Macs, and Cloudflare Zero Trust cannot be used because the work laptop is bound to the employer's Zero Trust account.

## Decision

Keep local Based DB on Mac (for `<3 ms` queries, local Capture Launcher HTTP endpoints, local MCP server + MCP Apps UI, and local OpenRouter vector search) and keep the compact v2 op-CRDT (`shared/oplog.ts` + `ios/Sources/OpLog.swift`), replacing the GitHub transport with a minimal **Cloudflare Worker + D1 SQLite** sync relay (`sync-worker/`) hosted on Charles's personal Cloudflare account (`$0/mo` free tier):

- **Immutable monotonic SQLite change log:** Single table `ops (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, dev TEXT NOT NULL, ts INTEGER NOT NULL, payload TEXT NOT NULL)`. Writes use `INSERT OR IGNORE` so concurrent pushes never collide or overwrite rows.
- **O(delta) sync at any scale:** `GET /ops?since=<lastSeq>&limit=2000` uses D1's primary-key index to transfer only new ops (~30 ms, `<1 KB` even with tens of thousands of items). `POST /ops` inserts batches atomically.
- **Full deterministic recovery:** Any device can run a full repair (`GET /ops?since=0`) to replay the entire canonical history from D1; D1 also provides 30-day Time Travel backups.
- **Simple, zero-overlap auth:** One 256-bit random Bearer secret (`wrangler secret put BRAIN_TOKEN`), verified via constant-time SHA-256 comparison (`crypto.subtle.digest`), stored `0600` on Mac (`cloud-auth.json`) and encrypted in iOS Keychain. Never expires and never conflicts with corporate Cloudflare Zero Trust.
- **Calm sync triggers:** Focus-triggered pull + manual `↻` button on both platforms, 20s debounced push on desktop edits (`fs.watch`), and immediate push (`UIBackgroundTask`) on iOS capture/edit/delete.

## Consequences

- Deletes ~750 lines of GitHub OAuth / SHA / ETag / merge-retry plumbing across Mac and iOS.
- Zero server, OS, or TLS maintenance; `$0/mo` free tier never pauses on inactivity.
- Local Based DB and all local endpoints remain untouched and 100% offline-capable.

## Revisit when

Total ops exceed ~50,000 (add a compacted `GET /snapshot` endpoint on the Worker so cold-starting a brand-new device stays `<200 ms`) or Based Cloud reaches GA.
