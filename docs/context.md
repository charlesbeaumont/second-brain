# Second Brain — Shared Context

Living shared context for Charles and AI agents working on this repository. Update this file whenever architecture, schema, UX, or roadmap status changes. For durable decisions and their rationale, see [`docs/adr/README.md`](./adr/README.md).

---

## 1. What this system is

A personal, keyboard-first second brain built for Charles Beaumont (CTO & co-founder at TheyDo, running GTD with Things for tasks). It holds what sits outside direct tasks — it is explicitly **not** a task manager:

- **Verbatim snippets** (thoughts, decisions, and open threads — Dutch or English, unbounded length)
- **Three entity types**: `person`, `project` (`work` or `personal`), and `topic` (areas, running lists, and recurring agendas/forums) — multi-assignable on any snippet
- **Inbox**: any snippet with zero assigned entities
- **Radar threads**: the _only_ items that carry state (`open` / `resolved`, shown as a quiet `●` radar dot — no checkboxes, no due dates)

Bear is retired for this workflow, and LLM Wiki experiments are intentionally kept separate.

---

## 2. System architecture

One warm local **Based** runtime is the single source of truth; three thin clients connect to it concurrently:

```
                   ┌──────────────────────────────┐
                   │   Warm Local Based Sidecar   │
                   │   (localhost:1234, graph DB) │
                   └───────▲──────▲───────▲───────┘
                           │      │       │
        WebSocket (live) ──┘      │       └── HTTP POST/GET
                                  │           (/capture-snippet, /destinations)
   ┌──────────────────┐   ┌───────┴─────────┐   ┌─────────────────────────┐
   │ Tauri v2 Desktop │   │ Local MCP Apps  │   │ Capture Launcher (macOS)│
   │ (Rust shell +    │   │ Server (mcp/)   │   │ charlesbeaumont/        │
   │  minimal React)  │   │ stdio + HTTP    │   │ capture-launcher        │
   └──────────────────┘   └─────────────────┘   └─────────────────────────┘
```

- **Performance target**: Superhuman-snappy — always `<300ms` (targeting `<16ms` optimistic UI updates, `<1ms` in-memory filtering/clustering, `<30ms` menu-bar window wake).
- **Local auth**: None (`authorize` fail-closed allowlist for Second Brain functions locally).
- **Backup / Sync**: Personal Cloudflare Worker + D1 SQLite monotonic op-log (`cloud/sync-worker/`, `ADR-0014`).
- **Local backups**: `backups/daily-*` holds the op log per day (14 kept). To restore one, stop the helper, copy its `events/` over `sync/events/`, start the helper and run Full repair in Settings (`ADR-0020`).

---

## 3. Data model (`based.schema.ts`)

| Type      | Key Props                                                                                                                                                                                                                                                                                                                                                                                | Notes                                                                                                                                                                 |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `snippet` | `body` (unbounded `string`, `min: 1`, `required: true`, lz4 compressed), `kind` (`'thought' \| 'decision' \| 'thread'`), `status` (`'open' \| 'resolved'`), `resolvedAt` (`timestamp`), `unassigned` (`boolean`), `requestId` (`alias`, optional), `createdAt` (`timestamp`, `on: 'create'`), `updatedAt` (`timestamp`, `on: 'update'`), `people` / `projects` / `topics` (`references`) | Verbatim text; sorted newest-first via free `.sort('id', 'desc')`. Only `thread` uses `status` / `resolvedAt`. `requestId` makes Capture Launcher retries idempotent. |
| `person`  | `name` (`maxBytes: 80`, required), `slug` (`alias`, `format: 'slug'`), `role` (`maxBytes: 120`)                                                                                                                                                                                                                                                                                          | Auto-inverse `snippets` list.                                                                                                                                         |
| `project` | `name` (`maxBytes: 100`, required), `slug` (`alias`, `format: 'slug'`), `scope` (`'work' \| 'personal'`), `status` (`'active' \| 'paused' \| 'done'`), `description` (`maxBytes: 400`)                                                                                                                                                                                                   | Covers work initiatives and personal projects.                                                                                                                        |
| `topic`   | `name` (`maxBytes: 80`, required), `slug` (`alias`, `format: 'slug'`), `description` (`maxBytes: 400`)                                                                                                                                                                                                                                                                                   | Covers areas, running lists, and recurring agendas/forums (`Product`, `Tools to try`, `EPD Biweekly`, `TLC/OOTC`).                                                    |

---

## 4. UI & interaction model

- **`1`–`6`**: Switch clustering (`1` Date, `2` People, `3` Projects, `4` Topics, `5` Threads, `6` Inbox).
- **Type anywhere / `/`**: Focuses the cluster/tag filter bar (`<1ms` in memory). `Esc` clears.
- **`Cmd+F`**: Opens the separate compact Find bar for searching wording inside snippet bodies.
- **`m` (Manage popover)**: Manage `People`, `Projects`, `Topics`, `Threads`, `Inbox`, and JSON `Theme` presets (`Ember Dark/Light`, `Catppuccin Latte/Mocha`, `Things Paper`, `Claude Warm`, `Rosé Pine Dawn/Moon`, `Nord Soft`, plus custom JSON editor).
- **Click any right-aligned chip**: Opens an inline popover to **Move** (replace clicked chip), **+ Add**, **Remove**, or **Filter >** (`Option+Click` filters directly).
- **Row shortcuts**: `j`/`k` move, `c` inline capture, `l` edit labels, `t` change kind, `r` resolve/reopen thread, `Cmd+Z` undo the last change.

---

## 5. Build roadmap & current status

- [x] **Phase 0 — Project & decision setup**: Based scaffold (`mise.toml`), Git repo, `CLAUDE.md`, living docs, ADR system (`pnpm adr:check`).
- [x] **Phase 1 — Schema, functions & Capture Launcher HTTP API**: 3-entity schema (`snippet`, `person`, `project`, `topic`), radar threads, live queries, write functions, `/destinations` & `/capture-snippet`, `based test` suites.
- [x] **Phase 2 — Minimal clustered UI (`apps/web/`)**: Single-canvas list, `1`–`6` clustering, instant type-to-filter, separate `Cmd+F` Find, clickable right-aligned chip popovers, `m` Manage popover, JSON-configurable soft themes, browser e2e tests, and one-off Bear import.
- [x] **Phase 3 — Local MCP server + MCP Apps UI (`clients/mcp/`)**: Built with `@modelcontextprotocol/server` v2 + `@modelcontextprotocol/ext-apps` v2, 7 intent-level tools (including bulk `capture_snippets` and `upsert_entities`, hybrid keyword + Based vector `search_brain`, proactive `get_context`), inline `ui://second-brain/app.html` (`text/html;profile=mcp-app`), stdio + Streamable HTTP transports, and `pnpm mcp:test` integration test.
- [x] **Phase 4 — Tauri v2 desktop app & background helper (`clients/desktop/`)**: Pinned Rust (`1.100.1`) in `mise.toml`, built Twin Mind (`Kon` `#0F2540` on `Shironeri` `#FCFAF2`) woodblock icon (`make icon`), macOS LaunchAgent background helper (`make helper-install`), and native `Second Brain.app` Tauri v2 shell (`make app` / `make install` / `make release`) with menu-bar tray and close-to-hide `<30ms` wake.
- [x] **Cloudflare Worker + D1 Op-Log Sync (`ADR-0014`, superseding `ADR-0013`):** Standalone `cloud/sync-worker/` (Cloudflare Worker + D1 SQLite, `$0/mo` free tier, immutable `ops(seq, id, dev, ts, payload)` table, 256-bit Bearer secret, `GET /ops?since=seq` + `POST /ops`), compact v2 JSONL op-CRDT (`packages/core/oplog.ts`), focus-triggered + manual sync, 500 ms desktop debounce, immediate iOS capture/edit/delete push, local-only embeddings.
- [x] **Native SwiftUI iPhone App (`clients/ios/`)**: Zero-dependency Swift 6 + SwiftUI iOS app (`XcodeGen` `clients/ios/project.yml`, full-bleed Twin Mind `Kon` on `Shironeri` woodblock icon, 1-to-1 `OpLog.swift` CRDT engine, Keychain-backed Cloudflare D1 sync, Share Sheet extension, Home Screen Quick Action, App Intent, Things-style swipe-to-select bulk bar, sticky teardrop pull-to-refresh, shared `DesignSystem.swift` tokens).
- [x] **Things-style Archive / Logbook**: `archivedAt` + compact `sa`/`su` ops across desktop & iOS (`7` Logbook, `a`/`⌘⌫` to archive, permanent delete only inside Logbook with confirmation).
- [x] **Agent plugin & batch capture (`ADR-0018`)**: `plugin/` holds the shareable `second-brain` plugin (`capture`, `cleanup-brain`; no personal skills) and starts the MCP server from the installed app; `capture_snippets` is one `capture-snippets` batch call that never creates entities unasked; `update_snippets` handles bulk labels and archive. Daily reflection stays in Bear.
- [ ] **Phase 6 — Capture Launcher `BasedProvider`**: Add `BasedProvider` to `charlesbeaumont/capture-launcher` and retire `BearProvider`.
