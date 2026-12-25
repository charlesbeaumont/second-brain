# ADR-0019: Keep the full op log and never compact it

- **Status:** Accepted
- **Date:** 2026-12-25
- **Scope:** Architecture

## Context

ADR-0017 shrank the cloud log by replacing old ops with a snapshot. Snapshot ops carried the time of the compaction, so they beat offline edits made earlier but synced later: the phone reverted its own edit while the Mac kept it. Together with a cursor bug, compaction could also delete a note from the cloud that another device had never read. It ran on nearly every sync, because local logs never shrink.

## Decision

1. **No compaction.** Clients never rewrite cloud history and the Worker has no `/compact` route. Older app versions get a 404 and carry on syncing.
2. **The cursor only follows rows a device has read.** It never moves to the `latestSeq` of a push response.
3. **Pulled is not applied.** `sync/pending-apply` exists from the moment pulled ops enter the log until the database has them. A sync that finds it applies the whole log.
4. **Pushes are limited by bytes and by count.** An op the Worker refuses is skipped and reported, and never blocks the others.
5. **One sync at a time** per sync folder, through `sync/sync.lock`. Every cloud request has a timeout.
6. **Carried over from ADR-0017:** schema and wire changes are additive only, older clients ignore unknown ops and fields, and shared settings sync as `pref.set`.

## Consequences

- Devices converge on the same text whatever order they sync in.
- The cloud log grows with history. At a few thousand small ops a month this stays far below the D1 limits.
- Snapshots written before this decision stay in the log and still count as ordinary ops.

## Revisit when

- A first sync on a new device takes more than a few seconds, or the D1 database passes 100 MB. Any new design must keep the original op ids and timestamps.
