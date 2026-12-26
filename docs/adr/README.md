# Architecture Decision Records (ADRs)

Lightweight record of durable decisions we want to maintain across sessions. Keep each ADR short (one screen), concrete, and explicit about when to revisit.

## Index

| ID                                                                      | Decision                                                                                                             | Status                 | Date       | Scope             |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------- | ---------- | ----------------- |
| [ADR-0001](./0001-based-as-single-source-of-truth.md)                   | Use Based as the single source of truth (retiring Bear, keeping LLM Wiki separate)                                   | Accepted               | 2026-12-02 | Architecture      |
| [ADR-0002](./0002-flat-stream-multi-label-and-stateful-threads.md)      | One flat stream of verbatim, unbounded snippets with 4 entity types and stateful threads only                        | Superseded by ADR-0007 | 2026-12-02 | Data Model        |
| [ADR-0003](./0003-tauri-v2-and-local-warm-sidecar.md)                   | Tauri v2 Rust desktop shell with a single warm local Based sidecar and no local auth                                 | Accepted               | 2026-12-02 | Runtime & Desktop |
| [ADR-0004](./0004-minimal-clustered-list-ui-and-chip-reorg.md)          | Minimal clustered list UI, `1`–`6` cluster shortcuts, separate Find, and clickable chip move popovers                | Superseded by ADR-0009 | 2026-12-02 | UI & UX           |
| [ADR-0005](./0005-local-mcp-server-with-mcp-apps-ui.md)                 | Local MCP server with MCP Apps UI, 5 intent-level tools, and strict human-curated boundaries                         | Superseded by ADR-0016 | 2026-12-02 | MCP & Agents      |
| [ADR-0006](./0006-capture-launcher-integration-contract.md)             | Local HTTP endpoints and `requestId` idempotency for Capture Launcher integration                                    | Accepted               | 2026-12-02 | Integration       |
| [ADR-0007](./0007-three-entity-taxonomy-and-radar-threads.md)           | Simplify to three entity types (`person`, `project`, `topic`) and non-task radar threads                             | Accepted               | 2026-12-02 | Data Model        |
| [ADR-0008](./0008-manage-popover-and-json-themes.md)                    | Lightweight Manage popover (`m`) and JSON-configurable soft themes                                                   | Accepted               | 2026-12-02 | UI & UX           |
| [ADR-0009](./0009-unified-search-weekly-date-and-entity-picker.md)      | Unified search bar (`/tag`), weekly Date window, entity picker, Capture/Shortcuts popovers, sticky footer            | Accepted               | 2026-12-03 | UI & UX           |
| [ADR-0010](./0010-openrouter-vector-search.md)                          | Hybrid semantic vector search via Based `vector` prop and OpenRouter embeddings (`openai/text-embedding-3-small`)    | Accepted               | 2026-12-03 | Architecture      |
| [ADR-0011](./0011-self-contained-app-bundle-and-application-support.md) | Self-contained `/Applications/Second Brain.app` bundle + `~/Library/Application Support/SecondBrain/` data & backups | Accepted               | 2026-12-04 | Runtime & Desktop |
| [ADR-0012](./0012-icloud-per-device-oplog-sync.md)                      | Decentralized Things-style per-device JSONL op-log backup & CRDT sync via iCloud Drive (local embeddings)            | Superseded by ADR-0013 | 2026-12-05 | Architecture      |
| [ADR-0013](./0013-github-repo-sharded-oplog-sync.md)                    | Private GitHub repo transport with unique device IDs, monthly sharding, and 20s debounced push                       | Superseded by ADR-0014 | 2026-12-06 | Architecture      |
| [ADR-0014](./0014-cloudflare-worker-d1-oplog-sync.md)                   | Personal Cloudflare Worker + D1 monotonic op-log sync relay (`GET /ops?since=seq`, `POST /ops`, Bearer secret)       | Accepted               | 2026-12-10 | Architecture      |
| [ADR-0015](./0015-minimal-ui-copy.md)                                   | Minimal UI copy — no explanatory prose, technical parentheticals, or internal sync telemetry in UI chrome            | Accepted               | 2026-12-11 | UI & UX           |
| [ADR-0016](./0016-stay-in-place-transition-state.md)                    | Stay-in-Place transition state for view-changing actions, open-only Threads, and `/` search vs `#` tag filter        | Accepted               | 2026-04-19 | UI & UX           |
| [ADR-0017](./0017-data-model-stability-and-compaction.md)               | Additive-only schema/wire migrations, `pref.set` settings sync, and watermark-safe D1 `POST /compact`                | Superseded by ADR-0019 | 2026-04-19 | Architecture      |
| [ADR-0018](./0018-batch-capture-mcp-and-agent-plugin.md)                | Batch capture over MCP, no silent entity creation, `update_snippets`, and the agent plugin in `plugin/`              | Accepted               | 2026-12-13 | MCP & Agents      |
| [ADR-0019](./0019-keep-the-full-op-log.md)                              | Keep the full op log: no compaction, read-only cursor, crash-safe apply, byte-limited pushes                         | Accepted               | 2026-12-25 | Architecture      |
| [ADR-0020](./0020-this-mac-only-and-daily-log-backups.md)               | Serve only this Mac, connect by page host, daily log backups, and startup retry                                      | Accepted               | 2026-12-25 | Runtime & Desktop |
| [ADR-0021](./0021-undo-and-kept-drafts.md)                              | `Cmd+Z` undoes the last snippet change, and a new capture stays a draft until it is saved                            | Accepted               | 2026-12-26 | UI & UX           |
| [ADR-0022](./0022-quieter-list.md)                                      | Labels as a dot plus text, relative dates, no hairlines or shortcut numbers at rest                                  | Accepted               | 2026-12-26 | UI & UX           |
| [ADR-0023](./0023-one-label-list-and-bare-new-window.md)                | Clicking a label opens the same checklist as `l`, and New is only a text field with one quiet line                   | Accepted               | 2026-12-26 | UI & UX           |
| [ADR-0024](./0024-command-menu-on-cmd-k.md)                             | `Cmd+K` opens one command menu; `Cmd+F` and `/` still focus search                                                   | Accepted               | 2026-12-26 | UI & UX           |
| [ADR-0025](./0025-entity-pages-as-plain-lists.md)                       | People, Projects, and Topics are plain lists; `→` opens and `←` goes back                                            | Accepted               | 2026-12-26 | UI & UX           |
| [ADR-0026](./0026-three-theme-families-and-calmer-settings.md)          | Three Japanese theme families in light and dark; Settings has Labels, Appearance, and Sync                           | Accepted               | 2026-12-26 | UI & UX           |

## How we track ADRs

1. **Check before changing:** Before altering architecture, schema, shortcuts, or external contracts, scan the index above.
2. **Respect `Accepted` ADRs:** Never silently override an accepted decision. If a decision no longer holds, propose a new ADR that supersedes it and get Charles's sign-off.
3. **Add in the same commit:**
   - Copy [`template.md`](./template.md) to `docs/adr/NNNN-short-slug.md` (next 4-digit number).
   - Add a row to the Index table above.
   - If superseding an older ADR, update the old ADR's `Status` to `Superseded by ADR-NNNN` and update its row in the Index table.
4. **Validate:** Run `mise exec -- pnpm adr:check` to verify every ADR file is indexed, numbered cleanly, and follows the required structure.

## Valid statuses

- `Proposed` — drafted for discussion, not yet approved.
- `Accepted` — active decision; follow it unless superseded.
- `Superseded by ADR-NNNN` — replaced by a newer decision (kept for history).
- `Deprecated` — no longer relevant (feature removed).
