# second-brain

Skills and the MCP connection for the Second Brain app, for Claude Code and Claude Desktop.

| Skill | Use |
| --- | --- |
| `capture` | Save thoughts, decisions, and open questions verbatim into Second Brain |
| `cleanup-brain` | Structural cleanup of the brain, and closing a finished project |

The plugin starts the `second-brain` MCP server from the installed `Second Brain.app`, so the app
must be installed and running. Set `SECOND_BRAIN_MCP_SERVER` to use a server elsewhere.

Build from the second-brain repo root: `pnpm plugin:build`, `pnpm plugin:dev`, or
`pnpm plugin:install`.
