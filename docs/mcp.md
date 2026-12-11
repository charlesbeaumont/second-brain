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

## Connect to Claude Desktop (renders inline MCP Apps UI)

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
| `capture_snippets` | Write       | Single or **bulk** verbatim capture (`items: [...]`) with multi-label assignment (auto-creates missing entities).                   |
| `upsert_entities`  | Write       | Create or update one or **bulk** people, projects (`work`/`personal`, `active`/`paused`/`done`), and topics.                        |
| `update_snippet`   | Write       | Edit body, switch kind, resolve/reopen radar thread, or `add`/`remove`/`move` tags (also called directly by the inline MCP App UI). |
| `delete_snippet`   | Destructive | Delete a snippet by ID (explicit request only).                                                                                     |
