# AI Contribution Guidelines

Rules for AI agents on a project built on **`@based/sdk`**. Read before changing code.
`CLAUDE.md` points here. The skills below are **Markdown files you open with your file-read
tool** (not callable skills) — each at `.agents/skills/<name>/SKILL.md`. **Before any
non-trivial work, Read `.agents/skills/based/SKILL.md` first** — it orients you (CLI, project
layout, which skill to read next). Then Read the focused skill for the area you're touching,
before writing or reviewing that code; don't guess the API or restate it here.

## Principles

- **Patterns are law.** repo pattern → SDK native → new primitive. A web result that
  contradicts a Based pattern is wrong for this project.
- **Less code.** Smallest change that works — no features, abstractions, wrappers,
  or future-proofing beyond what was asked. Delete dead code; inline a one-line helper
  rather than adding a function for it.
- **Removal is a deliverable, not cleanup.** Code kept _for later_ is a defect, not neutral
  ballast: an export nothing imports, an option no caller passes, an abstraction with one
  implementation, a commented-out block. Removing a feature takes all of its parts at once and
  leaves nothing referencing it — see `based#removing-a-feature`. Anything you do add speculatively
  comes with the sentence that says when to delete it.
- **Never duplicate.** Search the repo and `@based/sdk` for an existing helper first.
- **Based already does it.** Before writing any mechanism, check the skill for the built-in:
  lifecycle and consistency live in the schema and query builder, not in JS you maintain —
  `dependent: true` (cascade), `expire: true` (TTL), `capped: N` (FIFO), `{ increment }`
  (counters), `cardinality` (unique counts), `.sort('id', 'desc')` (newest first, no
  `createdAt` field), alias lookup (unique keys, no `.filter()` scan). Worked examples live
  in the skills.
- **Think first.** State assumptions; push back on overengineering; stop and ask when unsure.

### Appendix — the smallest change, worked

```ts
// ❌ a reusable email-compose helper — subject and body ready for when they're needed
export type OpenEmailComposeOptions = { subject?: string; body?: string }

const buildMailtoUrl = (
  email: string,
  subject?: string,
  body?: string,
): string => {
  const params = new URLSearchParams()
  if (subject) params.set('subject', subject)
  if (body) params.set('body', body)
  const query = params.toString()
  return query
    ? `mailto:${encodeURIComponent(email)}?${query}`
    : `mailto:${encodeURIComponent(email)}`
}

export const openEmailCompose = (
  email?: string,
  options?: OpenEmailComposeOptions,
): void => {
  if (!email?.trim()) return
  window.location.href = buildMailtoUrl(
    email.trim(),
    options?.subject,
    options?.body,
  )
}
```

```ts
// ✅ every real call, in three lines
export const openEmailCompose = (email?: string): void => {
  if (!email?.trim()) return
  window.location.href = `mailto:${encodeURIComponent(email.trim())}`
}
```

One caller → inline it. Multiple callers sharing a guard or an invariant → the plain function is
the floor. What's never right is the apparatus above the floor: options types, builders, and
threaded params no caller asked for.

## Skills

Read the file at `.agents/skills/<name>/SKILL.md` (with your file-read tool) — they are docs,
not callable skills.

- **`based` — Read first** in a Based project: CLI + layout + which skill applies next.
- `based-db` — querying & mutating the graph db, references
- `based-schema` — modeling types, props, references, throughput
- `based-functions` — server functions (type, config, auth)
- `based-security` — authState ↔ authorize, roles, secrets, login
- `based-files` — uploads, media, streaming responses
- `based-browser` — `based.browser`: headless browser sessions (Lightpanda) from functions
- `based-react` — `@based/sdk/react` hooks, `ClientOnly`/`Head`/`BasedImage`, lazy chunks
- `based-ssr` — server-side rendering: `render()`, app-function entry, `createSsrClient`, hydration, theme-agnostic caching
- `based-css` — the styling model: `tokens.css`/`global.css`, `styled` from `@based/sdk/react` (re-exported `inlines`) → `cssContent`, theming (theme never server-side)
- `based-cli` — the CLI, project config, deploy, codegen
- `based-infra` — env infrastructure: `based.infra.ts`, machine sizing (Graviton), regions, env commands
- `based-tools` — TypeScript config + OXC (lint / format / typecheck)
- `based-testing` — the built-in `based test` runner (`type: 'test'` functions), acting as a user, browser e2e
- `based-shape` — shaping a feature before code: the decision-frontier interview
- `based-mcp` — the env's `based:mcp` endpoint: an AI client reads the dbs and logs

Read the focused skill before non-trivial work in that area. Don't invent SDK methods,
config keys, or flags from memory — check the generated types (`based-typed.ts`) and the
skill. Never edit generated `based-typed.ts`.

## Code standards

**Type-check law — code must pass `npm run check` (`tsgo --noEmit`, strict) on the FIRST
write; every edit runs it BEFORE anything else and red blocks the tests.** Formatting is a
separate concern — never mid-task; `npm run format` once at the end if asked. The rules that bite:

- **No implicit `any`** (`strict: true`): every callback parameter is typed —
  `rows.map((l: { title: string }) => …)` or type the collection so inference carries; a bare
  `(l) =>` over an untyped result is an error, not a warning.
- **`verbatimModuleSyntax`**: types are imported with `import type { X }` — a value-position
  import of a type-only export is an error.

- Arrow functions everywhere. No classes except top-level libraries or extending
  Node/framework primitives — share state via explicit context objects.
- `type`, never `interface`. Union types over `enum`. Never `as any`,
  `@ts-ignore`/`@ts-expect-error`, or a non-null `!` to mute an error — fix the type. Coerce
  unknown catches with `instanceof Error`.
- Don't loosen the rules to pass. Don't edit `tsconfig`, lint/format config, or
  `.editorconfig` — or drop in a blanket `disable` — to silence an error on an unrelated
  change; fix the code instead. Changing these is fine only when config / project setup _is_
  the task you were asked to do.
- Never import from `dist` — use package entry points (`@based/sdk`, `@based/sdk/db`, …).
- `for...of` / `for` over `.forEach` — one iteration pattern everywhere, and it supports
  `await`/`break`/`continue` (readability and consistency, not perf). Never `for...in` an
  array — it yields string keys + inherited props in no guaranteed order (a bug, not style).
- Don't over-guard. No defensive `if` checks, null-guards, or fallback values for
  states the types or invariants already rule out — validate once at the boundary,
  then trust the value. Excess guards are dead code, and they hide the real error
  when the "impossible" state does happen — fail loud instead.
- Parallelize independent async with `Promise.all`; sequential `await` only when
  causally dependent. No pointless `async`.
- Spread `...` over `Object.assign`; `structuredClone` over `JSON.parse(JSON.stringify)`.

## Comments

**Default to zero comments.** This is a **Based project** (your `functions/`, `schema/`, `apps/` code) —
it should read clearly on its own, so a comment is the rare exception, not the habit. Before writing one
you MUST first try to delete the need for it: a **clearer name** → a **more precise type** → **splitting
one function into several** small named steps almost always wins.

**The only comment that earns its place is non-obvious _why_** — a rationale, an invariant, a gotcha, a
pointer to context you can't read off the code. A comment that explains _what_ the code does means the
code isn't clear enough: fix the code, delete the comment. Keep real `TODO`s. Delete dead code and stale
scaffolding — no commented-out blocks (git remembers them), no `// temporary until X` / `// fix later` in
code you call done; they outlive their reason and mislead (it's how a hand-written type drifts from the
schema; see `based-schema`).

### Appendix — worked example

```ts
// ❌ a comment papering over an unclear name
// active EU users
const u = await based.db
  .query('user')
  .filter('isActive', '=', true)
  .filter('region', '=', 'EU')
  .get()

// ✅ the name says it — no comment needed
const activeEuUsers = await based.db
  .query('user')
  .filter('isActive', '=', true)
  .filter('region', '=', 'EU')
  .get()
```

## Performance

- **Performance over "clean".** Take the faster approach over the prettier one when they
  diverge — a trendier idiom that allocates or scans loses. Prefer `x === 'a' || x === 'b'`
  over `['a', 'b'].includes(x)` (which allocates an array and linear-scans on every call),
  and a plain `for` over chained `.map().filter().reduce()` in a hot path.
- Measure before optimizing a hot path — don't trade clarity for speculative gains, but
  never pick the obviously slower option out of habit.
- Avoid needless allocations, copies, and passes in loops and hot paths — reuse over re-create.

## React 19

- No `useMemo`/`useCallback`/`React.memo` — the compiler handles memo; prefer
  composition and state colocation first.
- No `forwardRef` (ref is a prop) or `.Provider` (render `<Context>` directly).
- No `useEffect` for derived state, event responses, or resetting on prop change
  (use `key`). Fetches inside effects use `AbortController` + a cleanup return.

## Error handling

- **Backend** (`functions/`, `schema/`, `scripts/`): throw early with context.
  Forbidden for data that should exist: `|| 'default'`, `?? fallback`, empty `catch {}`.
- **Frontend** (`apps/`, `shared/`): warn, don't crash — `console.warn` for genuinely
  not-yet-loaded data. A default (`[]`/`''`/`null`) needs a `// SAFE:` comment, used
  sparingly — not as a reflex on every property access.

## Change discipline

- Smallest local change first; don't bundle refactors with features. Don't thread
  params until a caller needs them.
- Minimal diff: touch only the lines the change needs; don't reformat or re-style untouched code.
- Large refactors / renames / replacements: edit each file directly, one by one — don't write
  a throwaway `sed`/regex, JS/Node script, or codemod to mass-apply them. Bulk scripts
  silently break edge cases you never see; per-file edits stay correct and reviewable.
- One bug means many: grep for the same shape, fix every instance, report the count.
- Don't remove code you don't fully understand — grep to confirm it's truly unused first.
- No placeholders: no stubs, mock returns, or `// TODO: implement` in code you call done —
  implement it for real, or stop and ask.
- If a change keeps failing (repeated test or type errors), stop and rethink the approach —
  don't blindly keep patching. Surface the failure and a revised plan.

## Commits

- Small, focused, imperative-subject commits; don't bundle unrelated changes.
- Never commit secrets or `.env`; don't commit generated output (`based-typed.ts`, `dist/`).
  Do commit the lockfile.

## Dependencies

- **Minimal by default.** Every dependency is a security surface, a thing to learn, and
  weight to carry. Always doubt a new one — a single-line helper you write and own beats a
  package.
- Exhaust what's already here first: the language, `@based/sdk`, and existing utils. For
  types, use Based's generated types and TypeScript's own utility types (`Partial`, `Pick`,
  `ReturnType`, …) — avoid type-helper packages.
- Carry the question **"is this dependency really necessary?"** into whole-codebase review,
  not just when adding one — flag deps that earn their keep poorly.
- Never add a dependency unprompted (see _When to ask_).

## When to ask

- Proceed: existing patterns, style, changes covered by passing tests.
- Ask first: architecture, schema relationships, and **any new dependency** — for
  architecture/schema work, run the `based-shape` interview.
- For non-trivial or architectural work, propose the plan and get sign-off before
  implementing — don't build a large change unprompted.

## Project setup

- Tests: write `type: 'test'` functions and run them with `based test` — see the
  `based-testing` skill; don't add an external test framework. UI is e2e-tested with
  `based.browser` against the served app — never jsdom / jest / `@testing-library`.
  React 19 + `jsx: react-jsx`.
- TS config + fast tooling (oxfmt / tsgo, optional oxlint) → the `based-tools` skill.
- Run with `based dev` — it bundles, applies schema, hot-reloads, and **auto-regenerates
  the typed client (`based-typed.ts`) on watch**. `based types` is only for one-off / CI.
- Once known, record this project's real dev / test / lint commands here so agents don't
  re-discover them each time.
- Toolchain: Node 24.11.1 and pnpm 11 pinned in `mise.toml`. Commands: `mise exec -- pnpm dev`,
  `mise exec -- pnpm check`, `mise exec -- pnpm test` (isolated) or
  `mise exec -- pnpm test -- --env local` (against running dev), `mise exec -- pnpm adr:check`,
  `mise exec -- pnpm format`.
- Architecture & decisions: read `docs/context.md`, `docs/architecture.md`, `docs/design.md`,
  and `docs/adr/README.md` before changing schema, architecture, UI, shortcuts, or contracts.
- Known dev-env issues (SDK 2.0.0-dev.facd66a6f) — fix the env, never the tests:
  - `based dev` bakes the machine's network address into the app's client. After a network
    change (new Wi-Fi, sleep), restart dev.
  - Running isolated `based test` beside a running `based dev` can stale dev's web bundle cache.
    Prefer `pnpm test -- --env local` while dev is running, or restart with `pnpm dev --clean`.

## Definition of Done

A task is done only after this gate passes — **run it, don't claim it.** Use the project's
scripts, never `node`/`tsx` directly; if the project changed them, record the real commands
under _Project setup_. Break non-trivial work into steps, each verified by a test.
**Typecheck and the affected suite run after _every_ edit batch, not just at the end.** A
passing test with type errors is not done, and a green test you never ran isn't either.

If you had to fix a bug or add a feature also add a test for it.

1. **typecheck** — `npm run check`, after every edit batch.
2. **tests** — `based test <suite>` for the feature while iterating; the full `based test`
   before you call it done.
3. **format** — `npm run format`, once at the end.

"It compiles" is not done. Never say "done"/"fixed"/"passing" without having run the gate —
report the real output, and if you skipped a step say so. End with the lines changed
(added / removed), **counting `src` and `test` separately**; exclude generated files
(`based-typed.ts`, `dist/`) and docs.
