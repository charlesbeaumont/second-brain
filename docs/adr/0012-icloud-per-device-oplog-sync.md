# ADR-0012: Decentralized per-device op-log backup and sync via iCloud Drive

- **Status:** Superseded by ADR-0013
- **Date:** 2026-12-05
- **Scope:** Architecture

## Context

Second Brain uses a local Based graph database on Mac for `<300ms` queries, MCP, and local OpenRouter vector search. Putting live Based `.sdb` binary files directly in iCloud Drive risks corruption from non-atomic sync, while heavy collaborative CRDT binaries (Y.js / Automerge) add unnecessary complexity and opaque formats for a single user capturing 10–20 items per day across 2–3 devices.

## Decision

Adopt a Things-style **event-sourced, per-device append-only op-log** stored in iCloud Drive (`~/Library/Mobile Documents/com~apple~CloudDocs/SecondBrain/events/`):

- **Per-device append-only JSONL files:** Each device writes ONLY to its own file (`events/<deviceId>.jsonl`), eliminating iCloud file-conflict copies by construction.
- **Stable cross-device identity:** Every `snippet` carries a permanent `uuid` alias; entities (`person`, `project`, `topic`) identify by `(entityType, slug)`.
- **Pure op-CRDT reducer (`shared/oplog.ts`):** Deterministic `(ts, dev, id)` ordering, per-field LWW for scalar fields (`body`, `kind`, `status`, entity metadata), **LWW-Element-Set** for snippet tags (`addTag` / `removeTag` so offline multi-device tag edits union cleanly), and tombstone deletes.
- **Embeddings stay strictly local:** The remote log stores only verbatim human data (~180 KB for 550 notes). Replaying the log into a fresh Based DB rebuilds the complete brain in `<150ms`, and `backfill-embeddings` regenerates vectors locally on Mac.
- **Automatic sync + disaster recovery:** Local Based writes append immediately to `events/<mac>.jsonl`, a Based boot `job` watches `events/*.jsonl` to replay foreign device ops (e.g. from a future iPhone app) into Based and embed them automatically, and `make rebuild-from-icloud` rebuilds a fresh local DB from iCloud Drive in one command.

## Consequences

- Backup and multi-device sync share a single, plain-text, human-inspectable source of truth with full change history.
- Local Based keeps 100% of its speed, live queries, and vector search without diminishing its model.
- Future iOS SwiftUI app only needs to implement the same ~150-line JSONL op-CRDT reducer over iCloud Drive (`NSFileCoordinator` / `NSMetadataQuery`).

## Revisit when

Event logs grow past ~20,000 operations (add monthly compacted snapshots in `snapshots/state-YYYY-MM.json` so cold boot stays `<50ms`).
