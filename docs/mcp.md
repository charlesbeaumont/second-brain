# Second Brain MCP Server (with Inline MCP Apps UI)

Local MCP server backed by the warm local Based sidecar (`ws://127.0.0.1:1234`), implementing the **MCP Apps** specification (`@modelcontextprotocol/ext-apps` v2, `ui://second-brain/app.html`, `mimeType: text/html;profile=mcp-app`).

---

## Build & test

```sh
mise exec -- pnpm mcp:build   # builds mcp/dist/app.html + mcp/dist/server.mjs
mise exec -- pnpm mcp:test    # end-to-end stdio test against localhost:1234
mise exec -- pnpm mcp:http    # optional Streamable HTTP on http://127.0.0.1:3333/mcp
```

Make sure the background helper is running (`make helper-status`).

---

## Connect through the plugin (recommended)

The `second-brain` plugin in [`plugin/`](../plugin) starts this server from the installed app and ships the skills that use it (ADR-0016).

```sh
mise exec -- pnpm plugin:dev       # build and open Claude Code with the plugin loaded
mise exec -- pnpm plugin:install   # bump the patch version, build dist/*.plugin, reveal it in Finder
```

Upload the revealed `.plugin` file in Claude Desktop under Customize → Plugins; it then syncs to Claude Code. Pass `minor`, `major`, or `none` to `plugin:build` to choose the bump.

## Connect to Claude Desktop manually (renders inline MCP Apps UI)

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "second-brain": {
      "command": "/path/to/node",
      "args": [
        "/Applications/Second Brain.app/Contents/Resources/mcp/server.mjs"
      ],
      "env": {
        "SECOND_BRAIN_URL": "ws://127.0.0.1:1234"
      }
    }
  }
}
```

Restart Claude Desktop. When Claude calls `get_context`, `search_brain`, `capture_snippets`, or `list_entities`, Claude renders an **inline interactive block** directly in the conversation (with an optional **Expand** fullscreen button if supported).

---

## Connect to Claude Code

```sh
claude mcp add second-brain -- \
  node \
  "/Applications/Second Brain.app/Contents/Resources/mcp/server.mjs"
```

---

## Tools exposed

| Tool               | Mode        | Purpose                                                                                                                             |
| ------------------ | ----------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `get_context`      | Read-only   | Proactively pull active threads, decisions, and notes for a person, project, or topic (+ optional semantic matches).                |
| `search_brain`     | Read-only   | Hybrid keyword + Based vector search, filterable by person, project, topic, kind, status, or Inbox.                                 |
| `list_entities`    | Read-only   | List all people, projects, and topics with live snippet counts.                                                                     |
| `capture_snippets` | Write       | Single or **bulk** verbatim capture in one batch call. Retry-safe `requestId`. Unknown names return as unresolved and open the assign picker; `createMissing: true` creates them. |
| `upsert_entities`  | Write       | Create or update one or **bulk** people, projects (`work`/`personal`, `active`/`paused`/`done`), and topics.                        |
| `update_snippet`   | Write       | Edit body, switch kind, resolve/reopen radar thread, or `add`/`remove`/`move` tags (also called directly by the inline MCP App UI). |
| `update_snippets`  | Write       | Bulk labels, kind, thread status, and archive. Unknown names are skipped unless `createMissing: true`.                              |
| `delete_snippet`   | Destructive | Delete a snippet by ID (explicit request only).                                                                                     |

Read tools and writes accept `format: 'text'` for hosts that cannot render the widget. `search_brain` also takes `since` (ISO date) and `includeArchived`.
