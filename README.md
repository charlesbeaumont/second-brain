# Second Brain

A fast, keyboard-first personal second brain built on [`@based/sdk`](https://based.io) — with a native macOS desktop app (Tauri v2), a native SwiftUI iPhone app, local hybrid semantic search, MCP Apps integration for Claude Desktop, and delta sync over Cloudflare D1.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/screenshot-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="./docs/assets/screenshot-light.png">
  <img alt="Second Brain" src="./docs/assets/screenshot-light.png">
</picture>

## Highlights

- **Local-first & instant (`< 5 ms`):** Backed by an embedded Based graph DB on Mac (`~/Library/Application Support/SecondBrain/db`), keeping queries, search, and inline edits instantaneous and 100% offline-capable.
- **Verbatim capture, 3-entity taxonomy:** Flat stream of unbounded snippets tagged across `People`, `Projects`, and `Topics`, plus quiet radar dots (`●` open / `○` resolved) on `thread` items and a Things-style **Logbook** archive.
- **Hybrid lexical + vector search:** Instant keyword & `/tag` filtering combined with bilingual semantic recall via Based `vector` + OpenRouter embeddings (vectors stay local on Mac).
- **Zero-server-ops multi-device sync:** Compact v2 op-CRDT synced across Mac & iOS via a tiny personal Cloudflare Worker + D1 SQLite (`sync-worker/`, `$0/mo` free tier, delta sync on focus + manual `↻`).
- **Native macOS & iOS apps:** Self-contained `/Applications/Second Brain.app` (Tauri v2, `<30 ms` menu-bar wake, JSON themes) and zero-dependency Swift 6 / SwiftUI iOS app (`ios/`).
- **MCP Server + Inline MCP Apps UI:** Local stdio/HTTP MCP server (`mcp/`) exposing 7 tools and an interactive inline card (`ui://second-brain/app.html`) for Claude Desktop.

## Keyboard Shortcuts (Desktop)

| Key                | Action                                                                              |
| ------------------ | ----------------------------------------------------------------------------------- |
| `1` – `7`          | Switch view (`Inbox`, `Date`, `People`, `Projects`, `Topics`, `Threads`, `Logbook`) |
| Type / `⌘F` / `⌘K` | Search wording & semantic recall; type `/tag` to pin a filter chip                  |
| `c`                | New capture popover                                                                 |
| `↑ ↓ ← →` / `j k`  | Navigate snippets or entity grid (`Enter` to open)                                  |
| Click text         | Instant inline edit (`Enter` or blur saves, `Esc` cancels)                          |
| `l`                | Assign / toggle labels on selected snippet                                          |
| `t`                | Change kind (`thought`, `decision`, `thread`), archive, or delete                   |
| `r`                | Resolve or reopen selected thread                                                   |
| `a`                | Archive to Logbook (or restore from Logbook)                                        |
| `⌘⌫`               | Archive snippet (delete permanently in Logbook; works while editing)                |
| `m`                | Settings, Taxonomy & Appearance                                                     |
| `?`                | Shortcuts reference                                                                 |

## Development

Toolchain (`node 24.11.1`, `pnpm 11`, `rust`) is pinned in `mise.toml`:

```sh
mise exec -- pnpm dev        # Local Based server on http://127.0.0.1:1234
mise exec -- pnpm check      # Strict TypeScript check (tsgo --noEmit)
mise exec -- pnpm test       # Full Based backend + browser e2e test suite
mise exec -- pnpm adr:check  # Validate architecture decision records
```

### Build & Install

```sh
make install                 # Build & install /Applications/Second Brain.app + LaunchAgent + MCP
make ios-open                # Generate & open ios/SecondBrain.xcodeproj in Xcode
```

## Architecture & Docs

- [`docs/context.md`](./docs/context.md) — product principles & project status
- [`docs/architecture.md`](./docs/architecture.md) — system components & data flow
- [`docs/design.md`](./docs/design.md) — visual tokens, interactions & copy rules
- [`docs/adr/README.md`](./docs/adr/README.md) — Architecture Decision Records (`ADR-0001`–`ADR-0015`)
