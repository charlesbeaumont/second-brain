# ADR-0016: Stay-in-Place Transition State, Open-Only Threads, and `#` Tag Search

- **Status:** Accepted
- **Date:** 2026-04-19
- **Deciders:** Charles Beaumont

## Context

Three friction points surfaced during daily triage in Second Brain:

1. **Disappearing items mid-triage:** In `Inbox`, assigning the first label caused the snippet to vanish immediately before a second label (e.g. a person _and_ a project) could be attached. Similarly, in `Threads`, resolving a thread moved it out of sight or buried active items above a long list of historical resolved threads.
2. **Resolved-thread clutter:** `Threads` is a radar for currently open loops (`ADR-0007`). Rendering every historical resolved thread underneath active threads diluted that radar while resolved threads already remain searchable in `Date` and entity views.
3. **Search shortcut friction:** Pressing `/` inserted a literal `/` to open tag autocomplete, which broke the universal keyboard expectation that `/` simply focuses search.

## Decision

1. **Stay-in-Place Transition State:** When a user action causes an item to no longer satisfy the current view's filter (tagging an item in `Inbox`, or resolving/reclassifying a thread in `Threads`), the item remains in its current list position for the remainder of that view visit. It renders in a calm, subdued "leaving" state (text and chips at `opacity: 0.56`, no left rule, zero horizontal shift; a resolved thread's text is dimmed by color only; amended 2026-12-26) so the user can continue tagging or undo in place. Leaving the view clears the retained set and reflects the updated filter.
2. **Open-Only `Threads` View:** The `Threads` tab filters to open radar threads only (plus any threads resolved during the current visit via the stay-in-place rule). Historical resolved threads remain accessible in `Date`, `People`, `Projects`, `Topics`, and Search.
3. **`/` Focuses Search; `#` Pins Tag Filters:** Pressing `/` focuses the Search input without inserting a character. Typing `#` inside Search (or pressing `#` outside an input) opens tag-chip filter autocomplete (`#Atlas` → pinned chip). Plain search continues to match both snippet text and tagged entity names.

## Consequences

- Multi-tagging items in `Inbox` and reviewing open threads in `Threads` happen without layout jumps or accidental loss of focus.
- `Threads` stays a calm, focused list of active radar items.
- The stay-in-place rule is a pure client-side view-session state (`retainedIds`) — no schema or op-log changes are needed, and iOS parity follows the exact same rule in Batch 7.

## Revisit when

- Users ask for an explicit "Recently resolved" drawer inside `Threads` rather than searching in `Date` or entity views.
- Additional smart views introduce filter rules that also benefit from stay-in-place transition states.
