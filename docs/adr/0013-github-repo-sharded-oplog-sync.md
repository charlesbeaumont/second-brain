# ADR-0013: Private GitHub repo transport with unique device IDs, monthly sharding, and 20s debounced push

- **Status:** Superseded by ADR-0014
- **Date:** 2026-12-06
- **Scope:** Architecture

## Context

Work macOS policy forbids using personal iCloud on work machines, and Google Drive's iOS Files extension does not reliably support third-party background append-writes. Meanwhile, Obsidian's `isomorphic-git` approach on iOS slows down and OOMs when managing a full `.git` store on device. We already have a pure transport-agnostic per-device JSONL op-CRDT (`shared/oplog.ts` + `ios/Sources/OpLog.swift`).

## Decision

Keep the exact per-device op-CRDT from ADR-0012, and switch the transport from iCloud Drive to a **private GitHub repository synced directly via the GitHub Contents REST API** (no `git` binary or `.git` packfiles on iPhone or inside Based):

- **Guaranteed-unique device IDs:** Each Mac persists a unique ID once in `~/Library/Application Support/SecondBrain/sync/device-id` (`mac-<hostname>-<8-char-uuid>`), and each iPhone persists `iphone-<8-char-uuid>`, so multiple MacBooks and iOS devices never collide.
- **Monthly sharding (`events/<deviceId>-YYYY-MM.jsonl`):** Every device appends locally to its current UTC month shard. Past months stay immutable (downloaded once, never re-fetched or re-uploaded) and active shards remain small (`~5–50 KB`, well below GitHub's 1 MB Contents API limit).
- **20-second debounced push (`PUSH_DEBOUNCE_MS = 20_000`):** Writes append immediately (`<1ms`) to the local cache (`~/Library/Application Support/SecondBrain/sync/events/` on Mac; `Documents/sync/events/` on iPhone) and batch into one GitHub commit after 20 seconds of quiet (plus immediate flush on manual Sync Now or iOS backgrounding).
- **Focus-triggered sync & Git blob SHA diffing:** No idle polling timers — both Mac and iPhone sync when gaining focus/opening the app (and on manual Sync tap), plus 20s debounced push on desktop edits and immediate push on iOS capture/edit/delete. Listing `events/` uses `If-None-Match` (`304 Not Modified` costs 0 bytes and 0 GitHub rate-limit quota) and compares local Git blob SHA-1 (`sha1("blob " + len + "\0" + bytes)`) against remote SHAs so unchanged shards are never transferred.
- **Scoped OAuth (GitHub App Device Flow):** Used a dedicated private GitHub App installed strictly on the user's private data repository (`Contents: Read and write` only) with zero client secret and zero backend proxy. Both Mac (saved `0600` in `~/Library/Application Support/SecondBrain/sync/github-auth.json`) and iPhone (encrypted in **iOS Keychain**, `kSecAttrAccessibleAfterFirstUnlock`) authenticated via 1-click Device Flow and refreshed tokens automatically (with `.env` PAT fallback).

## Consequences

- Fully work-policy compliant (zero iCloud usage on work Macs) with zero self-hosted servers to maintain.
- Supports unlimited MacBooks + iPhones with zero merge conflicts and infinite Git commit history as disaster-recovery backup (`make rebuild-from-sync`).
- Embeddings remain strictly local on Mac; only compact verbatim op-logs are synced.

## Revisit when

GitHub API limits or repo size approach 500 MB (estimated >1M snippets) or Charles prefers self-hosting a dedicated sync endpoint.
