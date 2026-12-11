# ADR-0001: Use Based as the single source of truth

- **Status:** Accepted
- **Date:** 2026-12-02
- **Scope:** Architecture

## Context

Earlier iterations of the second brain lived in Bear (single-note homes caused the multi-label problem, and `bearcli` contracts drifted) and considered plain Markdown + Lettera (which lacked tags, property filters, stable IDs, and concurrent multi-actor writes). Maintaining two live stores creates drift and structure upkeep — the exact failure mode behind four prior restructures.

## Decision

Use **Based** (`@based/sdk`) as the single source of truth for all snippets, open threads, and entities (`person`, `team`, `project`, `topic`). Retire Bear for this workflow, do not attempt two-way Markdown/Lettera syncing, and keep LLM Wiki experiments separate from this repository.

## Consequences

- Multi-label graph queries, stable node IDs, atomic concurrent writes, live subscriptions, and HTTP endpoints work natively without custom parsers or `merge=union` hacks.
- Plain-text editing in Lettera and automatic per-line Git diffs are traded away; if archival portability is needed later, add a one-way export snapshot (`export:md` / Based backup) rather than two-way sync.

## Revisit when

You need offline multi-device editing without running a local or cloud Based instance, or you decide to merge long-form prose authoring into the same tool.
