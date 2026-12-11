# ADR-0006: Capture Launcher local HTTP integration contract

- **Status:** Accepted
- **Date:** 2026-12-02
- **Scope:** Integration

## Context

`charlesbeaumont/capture-launcher` is Charles's primary fast-capture habit (`<1ms` keystroke path, in-memory `DestinationStore` + `DestinationRanker`, optimistic writes, `requestID: UUID` idempotency, never-lose fallback). It already abstracts targets behind a `DestinationProvider` protocol (`listDestinations()` and `file(text:datetime:to:requestID:)`), alongside `FifteenFiveProvider`.

## Decision

Expose two lightweight local HTTP endpoints directly from Based functions:

- `GET /destinations` — returns all active `person`, `team`, `project`, and `topic` entities (id, slug, name, kind, updatedAt) for Capture Launcher's in-memory cache.
- `POST /capture-snippet` — accepts verbatim `body`, optional `kind` (`thought` | `decision` | `thread`), optional `checkBy`, multi-label entity references (or none for Inbox), optional `capturedAt`, and optional `requestId` (stored as an `alias` on `snippet` for idempotent retries).

In Capture Launcher (Phase 5), add a `BasedProvider` implementing `DestinationProvider` (with multi-pick support) and retire `BearProvider`, while keeping Capture Launcher's local spool-on-error fallback and `FifteenFiveProvider` intact.

## Consequences

- Zero extra daemon or proxy layer — Based serves HTTP on the same warm sidecar (`localhost:1234`).
- Retried or spooled captures with the same `requestId` never create duplicates.
- Capture Launcher keeps its zero-I/O keystroke path and never-lose guarantee even if the sidecar is momentarily restarting.

## Revisit when

Capture Launcher needs to push directly to a remote Based Cloud env (requiring an auth header on the two endpoints).
