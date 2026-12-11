# ADR-0002: One flat stream, multi-label entities, and stateful threads only

- **Status:** Superseded by ADR-0007
- **Date:** 2026-12-02
- **Scope:** Data Model

## Context

In Bear, placing a capture inside one destination note forced a single home even when ~60% of captures belonged to multiple areas (e.g., `Product` + a specific `Project` + a `Person`). Meanwhile, trying to maintain evergreen notes or process every thought caused triage backlogs and silent staleness, while open follow-ups ("waiting for") had no real home outside Things.

## Decision

Model the database as one flat stream of **`snippet`** nodes joined to four entity types: **`person`**, **`team`**, **`project`**, and **`topic`**.

- `snippet.body` is an **unbounded `string`** (no arbitrary `maxBytes` cap; compressed with Based's default `lz4`), stored **verbatim** in Dutch or English.
- A snippet may link to any number of people, teams, projects, and topics at once; a snippet with zero links is automatically in **Inbox** (`unassigned: true`).
- `snippet.kind` is `'thought' | 'decision' | 'thread'`. **Only `thread` carries state** (`status: 'open' | 'closed'`, optional `checkBy` and `closedAt` timestamps); thoughts and decisions stay stateless and age naturally down the timeline.
- Entities carry unique `slug` aliases to prevent duplicates (`"Charlie"` vs `"Charlie B."`).

## Consequences

- Zero folder tax at capture time and zero triage pressure on ordinary thoughts.
- 1:1 prep and weekly reviews become direct live queries over open threads and entity edges.
- Unbounded strings allocate outside the inline node record, which is fine because short hot fields (`name`, `slug`, `kind`, `status`, `unassigned`) stay inline.

## Revisit when

A fifth entity dimension proves genuinely distinct from `person`/`team`/`project`/`topic`, or semantic recall across thousands of snippets warrants adding a Based `vector` prop.
