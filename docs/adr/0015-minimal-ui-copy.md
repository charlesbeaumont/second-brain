# ADR-0015: Minimal UI copy — no explanatory prose or internal telemetry in chrome

- **Status:** Accepted
- **Date:** 2026-12-11
- **Scope:** UI & UX

## Context

Second Brain is a calm, Things-inspired personal tool. Technical helper sentences ("Immutable SQLite change log…", "Credentials stay encrypted…"), parenthetical implementation details ("(from seq #0)"), and internal sync counters (`seq`, `ops`, `shards`, `deviceId`) clutter Settings and popovers and undermine the quiet aesthetic.

## Decision

Keep all UI chrome across desktop (`apps/web/`), MCP App (`mcp/ui/`), and iOS (`ios/`) strictly terse:

- **Labels are 1–3 words:** e.g. `Appearance`, `Sync`, `Sync Now`, `Full Resync`, `Disconnect`, `Connect`. Never append technical parentheticals like `(from seq #0)` or `(BRAIN_TOKEN)` to button or section labels.
- **Zero explanatory prose paragraphs in chrome:** Do not add footer/helper sentences explaining how storage, encryption, debouncing, or sync mechanics work under the hood. Put architecture explanations in `docs/` and ADRs, not in the UI.
- **No internal telemetry in Settings:** Omit `deviceId`, `seq`, `opCount`, and shard counts from user-facing Settings panels. Show only what is directly actionable (e.g. connection host, last synced time, or an actual error).
- **Short empty states:** At most one concise sentence when a view or connection has no items yet.

## Consequences

- Settings and popovers stay calm, scannable, and consistent with Things 3 / Linear.
- Any new UI surface must be reviewed against this rule before shipping.

## Revisit when

Second Brain adds a dedicated developer/diagnostics screen (opt-in only, hidden from normal Settings).
