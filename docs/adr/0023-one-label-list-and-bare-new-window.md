# ADR-0023: One label list, and a New window that is only the writing

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** UI & UX

## Context

`l` opened a checklist, while clicking a label opened a different menu with `Move to` and `+ Add` on every row. The New window carried a title, close button, resize handle, and filled buttons around one text field.

## Decision

- Clicking a label opens the same checklist as `l`, with that label on top. Unticking removes it and ticking adds one, so moving a label is untick plus tick. `Filter by ...` sits in the footer when a label was clicked.
- While the list is open, the row keeps the place its old labels gave it. It moves or leaves the view when the list closes.
- The New window is a text field that grows, with kind, labels, and `Capture` on one quiet line below.
- Typing `#` in the text offers labels. Picking one removes only the `#` word from the text. `#` followed by a digit stays text.
- `Enter` and `Cmd+Enter` save, `Shift+Enter` starts a new line.

## Consequences

- One tool to learn for labels.
- Moving a label takes two steps, and two `Cmd+Z` to undo. `update-snippet` keeps `move` for agents.
- A `#word` typed on purpose needs `Esc` before `Enter` when it matches a label.

## Revisit when

- Moving labels one by one turns out to be slow in practice.
