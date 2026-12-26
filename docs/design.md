# Second Brain — Living Design System

Present-tense visual language, interaction patterns, and speed rules shared by the Tauri v2 desktop app (`apps/web/`) and the embedded MCP App UI (`mcp/ui/`). Updated in place as the UI evolves.

---

## 1. Visual references & aesthetic

- **Things 3 (Cultured Code):** Warm calm surfaces, generous breathing room, hairlines only where content scrolls under a header.
- **Claude & T3 Code:** Soft elevated surfaces, restrained accent color, quiet chrome that recedes behind your words.
- **Capture Launcher (`Theme.swift`):** Opaque panels (no blur), SF Pro system typography, three solid text tiers, and soft pastel label colors.
- **Superhuman:** Keyboard-first flow, zero wasted motion, always `<300ms` response time.
- **Icons:** Minimal `lucide-react` stroke icons (`1.75px` stroke, muted color).

---

## 2. JSON-configurable theme system (`shared/themes.ts`)

All lengths are in `px` (never `em`/`rem`); line-height is unitless. Colors come only through semantic CSS variables (`tokens.css` defaults + client-side `ThemeConfig` JSON overrides persisted in `localStorage`).

- **Three theme families:** `Matcha`, `Washi`, and `Nami`, each with a light and a dark version that share label colors and contrast steps, plus **System** and theme JSON under `Settings → Appearance → Custom` (ADR-0026).

---

## 3. Layout & interaction rules

1. **No sidebar, sticky chrome & section headings:** One single-column canvas. Top search + tabs stick at `top: 0`; every section heading (`This week`, entity names, `Active threads`) sticks right beneath them during scroll; a quiet status + icon footer sticks at `bottom: 0`.
2. **One unified search bar:** Plain typing searches snippet wording and tags live (`Cmd+F` focuses it), merging Based semantic vector matches inline with a subtle `% match` pill. Typing `/tag` inside the search bar opens the tag picker to pin chip filters (`Enter`/`Tab`). No separate Find bar.
3. **Not a task manager — radar dots only on threads:** Active `thread` rows show a quiet warm dot (`●`) on the left; clicking `●` (or pressing `r`) resolves/quiets it (`○`, muted text, no strikethrough).
4. **Views (`1`–`6`, single-row horizontally scrollable on narrow viewports):**
   - `1` **Inbox**: Unassigned captures waiting for labels.
   - `2` **Date** (default landing view): Grouped by **calendar week** (`This week`, `Last week`, `Week of ...`), showing the **past 30 days** initially with a `Load more (+2 months)` button (searching spans all history).
   - `3` **People** / `4` **Projects** / `5` **Topics**: Shows a plain list first, most recently used on top (ADR-0025). A click, `Enter`, or `→` opens a row; `←` or `Esc` goes back (filtered live by name, `Enter` opens the top match; text that matches no name searches snippets instead) with a `Show all snippets` toggle and sticky section headers.
   - `6` **Threads**: `Active threads` first, then `Resolved`.
5. **Keyboard precedence, zero hover jump, & multi-toggle tagging (`l`):**
   - Hovering/focusing a row never mounts extra chips (zero height jump); existing chips stay right-aligned.
   - `j`/`k`/`↑`/`↓` takes precedence over a stationary mouse pointer and scrolls the focused row smoothly into view with sticky-header clearance (`scrollMarginTop`).
   - Pressing `l` opens a mixed-entity checklist popover where typing + `Enter` toggles tags on/off while staying open until `Esc` (`Space` also toggles the highlighted label when the field is empty). `Esc` closes a row popover wherever the focus is. Clicking a label opens the same checklist with that label on top and `Filter by ...` in the footer. The row keeps its place until the list closes (ADR-0023).
6. **Fade content, never the row:** A row that is leaving the view fades its text and chips only, with no side bar. Its popovers stay fully opaque and on top.
7. **Finished threads are dimmed once:** Their text uses the dim color and nothing on top of it. Theme colors are lifted when applied so dim text has at least 4.5:1 contrast with the background, also in custom themes.
8. **Row menus stay in the window:** They open below the row, or above it when there is no room below, and scroll inside when neither side fits.
9. **One highlight per list:** Keyboard and mouse share it, and only a mouse that actually moves takes it over. The kind menu (`t`) takes `↑`/`↓`, `j`/`k`, `Enter`, and `Space` like every other list.
10. **`Cmd+Z` undoes the last change to a snippet** (archive, resolve, kind, labels, wording). The footer confirms it briefly. A new capture stays as a draft until it is saved, and `Esc` closes one layer at a time (ADR-0021).
11. **Dates on People, Projects, and Topics are the date of the last snippet**, never of the last sync or edit.
12. **Honest connection state:** Without a connection to the helper, the footer and empty lists say `Disconnected` and the Sync button is disabled. A spinner only runs while a sync is actually in progress.
13. **Labels are a dot plus text:** The dot carries the type color. The tinted background appears only on hover, and on pinned filters.
14. **Every row has its date:** `Today`, `Yesterday`, and weekdays follow the clock while the app stays open.
15. **Few sizes:** Text is 11, 12, 13, or 14 px. Corners are 6 px (controls), 10 px (panels), 4 px or fully round (small marks). Headings use sentence case (ADR-0022).
16. **Narrow windows:** Below 640 px, labels sit under the text.
17. **New is only the writing:** A field that grows, with kind, labels, and `Capture` on one quiet line. Typing `#` in the text adds a label (ADR-0023).
18. **One command menu:** `Cmd+K` acts on the highlighted snippet, runs general actions, jumps to any view, person, project, or topic, and falls back to searching snippets (ADR-0024).
19. **Settings shows little:** `Labels`, `Appearance`, and `Sync`. Row actions show on the highlighted row only, and rare actions sit under `Advanced` (ADR-0026).
