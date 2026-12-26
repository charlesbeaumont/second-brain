# ADR-0026: Three Japanese theme families and calmer Settings

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** UI & UX

## Context

Fifteen themes from different sources did not look related. Settings showed every action on every row, and sync keys next to daily controls. Amends ADR-0008.

## Decision

- Three families, each with a light and a dark version: `Matcha`, `Washi`, `Nami`. They share label colors and contrast steps; only the tint differs.
- Older theme names resolve to the closest new one, so saved and synced preferences keep working. `Matcha` is the default.
- Appearance is a family plus `System`, `Light`, or `Dark`. Theme JSON stays under `Custom`; an edited preset is saved as `Custom`.
- Settings has three tabs: `Labels`, `Appearance`, `Sync`. Row actions show on the highlighted row only. Repair, disconnect, and key removal sit under `Advanced`.
- `←`/`→` switch tabs, `↑`/`↓` move through labels or themes, `Enter` edits a label, `Esc` closes.

## Consequences

- Clicking a label in Settings edits it and no longer filters the list.
- The iPhone app and the MCP widget keep their old colors until updated. An iPhone without the new names ignores them when they sync.

## Revisit when

- A fourth family is wanted, or the iPhone app gets the new themes.
