# ADR-0020: Serve only this Mac, connect by page host, and back up the log daily

- **Status:** Accepted
- **Date:** 2026-12-25
- **Scope:** Runtime & Desktop

## Context

`based dev` listens on every network interface, so any device on the same Wi-Fi could read the captures. It also writes this Mac's network address at boot into the web bundle. When that address changed, the app waited forever on the old one. Backups were only made when installing a new version.

## Decision

- `authorize` refuses every caller whose IP is not loopback or one of this Mac's own addresses, before any other check.
- The web client connects to the host that served the page and ignores the address in the bundle.
- `backup-job` copies `sync/events` to `backups/daily-YYYY-MM-DD` once per day and keeps 14. It copies the log rather than the database, because the log is append-only and the database can be rebuilt from it.
- The desktop shell keeps trying to start the helper until the app page answers.

## Consequences

- Network changes and sleep no longer strand the app.
- Opening the app from another device on the network no longer works. Phones sync through the Worker.
- Daily backups live on the same disk, so they do not cover disk loss. The cloud log does.

## Revisit when

- The SDK can bind to loopback only, or the helper must serve another device.
