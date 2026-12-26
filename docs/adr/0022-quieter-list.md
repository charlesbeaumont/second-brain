# ADR-0022: Quieter list with dot labels and each day shown once

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** UI & UX

## Context

Filled label chips, a date on every row, hairlines under every heading, and shortcut numbers in the tabs competed with the snippet text. The UI had grown to six text sizes and nine corner radii.

## Decision

- A label is a small dot in its type color plus grey text. It brightens on the highlighted row and gets its tinted background only on hover. Pinned filters keep their filled chip.
- The day is shown on the first row of each day within a group, and always on the highlighted row: `Today`, `Yesterday`, a weekday within the past week, then a date.
- Tabs and `New` show no shortcut keys. They are in the tooltip and in Shortcuts (`?`).
- The list has no hairlines at rest. One appears under the sticky header after scrolling. The search field has a background only on hover and focus.
- Headings use sentence case. Text is 11, 12, 13, or 14 px. Corners are 6 px for controls, 10 px for panels, and 4 px or fully round for small marks.
- Below 640 px, labels move under the text.

## Consequences

- Snippet text is the most prominent thing on screen.
- Shortcuts are less discoverable, and Date groups no longer show a count.
- Relative days depend on the clock, so the list refreshes them every minute and on window focus.

## Revisit when

- Labels become hard to tell apart, or the shortcut numbers are missed.
