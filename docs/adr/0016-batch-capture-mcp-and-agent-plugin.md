# ADR-0016: Batch capture over MCP and a shareable Second Brain plugin

- **Status:** Accepted
- **Date:** 2026-12-13
- **Scope:** MCP & Agents

## Context

ADR-0005 shipped the local MCP server, but bulk capture called `capture-snippet` once per item, with one embedding request each, and silently created any person, project, or topic it did not recognise. Dictated names made that a source of duplicates. The `charles-second-brain` plugin still targeted Bear, and lived outside this repo.

## Decision

Supersede ADR-0005. Keep its MCP Apps widget, curation rules, and stdio plus Streamable HTTP transports, and change the tools:

- **Batch write:** `capture_snippets` makes one `capture-snippets` Based function call: entity lookup once, one drain, one op-log append, embeddings in batches of 100.
- **Retry-safe:** every MCP capture carries a `requestId`; the default is a hash of body and `capturedAt` (or today's date).
- **No silent entities:** unknown names return as `unresolved` with the closest matches; the snippet stays in the Inbox and the widget opens its assign picker. `createMissing: true` creates them, only on explicit request. `capture-snippet` keeps creating entities for Capture Launcher and the apps.
- **Eight tools:** add `update_snippets` (bulk labels, kind, thread status, archive). `search_brain` gains `since` and `includeArchived`. Read tools and writes take `format: 'text'` for hosts without widgets.
- **Plugin in `plugin/`, named `second-brain`:** only skills that work on the Second Brain itself, `capture` and `cleanup-brain`, plus an `.mcp.json` that starts the installed app's MCP server. `pnpm plugin:build`, `plugin:dev`, and `plugin:install` build it.
- **Shareable:** the plugin, MCP instructions, and tool descriptions name no person and assume no language or task manager, because the app will be shared with other people for their own use. Charles's personal skills (daily reflection in Bear, Things, Slack, Notion, hiring) live in the separate `charles-skills` repo and plugin, so daily reflection never reaches semantic search.

## Consequences

- One bulk capture costs one Based call and one embedding request per 100 items.
- Agents can no longer create people or projects by mistake; Charles answers one question instead.
- The plugin version must be uploaded on claude.ai by hand to reach Claude Desktop.

## Revisit when

Claude Desktop or Cowork can install a plugin from a local folder without an upload, or a capture source needs entity creation without a prompt.
