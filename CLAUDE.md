# CLAUDE.md — Second Brain

Personal second brain for Charles Beaumont, built on **`@based/sdk`** with a **Tauri v2** desktop shell, a **local warm Based sidecar**, **Capture Launcher** integration, and a **local MCP server using the MCP Apps protocol**.

> **Start here before non-trivial work:**
>
> 1. Read `docs/context.md` for the current system map, schema, UX, and phase status.
> 2. Read `docs/architecture.md` for module boundaries and normative principles (`[enforced]` vs `[review]`).
> 3. Read `docs/design.md` before changing any UI, styling, or keyboard interaction.
> 4. Read `docs/adr/README.md` to check all active Architecture Decision Records (ADRs).
> 5. For `@based/sdk` work, read `AGENTS.md` and `.agents/skills/based/SKILL.md` (and the focused skill for the area you are touching).

---

## Operating principles

1. **Speed is the product:** Every keystroke, filter, cluster switch, and edit responds in under 300ms with optimistic updates and zero I/O on the typing path.
2. **One flat stream, many labels:** Every capture lives in one flat list and can carry multiple people, teams, projects, and topics at once, with unassigned captures forming the inbox.
3. **Verbatim forever:** Every snippet is stored word-for-word in Dutch or English and is never rephrased, summarized, or silently altered by an agent.
4. **Only threads carry state:** Thoughts and decisions are stateless and age down the timeline naturally, while open threads carry an open/closed state and an optional check-by date.
5. **Human curates, agents assist:** Agents read and surface context on demand, but only write captures when explicitly asked and never mutate curated records in the background.
6. **Minimal chrome, maximum clarity:** One calm clustered list with thoughts on the left and clickable tags right-aligned — no sidebars, no folders, and no nested hierarchy.
7. **Keyboard first, click to reorganize:** Number keys switch clusters, typing anywhere filters clusters, `Cmd+F` finds text, and clicking any right-aligned chip lets you move, add, or remove labels on the spot.
8. **Never lose a capture:** Every write is idempotent and flows into one warm local Based store shared live by the desktop app, Capture Launcher, and local MCP server.

---

## Working with Charles

- **Challenge framing before executing.** Lead with the conclusion, make a clear recommendation, and call out when a decision is being avoided or creates drift.
- **Talk first.** Propose architectural, schema, or UX changes and get sign-off before building. Never write silently in the background.
- **Names arrive dictated.** Confirm unusual spellings or people/project names when unsure.
- **Keep LLM Wiki separate.** This repo is the personal capture/thread/entity second brain — do not fold LLM Wiki experiments into it unless explicitly requested.
- **Wireframes use `no-fi`.** When prototyping or revising UI flows, use the installed `~/.claude/skills/no-fi` skill and validate with `node ~/.claude/skills/no-fi/scripts/check_wireframe.mjs`.

---

## Shared context & ADR tracking workflow

Shared context lives in `docs/context.md`. Architectural, schema, UX, and integration decisions live in `docs/adr/`.

- **Before changing architecture, schema, shortcuts, or external contracts:** Check `docs/adr/README.md` for relevant `Accepted` ADRs.
- **Never silently contradict an `Accepted` ADR.** Either follow it or propose superseding it (`Superseded by ADR-NNNN`) with Charles's sign-off.
- **Record new decisions in the same commit:** Copy `docs/adr/template.md` to `docs/adr/NNNN-short-slug.md`, register it in `docs/adr/README.md`, and update `docs/context.md` if the system map or roadmap changed.
- **Keep ADRs short and scannable:** Context, Decision, Consequences, Revisit when — one screen max.
- **Verify ADR integrity:** Run `mise exec -- pnpm adr:check` whenever you add or edit ADRs.

---

## Based SDK rules

This project is built on **`@based/sdk`**. The full AI guidelines live in **`AGENTS.md`** —
read it before changing code, tests, or architecture.

**Default to zero comments — a new comment must justify itself as load-bearing _why_, never _what_.** (Full rule: `AGENTS.md` → Comments.)

> **These skills are Markdown docs you open with the Read tool — _not_ slash-command skills you
> invoke.** Each is a file at `.agents/skills/<name>/SKILL.md` holding the non-obvious,
> default-overriding rules for its area. "Load a skill" means **Read that file.** There is no
> `based` skill to call — read the path.

**Before any Based code change: `Read .agents/skills/based/SKILL.md`**, then read the focused skill _before_ writing or reviewing code in its area:

- `.agents/skills/based-db/SKILL.md` — queries, mutations, graph references
- `.agents/skills/based-schema/SKILL.md` — types, props, references, throughput
- `.agents/skills/based-functions/SKILL.md` — server functions (type, config, auth)
- `.agents/skills/based-security/SKILL.md` — authState ↔ authorize, roles, secrets, login
- `.agents/skills/based-files/SKILL.md` — uploads, media, streaming responses
- `.agents/skills/based-browser/SKILL.md` — `based.browser`: headless browser sessions (Lightpanda) from functions
- `.agents/skills/based-react/SKILL.md` — `@based/sdk/react` hooks (`useQuery`, `ClientOnly`, `Head`, `BasedImage`)
- `.agents/skills/based-ssr/SKILL.md` — server-side rendering: `render()`, the app-function entry, `createSsrClient`, hydration, theme-agnostic caching
- `.agents/skills/based-css/SKILL.md` — the styling model: `tokens.css`/`global.css`, `styled` from `@based/sdk/react` → `cssContent`, theming
- `.agents/skills/based-cli/SKILL.md` — the CLI, project config, deploy, codegen, bundle rules
- `.agents/skills/based-infra/SKILL.md` — env infrastructure: `based.infra.ts`, machine sizing, regions
- `.agents/skills/based-tools/SKILL.md` — TypeScript config + OXC (lint / format / typecheck)
- `.agents/skills/based-testing/SKILL.md` — the test runner + harness
- `.agents/skills/based-shape/SKILL.md` — shaping a feature before code
- `.agents/skills/based-mcp/SKILL.md` — the env's built-in read-only `based:mcp` endpoint

Don't guess SDK methods, config keys, or flags from memory — the skill (or generated
`based-typed.ts`) is the source of truth. Never edit `based-typed.ts`.

## Verify with tests

**A change is verified by a `based test` run you executed — never by reading the code, a
manual call, or "it compiles".** How to write suites: `.agents/skills/based-testing/SKILL.md`.

- **Commands (pinned in `mise.toml` — Node 24.11.1 + pnpm 11):**
  - `mise exec -- pnpm check` (`tsgo --noEmit`)
  - `mise exec -- pnpm test` (`based test` isolated, or `pnpm test -- --env local` when `based dev` is running)
  - `mise exec -- pnpm adr:check` (verifies `docs/adr/` index and structure)
  - `mise exec -- pnpm format` (`oxfmt`, once at the end)
- **Baseline first.** Before the first edit, run the suites your change touches.
- **Every edit batch:** typecheck, then the touched feature's suite (`based test <suite>`).
- **Before you say done:** run the full suite and quote its real pass/fail lines. Red, hung, or skipped = not done.
- **Every bug fix or feature lands with a test** in `test/<feature>/`. Touched `apps/`? An e2e test must open that screen via `based.browser.open` and act on it as a user would.
- **No manual probing:** write the case in the suite instead of curl or scratch scripts.
- **Never make red green by weakening:** fix the bug or env, never loosen assertions.
- **Same test still red after 3 edits?** Stop, quote the failing line, and propose a revised approach.

## Built-in env MCP (`based:mcp`)

Every Based env serves read-only `based:mcp` at `http://localhost:1234/based:mcp` for inspecting schemas, nodes, and logs (`events` db). Read `.agents/skills/based-mcp/SKILL.md` before connecting. This is separate from our custom Second Brain MCP server (`mcp/`) that provides domain tools and MCP Apps UI.
