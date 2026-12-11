# ADR-0004: Minimal clustered list UI, 1–7 shortcuts, separate Find, and clickable chips

- **Status:** Superseded by ADR-0009
- **Date:** 2026-12-02
- **Scope:** UI & UX

## Context

Heavy multi-pane PKM UIs add chrome and friction that kill daily use. Charles wants a clean, soft, calm aesthetic (Things 3 + Claude + T3 Code + Capture Launcher's `Theme.swift` opaque neutrals and pastel TheyDo chips) paired with Superhuman speed for filtering, clustering, and reorganizing thoughts.

## Decision

- **Single-canvas clustered list** with no sidebar: thought text on the left, checkboxes only on open threads, and soft pastel entity/kind chips **right-aligned**.
- **Default clustering by Date** (`TODAY`, `YESTERDAY`, `EARLIER THIS WEEK`, …), with number shortcuts **`1`–`7`** switching clusters instantly (`1` Date, `2` People, `3` Teams, `4` Projects, `5` Topics, `6` Threads, `7` Inbox). Inside entity clusters, open threads sort to the top and the redundant cluster chip hides on the right.
- **Separate Cluster Filter vs. Text Find:** Typing anywhere (or `/`) focuses the top cluster/tag filter (`<1ms` in memory); **`Cmd+F`** opens a separate compact Find bar to search words inside snippet bodies.
- **Click-to-reorganize chips:** Clicking any right-aligned chip opens a small inline type-ahead popover right under that chip to **Move** (replace clicked chip with another entity), **+ Add**, **Remove**, or **Filter >** (`Option+Click` filters directly). Pressing `l` opens the same flow from the keyboard; `t` changes kind/due date; `x` closes/reopens a thread; `c` opens inline capture.

## Consequences

- Every common action (cluster switch, filter, move project, close thread) takes 1–2 keystrokes or a single click with zero modals or navigation chrome.
- Keeps the MCP Apps UI nearly identical to the desktop UI.

## Revisit when

Cluster lists grow large enough that quick jump / collapsed cluster headings are needed, or drag-and-drop between cluster headings becomes a primary workflow.
