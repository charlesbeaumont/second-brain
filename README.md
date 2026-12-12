<div align="center">
  <img src="./resources/AppIcon-1024.png" alt="Second Brain" width="120" height="120" />
  <h1>Second Brain</h1>
  <p>
    A fast, keyboard-first personal second brain on <strong>@based/sdk</strong>.<br />
    Native macOS &amp; iOS apps, local semantic search, MCP Apps UI, and Cloudflare D1 sync.
  </p>
  <p>
    <a href="https://github.com/charlesbeaumont/second-brain/releases">
      <img src="https://img.shields.io/github/v/release/charlesbeaumont/second-brain?display_name=tag&style=flat-square&color=0F2540" alt="Latest Release" />
    </a>
    <img src="https://img.shields.io/badge/macOS-Apple%20Silicon-0F2540?style=flat-square" alt="macOS" />
    <img src="https://img.shields.io/badge/iOS-SwiftUI-0F2540?style=flat-square" alt="iOS" />
    <img src="https://img.shields.io/badge/Sync-Cloudflare%20D1-0F2540?style=flat-square" alt="Cloudflare D1" />
  </p>
</div>

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/screenshot-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="./docs/assets/screenshot-light.png">
  <img alt="Second Brain" src="./docs/assets/screenshot-light.png">
</picture>

## Highlights

- **Local-first & instant (`< 5 ms`):** Backed by an embedded Based graph DB on Mac (`~/Library/Application Support/SecondBrain/db`), keeping queries, search, and inline edits instantaneous and offline-capable.
- **Verbatim capture & 3-entity taxonomy:** Flat stream of unbounded snippets tagged across `People`, `Projects`, and `Topics`, with quiet radar dots (`●` open / `○` resolved) on `thread` items and a Things-style **Logbook** archive.
- **Hybrid lexical + vector search:** Instant keyword & `/tag` filtering combined with bilingual semantic recall via Based `vector` + OpenRouter embeddings (vectors stay local on Mac).
- **15 built-in themes + JSON editor:** Includes Japanese-inspired palettes (`Washi Bengara`, `Kyoto Matcha`, `Kanagawa Wave`, `Kanagawa Lotus`) alongside `Ember`, `Linear Dark`, `Tokyo Night`, `Catppuccin`, `Rosé Pine`, `Things Paper`, and `Claude Warm`.
- **Delta sync over Cloudflare D1:** Compact v2 op-CRDT synced across Mac & iOS via a personal Cloudflare Worker + D1 SQLite (`cloud/sync-worker/`, `$0/mo` free tier).
- **Native macOS & iOS apps:** Self-contained `/Applications/Second Brain.app` (Tauri v2, `<30 ms` menu-bar wake, Twin Mind woodblock icon) and zero-dependency Swift 6 / SwiftUI iPhone app (`clients/ios/`) with Share Sheet extension, Quick Action, App Intent, Things-style swipe-to-select bulk bar, and custom sticky teardrop pull-to-refresh.
- **MCP Server + Inline MCP Apps UI:** Local stdio/HTTP MCP server (`clients/mcp/`) exposing 7 tools and an interactive inline card (`ui://second-brain/app.html`) for Claude Desktop.

## Project Layout

```text
packages/core/          Pure TypeScript domain (entities, clustering, themes, markdown, op-CRDT)
functions/              Based server functions (queries, mutations, embeddings, Cloudflare sync)
apps/web/               Based SSR + React 19 UI
clients/
  desktop/              Tauri v2 macOS shell & menu-bar tray
  ios/                  Native SwiftUI iPhone app + Share Sheet extension
  mcp/                  Local MCP server + inline MCP Apps UI
cloud/sync-worker/      Personal Cloudflare Worker + D1 monotonic op-log relay
test/                   Based backend, op-log, and browser e2e suites
```

## Install

### Download prebuilt macOS app (Apple Silicon)

1. Download **`Second-Brain-*-macos-arm64.dmg`** from [GitHub Releases](https://github.com/charlesbeaumont/second-brain/releases).
2. Drag **`Second Brain.app`** into **`Applications`**.
3. _(First launch — unsigned OSS build)_ Clear macOS quarantine once, then open:
   ```sh
   xattr -cr "/Applications/Second Brain.app"
   ```

### Build & install from source

Toolchain (`node 24.11.1`, `pnpm 11`, `rust`) is pinned in `mise.toml`:

```sh
mise exec -- pnpm install
make install                 # Build & install /Applications/Second Brain.app + helper + MCP
make release                 # Package dist/Second-Brain-*-macos-arm64.dmg + .zip
make ios-open                # Generate & open clients/ios/SecondBrain.xcodeproj in Xcode
```

## Keyboard Shortcuts (Desktop)

| Key               | Action                                                                              |
| ----------------- | ----------------------------------------------------------------------------------- |
| `1` – `7`         | Switch view (`Inbox`, `Date`, `People`, `Projects`, `Topics`, `Threads`, `Logbook`) |
| `⌘F` / `⌘K`       | Search wording & semantic recall; type `/tag` to filter by tag                      |
| `c`               | New capture                                                                         |
| `↑ ↓ ← →` / `j k` | Navigate rows or entity grid (`Enter` to open)                                      |
| Click text        | Inline edit (`Enter` or blur saves, `Esc` cancels)                                  |
| `l`               | Edit labels                                                                         |
| `t`               | Change kind                                                                         |
| `r`               | Resolve or reopen thread                                                            |
| `a`               | Archive or restore                                                                  |
| `⌘⌫`              | Archive (permanently delete inside Logbook; works while editing)                    |
| `m`               | Settings, Taxonomy & Appearance                                                     |
| `?`               | Shortcuts                                                                           |

## Development

```sh
mise exec -- pnpm dev        # Local Based server on http://127.0.0.1:1234
mise exec -- pnpm check      # Strict TypeScript check (tsgo --noEmit)
mise exec -- pnpm test       # Full Based backend + browser e2e suite
mise exec -- pnpm adr:check  # Validate architecture decision records
```

## Docs

- [`docs/context.md`](./docs/context.md) — principles & status
- [`docs/architecture.md`](./docs/architecture.md) — system components & data flow
- [`docs/design.md`](./docs/design.md) — tokens, interactions & copy rules
- [`docs/adr/README.md`](./docs/adr/README.md) — Architecture Decision Records (`ADR-0001`–`ADR-0015`)
