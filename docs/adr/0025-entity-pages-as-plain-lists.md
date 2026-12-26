# ADR-0025: People, Projects, and Topics are plain lists

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** UI & UX

## Context

The three pages were a grid of bordered cards while every other view is a plain list. It was not obvious how to open a project. Amends the entity picker in ADR-0009.

## Decision

- One row per person, project, or topic: name, open threads, snippet count, and the date of the last snippet. Most recently used first.
- Work, Personal, and Archived stay separate sections. While filtering, active matches are one list in rank order.
- A click, `Enter`, or `→` opens a row. `←` or `Esc` goes back, and `←` returns to the same row.
- `Cmd+Z` with nothing to undo shows no message, and `Cmd+K` lists Undo only when there is something to undo.

## Consequences

- One look and one way of moving through every list.
- Fewer entries fit on screen than in the grid; typing filters them.

## Revisit when

- Finding an entry by scrolling becomes slow with many more projects.
