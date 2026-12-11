# ADR-0003: Tauri v2 desktop shell, local warm Based sidecar, and no local auth

- **Status:** Accepted
- **Date:** 2026-12-02
- **Scope:** Runtime & Desktop

## Context

The second brain must feel Superhuman-snappy (`<300ms` response time on every action) and serve three concurrent local consumers: the desktop app, Capture Launcher, and the local MCP server. Cold-starting `based dev` on every invocation is too slow, and building a pure-Rust GPU UI (e.g., GPUI) would require maintaining a custom Based client and a second UI stack separate from HTML-based MCP Apps.

## Decision

- Package the desktop app with **Tauri v2** (Rust shell, menu-bar resident so closing hides the window and global-hotkey wake takes `<30ms`, rendering the minimal React UI).
- Run **one local warm Based sidecar** (pre-built runtime on `localhost:1234`) managed by the desktop app so all three clients share live state with single-digit millisecond latency.
- Keep **no auth wall for local setup** (`authorize` open locally) so the desktop app, Capture Launcher, and local MCP server work with zero login friction.
- Enforce optimistic UI updates (`<16ms`) and in-memory filtering/clustering (`<1ms`) over the live Based subscription cache.

## Consequences

- One shared UI codebase and design system across Tauri, `based dev`, and the MCP Apps UI.
- Requires installing the Rust toolchain (`rustup` / `mise`) for Phase 4 and maintaining a clean sidecar lifecycle (start on launch, reuse if already running, clean shutdown).
- Local-open auth must be tightened before any public or cloud deployment (`based deploy`).

## Revisit when

You deploy the Based backend to Based Cloud for multi-machine or cloud-agent access (which will require enabling real auth and service tokens).
