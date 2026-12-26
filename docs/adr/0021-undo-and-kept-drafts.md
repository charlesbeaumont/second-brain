# ADR-0021: Undo the last snippet change and keep capture drafts

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** UI & UX

## Context

One key press archives or resolves a snippet, and nothing took it back. Pressing `Esc` in the New window threw away the text. Both broke "never lose a capture".

## Decision

- `Cmd+Z` undoes the last archive, resolve, kind, label, or wording change made in this window, up to 50 steps. Each undo is a normal `update-snippet` call with the opposite change, so it syncs like any edit.
- The footer confirms a change for six seconds with a clickable `⌘Z undo`.
- Undo never overwrites wording that changed elsewhere in the meantime.
- A permanent delete cannot be undone and clears the undo history, so `Cmd+Z` never reverts an older change by surprise.
- The New window saves its text, kind, and labels in `localStorage` until the capture is saved. If the server refuses the capture, the text goes back to the draft.
- `Esc` closes one layer at a time: the label list first, then the window.

## Consequences

- Slips cost one key press.
- Undo history lives in memory and is gone after a restart. There is no redo.
- Undoing a label created on the spot removes it from the snippet but leaves the empty label in Taxonomy.

## Revisit when

- Redo, or undo across restarts or devices, turns out to be missed.
