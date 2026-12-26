# ADR-0024: Command menu on Cmd+K

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** UI & UX

## Context

Actions were spread over single keys, row menus, footer icons, and Settings. `Cmd+K` and `Cmd+F` both focused the search bar.

## Decision

- `Cmd+K` opens and closes one command menu. `Cmd+F` and `/` still focus search.
- The highlighted snippet's actions come first, under its first line. General actions and the seven views follow, each with its single key.
- Typing also finds people, projects, topics, and themes. Archived ones stay out.
- The last result always searches snippets for the typed text.
- `↑`/`↓` move, `Enter` or a click runs, `Esc` closes.
- It stays closed while Settings or New is open.

## Consequences

- One place to find every common action, and a way to learn the single keys.
- `Cmd+K` no longer focuses search.
- Opening a view or label from the menu clears the current search and filters.

## Revisit when

- The list grows long enough to need recent or suggested commands.
