# ADR-0017: Data Model Stability, Additive Migrations, and Op-Log Compaction

- **Status:** Superseded by ADR-0019
- **Date:** 2026-04-19
- **Deciders:** Charles Beaumont

## Context

Second Brain now runs concurrently across multiple Macs (personal and work) and an iPhone sharing a single Cloudflare D1 op-log (`ADR-0014`). As features evolve (such as Personal Topics, entity archiving, and shared settings), two long-term operational invariants must hold:

1. **Zero coordinated upgrades:** Updating one device must never break sync or corrupt state on another device running an older build.
2. **Bounded log growth:** Over years of daily captures, edits, and re-tagging, an append-only op-log grows linearly with history rather than live state. Compaction must shrink D1 safely without stranding an offline device that hasn't pulled recent ops yet.

## Decision

1. **Additive-Only Schema & Wire Format:**
   - Every new Based schema prop MUST be optional or specify a safe default; existing props and types are never destructively renamed or removed in place.
   - Every new compact v2 JSONL op code or field MUST be ignorable by older clients (`deserializeV2` skips unknown op codes; unknown keys are ignored).
2. **Shared Settings via `pref.set` (`ps`):**
   - Lightweight user preferences (such as theme preference) sync through the existing op-log as `pref.set` LWW ops (`{ o: 'ps', k, v }`), automatically inheriting Bearer auth and optional AES-256-GCM E2EE with zero extra endpoints.
3. **Watermark-Safe D1 Compaction (`POST /compact`):**
   - D1 tracks per-device pull watermarks in `devices(dev, last_seq, updated_at)` updated on `GET /ops?since=seq&dev=<deviceId>`.
   - `POST /compact` replaces `ops` with `seq <= beforeSeq` using a minimal snapshot produced by `compactBrainStateToOps(reduceOps(ops))` inside a single atomic D1 batch.
   - By default, compaction refuses with `409` if any active device (seen within 30 days) has `last_seq < beforeSeq`, unless explicitly overridden with `force: true`.

## Consequences

- Devices can upgrade independently on their own schedule without migration downtime.
- Theme and future preferences stay consistent across personal Mac, work Mac, and iPhone.
- D1 storage stays proportional to live knowledge rather than edit history, while protecting lagging devices from silent data loss.

## Revisit when

- Preferences grow beyond small JSON scalars and require per-field merging rather than whole-key LWW.
- Log size exceeds Cloudflare D1 single-batch limits and needs multi-step cursor compaction.
