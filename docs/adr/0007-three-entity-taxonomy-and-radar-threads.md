# ADR-0007: Simplify to three entity types and non-task radar threads

- **Status:** Accepted
- **Date:** 2026-12-02
- **Scope:** Data Model

## Context

Auditing all 234 live notes in Bear showed zero team notes (`#team`: 0), while real captures clustered cleanly around people (`#person`: 11), work and personal initiatives (`#project`: 27 + `#personal`: 10), and running lists/agendas (`#list`: 9 + `#agenda`: 6). In addition, checkboxes and due dates made open threads feel like a task manager, conflicting with Things (where all personal actions and deadlines live).

## Decision

Supersede ADR-0002 with a simpler, non-task-manager model:

- **Three entity types:** `person`, `project` (with `scope: 'work' | 'personal'` and `status: 'active' | 'paused' | 'done'`), and `topic` (covering cross-cutting areas, lists, and recurring agendas/forums). Drop `team`.
- **Unbounded verbatim snippets:** `snippet.body` stays unbounded, verbatim Dutch or English, with `requestId` idempotency and derived `unassigned` Inbox membership.
- **Radar threads, not checkboxes:** Drop checkboxes and `checkBy` due dates. Every snippet is stateless by default (`thought` or `decision`); flagging a snippet as a `thread` shows a quiet radar dot (`●`) indicating it is active on your radar (`status: 'open' | 'resolved'`, `resolvedAt`). Clicking the dot quiets/resolves it (`○`) without task-manager guilt.
- **Cluster shortcuts (`1`–`6`):** `1` Date, `2` People, `3` Projects, `4` Topics, `5` Threads, `6` Inbox.

## Consequences

- Zero ambiguity between "team", "forum", and "topic" when capturing or filtering.
- Clean separation from Things: no checkboxes, no overdue red badges, no deadline duplication.
- Requires updating existing functions, tests, and UI from 4 entity types to 3.

## Revisit when

A dedicated fourth entity dimension (distinct from people, projects, and topics) repeatedly causes friction in daily clustering.
