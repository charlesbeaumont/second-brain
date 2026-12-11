# ADR-0009: Unified search bar, weekly Date window, entity picker, and sticky footer icons

- **Status:** Accepted
- **Date:** 2026-12-03
- **Scope:** UI & UX

## Context

Live usage with 545 real Bear notes surfaced friction in the initial UI: two separate search/find bars added clutter, showing all 545 notes at once in `Date` overwhelmed the default view, scrolling long lists lost track of the active section heading, and switching to `People` / `Projects` / `Topics` dumped every snippet instead of letting you quickly pick one entity. Meanwhile, footer shortcuts pushed below the fold and `Manage` crowded the search bar.

## Decision

Supersede ADR-0004 with a cleaner single-canvas interaction model:

- **One unified search bar:** No separate Find bar and no leading `/` glyph. Typing searches snippet wording and tags live; typing `/tag` inside the bar opens the chip picker to pin one or more tag tokens.
- **Weekly `Date` view with progressive loading:** Group by calendar week (`This week`, `Last week`, `Week of ...`) and show the past 7 days by default, with a `Load more` button that expands one earlier week per click (searching always spans all history).
- **Sticky chrome & section headings:** Top search/tabs header and every section heading (`This week`, entity headers, `Active threads`) stick cleanly during scroll.
- **Entity picker on `2 People`, `3 Projects`, `4 Topics`:** Switching to an entity tab shows a compact scannable grid of all entities (filtered live by search, `Enter` drills into the top match) with an optional `Show all snippets` toggle.
- **Popovers & sticky bottom footer:** `+ New` (`c`) opens `CapturePopover`; shortcuts move into `ShortcutsPopover` (`?`); a sticky bottom footer holds quiet status on the left and two minimal `lucide-react` icon buttons (`Settings` gear for Manage `m`, `CircleHelp` for Shortcuts `?`) on the right.

## Consequences

- Default view stays calm (past 7 days) even with hundreds or thousands of historical captures.
- One search bar eliminates mode confusion and prepares a single hook point for hybrid Based vector search.
- Adds one lightweight icon dependency (`lucide-react`, tree-shaken).

## Revisit when

Vector embeddings are wired into search and warrant showing semantic match indicators alongside keyword matches.
