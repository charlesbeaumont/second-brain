# ADR-0005: Local MCP server with MCP Apps UI and human-curated boundaries

- **Status:** Superseded by ADR-0016
- **Date:** 2026-12-02
- **Scope:** MCP & Agents

## Context

Based's built-in `based:mcp` endpoint is read-only (raw DB AST queries and logs) and does not serve interactive MCP Apps UI resources. Meanwhile, lessons from personal AI vaults show that letting agents silently summarize or edit notes causes authorship loss and drift; Charles must remain the curator.

## Decision

Build a dedicated local MCP server in `mcp/` using `@modelcontextprotocol/server` v2, `@modelcontextprotocol/node`, and `@modelcontextprotocol/ext-apps` v2 (supporting both **stdio** and **Streamable HTTP**) connected to the warm local Based sidecar via the generated `@based` client.

- Expose **7 intent-level tools** with explicit MCP tool annotations (`readOnlyHint`, `destructiveHint`):
  - Read-only (proactive context): `get_context`, `search_brain` (hybrid keyword + Based vector search), `list_entities`.
  - Explicit writes (single or bulk): `capture_snippets`, `upsert_entities`, `update_snippet`, `delete_snippet`.
- Serve a single self-contained **inline MCP Apps UI** resource (`ui://second-brain/app.html`, `mimeType: 'text/html;profile=mcp-app'`), bundled with `esbuild`, rendering the minimal list + interactive radar dots, clickable entity chips, inline tag toggle, quick capture, `Sync context` (`updateModelContext`), optional fullscreen toggle, and a collapsed **MCP Apps** protocol event log.
- Enforce curation boundaries in server instructions and tool descriptions: **proactive read-only context pulls, explicit-request-only writes, verbatim Dutch/English text, and no background writes**.

## Consequences

- Agents get high-signal domain context and render a live interactive UI inside MCP Apps–capable hosts while falling back cleanly to structured text/JSON in other hosts.
- All business logic stays in Based functions, so writes from the MCP server or MCP App UI appear live in the desktop app.

## Revisit when

You need remote MCP access for mobile or web-only chat clients without a local machine running.
