# ADR-0008: Manage popover and JSON-configurable soft themes

- **Status:** Accepted
- **Date:** 2026-12-02
- **Scope:** UI & UX

## Context

Managing entities (adding, renaming, archiving, deleting people, projects, and topics), reviewing threads/inbox, and customizing visual appearance should never introduce a permanent sidebar or multi-page admin chrome into the minimal single-canvas list.

## Decision

- Provide one lightweight **Manage popover** (`m` shortcut or `Manage` button) with tabs for `People`, `Projects`, `Topics`, `Threads`, `Inbox`, and `Theme`.
- Define themes as a flat, human-editable **JSON object** (`ThemeConfig`: `bg`, `surface`, `surfaceHover`, `surfaceActive`, `border`, `borderStrong`, `fg`, `fgSecondary`, `fgDim`, `accent`, and base `chips` hues from which pastel backgrounds and foregrounds derive automatically).
- Ship curated soft presets (`Ember Dark`, `Ember Light`, `Catppuccin Latte`, `Catppuccin Mocha`, `Things Paper`, `Claude Warm`, `Rosé Pine Dawn`, `Rosé Pine Moon`, `Nord Soft`), support a Follow-System light/dark pair, and allow live JSON editing/pasting stored client-side in `localStorage` (respecting Based's rule that themes never resolve server-side).

## Consequences

- Keeps the main screen whisper-quiet with zero navigation chrome while giving full CRUD over entities and instant `0ms` theme customization.
- Same `ThemeConfig` JSON format can style both the Tauri v2 desktop app and the embedded MCP App UI.

## Revisit when

Theme preferences need to sync across multiple machines via Based rather than staying local in `localStorage`.
