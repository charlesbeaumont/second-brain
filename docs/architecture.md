# Second Brain — Living Architecture

Present-tense map of the codebase boundaries, dependency rules, and engineering principles. Updated in place whenever structure changes. For the historical "why" behind decisions, see [`docs/adr/README.md`](./adr/README.md).

> **Rule:** Never silently weaken or violate a principle below. First make the code comply. If a principle genuinely blocks needed work, propose the smallest general wording change and get Charles's sign-off before editing this file.

---

## 1. System topology

One warm local **Based** runtime holds the graph database and serves all business logic; three thin surfaces connect to it concurrently:

```
shared/ (pure TypeScript — zero I/O, zero framework imports)
   ▲           ▲              ▲
   │           │              │
functions/   apps/web/      mcp/
   │           │              │
   ▼           └──────┬───────┘
based.schema.ts       │ (@based client / HTTP on localhost:1234)
                      ▼
             Warm Local Based Sidecar
                      ▲
                      │ (HTTP /destinations, /capture-snippet)
               Capture Launcher (macOS)
```

---

## 2. Module boundaries (allowed dependency arrows)

Silence is a ban — if an arrow is not listed below, do not add the import.

| Module            | Owns                                                                                       | Allowed imports                                                                | Forbidden imports                                                          |
| ----------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `shared/`         | Pure domain helpers (slugging, filtering, clustering, date buckets, shared visual tokens). | Standard TypeScript only.                                                      | `@based*`, `react`, `node:*`, `functions/`, `apps/`, `mcp/`, `src-tauri/`. |
| `based.schema.ts` | Graph DB schema — single source of truth for persisted shapes.                             | `@based/sdk` types, `shared/`.                                                 | `functions/`, `apps/`, `mcp/`, `src-tauri/`.                               |
| `functions/`      | Based server queries, mutations, HTTP endpoints, and `authorize` gate.                     | `@based`, `shared/`, Node built-ins when needed.                               | `apps/`, `mcp/`, `src-tauri/`.                                             |
| `apps/web/`       | Minimal React 19 UI (served by Based and wrapped by Tauri v2).                             | `@based`, `react`, `react-dom`, `shared/`.                                     | `functions/`, `mcp/`, `src-tauri/`, `@based/sdk/*` subpaths.               |
| `mcp/`            | Local MCP server (stdio + Streamable HTTP) and MCP Apps UI (`ui://`).                      | `@based`, `@modelcontextprotocol/*`, `zod`, `shared/`, `react` (in `mcp/ui/`). | `functions/`, `apps/`, `src-tauri/`.                                       |
| `src-tauri/`      | Thin Rust macOS shell (menu bar, global hotkey, warm Based sidecar lifecycle).             | Rust crates + Tauri APIs.                                                      | Direct DB file access (talks only via Based HTTP/WS).                      |
| `test/`           | Native Based `type: 'test'` suites (API + `based.browser` e2e).                            | `@based`, `shared/`.                                                           | External test runners (`jest`, `vitest`, `jsdom`).                         |

---

## 3. Normative principles

Each rule carries an enforcement tag: `[enforced: ...]` means machine-checked today; `[review]` means checked in code review and a candidate for a future test.

### Data & backend (`based.schema.ts`, `functions/`)

1. **Single type source:** Domain shapes come from `based.schema.ts` → generated `@based`; never maintain parallel hand-written entity types that can drift. `[enforced: pnpm check]`
2. **Unbounded verbatim text:** `snippet.body` has no `maxBytes` cap and write functions never paraphrase, translate, or alter captured words. `[enforced: test/snippets]`
3. **Only threads carry state:** `status` (`open` | `resolved`) and `resolvedAt` apply only to `kind === 'thread'`; `thought` and `decision` snippets stay stateless. No checkboxes or due dates (deadlines live in Things). `[enforced: test/snippets]`
4. **Inbox is derived, never a separate list:** `snippet.unassigned` is `true` iff linked `people`, `projects`, and `topics` are all empty, maintained atomically on every write. `[enforced: test/snippets]`
5. **Idempotent capture:** Passing an existing `requestId` to `capture-snippet` returns the existing snippet without creating a duplicate. `[enforced: test/snippets]`
6. **Fail-closed gate:** `functions/authorize` explicitly allowlists Second Brain functions (and internal `based` callers); unknown functions and raw DB queries are rejected. `[enforced: test/snippets]`

### Functional core & surfaces (`shared/`, `apps/web/`, `mcp/`)

7. **Functional core, imperative shell:** Filtering, clustering, date bucketing, and slug normalization live as pure functions in `shared/` with zero I/O. `[review]`
8. **Thin surfaces, one backend:** Both `apps/web/` and `mcp/` call the same Based functions; never duplicate persistence or invariant logic in UI or MCP code. `[review]`
9. **Human-curated MCP boundary:** MCP write tools require explicit user intent and never perform background or silent writes; interactive curation happens through the MCP App UI (`app.callServerTool`). `[review]`
10. **ADR alignment:** Every structural, schema, shortcut, or contract change matches `docs/adr/README.md` or updates it in the same commit. `[enforced: pnpm adr:check]`
