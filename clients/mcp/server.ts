import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  registerAppResource,
  registerAppTool,
  RESOURCE_MIME_TYPE,
} from '@modelcontextprotocol/ext-apps/server'
import {
  localhostHostValidation,
  NodeStreamableHTTPServerTransport,
} from '@modelcontextprotocol/node'
import { McpServer } from '@modelcontextprotocol/server'
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio'
import { z } from 'zod'
import {
  filterSnippets,
  hasTag,
  rankEntities,
  sortClusterItems,
  type EntityTag,
  type SnippetView,
} from '../../packages/core/brain-view.js'
import type {
  EntityType,
  ProjectScope,
  ProjectStatus,
  SnippetKind,
  ThreadStatus,
} from '../../packages/core/entities.js'
import {
  closeBrainClient,
  fetchBrainSnapshot,
  formatSnippetsMarkdown,
  getBrainClient,
  type AppViewPayload,
} from './brain-client.js'

const UI_RESOURCE_URI = 'ui://second-brain/app.html'

const SERVER_INSTRUCTIONS = [
  "Second Brain holds Charles's personal verbatim thoughts, decisions, and active radar threads (not tasks — tasks live in Things) across People, Projects, and Topics.",
  'PROACTIVE CONTEXT: Whenever a conversation mentions a person, project, or topic Charles works on, proactively call get_context or search_brain (read-only) to pull his active threads, decisions, and notes into context.',
  'WIDGET OUTPUT RULE: search_brain, get_context, list_entities, capture_snippets, upsert_entities, and update_snippet render an interactive inline Second Brain widget showing all matching snippets, tags, and statuses directly to the user. NEVER repeat, copy, or re-list those snippets in your text reply when the widget is shown — give a brief 1–2 sentence takeaway or answer the question directly.',
  'CURATION RULES: Never write silently in the background. Only call capture_snippets, upsert_entities, update_snippet, or delete_snippet when Charles explicitly asks. Always preserve verbatim Dutch or English wording — never rephrase, summarize, or translate captures.',
].join('\n\n')

const here = dirname(fileURLToPath(import.meta.url))

const loadAppHtml = (): string => {
  const candidates = [
    join(here, 'app.html'),
    join(here, 'dist', 'app.html'),
    join(process.cwd(), 'mcp', 'dist', 'app.html'),
  ]
  for (const path of candidates) {
    if (existsSync(path)) return readFileSync(path, 'utf8')
  }
  throw new Error(
    `MCP App bundle not found (checked ${candidates.join(', ')}). Run "pnpm mcp:build" first.`,
  )
}

const resolveSingleEntity = (
  entities: AppViewPayload['entities'],
  raw: string,
  type?: EntityType,
): EntityTag | null => {
  const pool = type ? entities.filter((e) => e.type === type) : entities
  const exact = pool.find(
    (e) =>
      e.slug === raw.trim().toLowerCase() ||
      e.name.toLowerCase() === raw.trim().toLowerCase() ||
      String(e.id) === raw.trim(),
  )
  if (exact)
    return {
      id: exact.id,
      type: exact.type,
      name: exact.name,
      slug: exact.slug,
    }
  const ranked = rankEntities(pool, raw)
  const top = ranked[0]
  return top
    ? { id: top.id, type: top.type, name: top.name, slug: top.slug }
    : null
}

const runSemantic = async (
  query: string,
  limit: number,
): Promise<Array<{ id: number; score: number }>> => {
  if (query.trim().length < 3) return []
  try {
    const res = await getBrainClient().call('semantic-search', {
      q: query,
      limit,
    })
    return res.results ?? []
  } catch {
    return []
  }
}

const createSecondBrainMcpServer = (): McpServer => {
  const server = new McpServer(
    { name: 'second-brain', version: '0.1.0' },
    { instructions: SERVER_INSTRUCTIONS },
  )

  registerAppResource(
    server,
    'Second Brain View',
    UI_RESOURCE_URI,
    {
      description:
        'Inline interactive Second Brain viewer for browsing, filtering, resolving threads, tagging, and quick capture.',
      mimeType: RESOURCE_MIME_TYPE,
      _meta: {
        ui: {
          prefersBorder: false,
        },
      },
    },
    async () => ({
      contents: [
        {
          uri: UI_RESOURCE_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: loadAppHtml(),
          _meta: {
            ui: {
              prefersBorder: false,
            },
          },
        },
      ],
    }),
  )

  registerAppTool(
    server,
    'search_brain',
    {
      title: 'Search Second Brain',
      description:
        'Search and filter snippets using hybrid keyword + Based vector semantic search. Filter by person, project, topic, kind (thought/decision/thread), status (open/resolved), or unassigned Inbox. Renders an inline interactive list.',
      inputSchema: z.object({
        query: z
          .string()
          .optional()
          .describe(
            'Keyword or natural-language concept to search (Dutch or English).',
          ),
        person: z
          .string()
          .optional()
          .describe('Filter by person name or slug.'),
        project: z
          .string()
          .optional()
          .describe('Filter by project name or slug.'),
        topic: z.string().optional().describe('Filter by topic name or slug.'),
        kind: z.enum(['thought', 'decision', 'thread']).optional(),
        status: z.enum(['open', 'resolved']).optional(),
        unassigned: z
          .boolean()
          .optional()
          .describe('True to list Inbox (unassigned) captures only.'),
        includeSemantic: z
          .boolean()
          .optional()
          .describe(
            'Include Based cosine-similarity vector matches (default true when query >= 3 chars).',
          ),
        limit: z.number().int().min(1).max(100).optional(),
      }),
      annotations: { readOnlyHint: true, idempotentHint: true },
      _meta: { ui: { resourceUri: UI_RESOURCE_URI } },
    },
    async (args) => {
      const snapshot = await fetchBrainSnapshot()
      const pinnedTags: EntityTag[] = []
      if (args.person) {
        const tag = resolveSingleEntity(
          snapshot.entities,
          args.person,
          'person',
        )
        if (!tag) {
          return {
            content: [
              {
                type: 'text',
                text: `No person found matching "${args.person}".`,
              },
            ],
          }
        }
        pinnedTags.push(tag)
      }
      if (args.project) {
        const tag = resolveSingleEntity(
          snapshot.entities,
          args.project,
          'project',
        )
        if (!tag) {
          return {
            content: [
              {
                type: 'text',
                text: `No project found matching "${args.project}".`,
              },
            ],
          }
        }
        pinnedTags.push(tag)
      }
      if (args.topic) {
        const tag = resolveSingleEntity(snapshot.entities, args.topic, 'topic')
        if (!tag) {
          return {
            content: [
              {
                type: 'text',
                text: `No topic found matching "${args.topic}".`,
              },
            ],
          }
        }
        pinnedTags.push(tag)
      }

      const query = args.query?.trim() ?? ''
      const limit = args.limit ?? 30

      let exact = filterSnippets(snapshot.snippets, {
        clusterMode: args.unassigned
          ? 'inbox'
          : args.kind === 'thread'
            ? 'thread'
            : 'date',
        searchQuery: query,
        pinnedTags,
        selectedEntity: null,
      })

      if (args.kind) exact = exact.filter((s) => s.kind === args.kind)
      if (args.status) exact = exact.filter((s) => s.status === args.status)
      if (args.unassigned !== undefined)
        exact = exact.filter((s) => s.unassigned === args.unassigned)

      const semanticScores: Record<number, number> = {}
      const extraSemantic: SnippetView[] = []

      if (
        query.length >= 3 &&
        args.includeSemantic !== false &&
        snapshot.embeddedCount > 0
      ) {
        const exactIds = new Set(exact.map((s) => s.id))
        const byId = new Map(snapshot.snippets.map((s) => [s.id, s]))
        const hits = await runSemantic(query, limit)
        for (const hit of hits) {
          if (exactIds.has(hit.id)) continue
          const row = byId.get(hit.id)
          if (!row) continue
          if (args.kind && row.kind !== args.kind) continue
          if (args.status && row.status !== args.status) continue
          if (
            args.unassigned !== undefined &&
            row.unassigned !== args.unassigned
          )
            continue
          if (pinnedTags.some((t) => !hasTag(row, t))) continue
          semanticScores[row.id] = hit.score
          extraSemantic.push(row)
        }
      }

      const combined = [
        ...sortClusterItems(exact, true),
        ...extraSemantic,
      ].slice(0, limit)
      const titleParts: string[] = []
      if (query) titleParts.push(`"${query}"`)
      for (const tag of pinnedTags) titleParts.push(tag.name)
      if (args.unassigned) titleParts.push('Inbox')
      if (args.kind) titleParts.push(args.kind)
      const title =
        titleParts.length > 0
          ? `Search · ${titleParts.join(' · ')}`
          : 'Recent snippets'

      const structured: AppViewPayload = {
        view: 'search',
        title,
        subtitle:
          Object.keys(semanticScores).length > 0
            ? `${exact.length} exact · ${extraSemantic.length} semantic`
            : `${combined.length} shown`,
        query,
        focusEntity: pinnedTags.length === 1 ? pinnedTags[0]! : null,
        snippets: combined,
        entities: snapshot.entities,
        semanticScores,
      }

      return {
        content: [
          {
            type: 'text',
            text: formatSnippetsMarkdown(title, combined, semanticScores),
          },
        ],
        structuredContent: structured,
      }
    },
  )

  registerAppTool(
    server,
    'get_context',
    {
      title: 'Get Context for Person, Project, or Topic',
      description:
        'Proactively pull all Second Brain context for a specific person, project, or topic (active radar threads pinned first, then decisions and recent thoughts, plus optional semantic matches). Use whenever a conversation mentions someone or something Charles works on.',
      inputSchema: z.object({
        entity: z
          .string()
          .min(1)
          .describe('Name or slug of the person, project, or topic.'),
        type: z.enum(['person', 'project', 'topic']).optional(),
        includeSemantic: z
          .boolean()
          .optional()
          .describe(
            'Also include semantically related snippets mentioning this topic (default false).',
          ),
        limit: z.number().int().min(1).max(100).optional(),
      }),
      annotations: { readOnlyHint: true, idempotentHint: true },
      _meta: { ui: { resourceUri: UI_RESOURCE_URI } },
    },
    async (args) => {
      const snapshot = await fetchBrainSnapshot()
      const matched = resolveSingleEntity(
        snapshot.entities,
        args.entity,
        args.type,
      )
      if (!matched) {
        const names = snapshot.entities
          .filter((e) => !args.type || e.type === args.type)
          .slice(0, 25)
          .map((e) => `${e.name} (${e.type})`)
          .join(', ')
        return {
          content: [
            {
              type: 'text',
              text: `No entity found matching "${args.entity}". Available: ${names}`,
            },
          ],
        }
      }

      const limit = args.limit ?? 40
      const direct = sortClusterItems(
        snapshot.snippets.filter((s) => hasTag(s, matched)),
        true,
      )
      const semanticScores: Record<number, number> = {}
      const extra: SnippetView[] = []

      if (args.includeSemantic && snapshot.embeddedCount > 0) {
        const directIds = new Set(direct.map((s) => s.id))
        const byId = new Map(snapshot.snippets.map((s) => [s.id, s]))
        const hits = await runSemantic(matched.name, 10)
        for (const hit of hits) {
          if (directIds.has(hit.id)) continue
          const row = byId.get(hit.id)
          if (!row) continue
          semanticScores[row.id] = hit.score
          extra.push(row)
        }
      }

      const combined = [...direct, ...extra].slice(0, limit)
      const openThreads = direct.filter(
        (s) => s.kind === 'thread' && s.status === 'open',
      ).length
      const title = `Context · ${matched.name}`
      const subtitle = `${matched.type} · ${openThreads} active thread${openThreads === 1 ? '' : 's'} · ${direct.length} total`

      const structured: AppViewPayload = {
        view: 'context',
        title,
        subtitle,
        focusEntity: matched,
        snippets: combined,
        entities: snapshot.entities,
        semanticScores,
      }

      return {
        content: [
          {
            type: 'text',
            text: formatSnippetsMarkdown(title, combined, semanticScores),
          },
        ],
        structuredContent: structured,
      }
    },
  )

  registerAppTool(
    server,
    'list_entities',
    {
      title: 'List People, Projects & Topics',
      description:
        'List all people, projects (with work/personal scope and status), and topics in Second Brain with live snippet counts. Useful before capturing or exploring.',
      inputSchema: z.object({
        type: z.enum(['person', 'project', 'topic']).optional(),
      }),
      annotations: { readOnlyHint: true, idempotentHint: true },
      _meta: { ui: { resourceUri: UI_RESOURCE_URI } },
    },
    async (args) => {
      const snapshot = await fetchBrainSnapshot()
      const filtered = args.type
        ? snapshot.entities.filter((e) => e.type === args.type)
        : snapshot.entities

      const lines = [
        '[Note for assistant: these entities are already displayed to the user in the inline Second Brain widget. Do NOT repeat or re-list them in your reply.]',
        '',
        `## Entities (${filtered.length})`,
        '',
      ]
      for (const type of ['person', 'project', 'topic'] as const) {
        if (args.type && args.type !== type) continue
        const group = filtered.filter((e) => e.type === type)
        lines.push(`### ${type}s (${group.length})`)
        for (const e of group) {
          const meta =
            e.type === 'project'
              ? ` (${e.scope ?? 'work'}, ${e.status ?? 'active'})`
              : e.role
                ? ` (${e.role})`
                : ''
          lines.push(`- **${e.name}**${meta} — ${e.count} snippets`)
        }
        lines.push('')
      }

      const structured: AppViewPayload = {
        view: 'entities',
        title: args.type
          ? `Entities · ${args.type}s`
          : 'All People, Projects & Topics',
        subtitle: `${filtered.length} entities`,
        snippets: [],
        entities: filtered,
      }

      return {
        content: [{ type: 'text', text: lines.join('\n') }],
        structuredContent: structured,
      }
    },
  )

  registerAppTool(
    server,
    'capture_snippets',
    {
      title: 'Capture Snippets (Single or Bulk)',
      description:
        'Capture one or many verbatim snippets into Second Brain with kind (thought/decision/thread) and multi-label assignments (people, projects, topics). Auto-creates missing entities by slug. ONLY call when Charles explicitly asks to save/capture; preserve exact verbatim Dutch or English wording.',
      inputSchema: z.object({
        items: z
          .array(
            z.object({
              body: z
                .string()
                .min(1)
                .describe('Verbatim text in Dutch or English. Never rephrase.'),
              kind: z.enum(['thought', 'decision', 'thread']).optional(),
              people: z
                .array(z.string())
                .optional()
                .describe('Person names or slugs.'),
              projects: z
                .array(z.string())
                .optional()
                .describe('Project names or slugs.'),
              topics: z
                .array(z.string())
                .optional()
                .describe('Topic names or slugs.'),
              requestId: z
                .string()
                .optional()
                .describe('Optional idempotency key.'),
              capturedAt: z
                .union([z.string(), z.number()])
                .optional()
                .describe('Optional ISO date or epoch ms.'),
            }),
          )
          .min(1)
          .max(100),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false },
      _meta: { ui: { resourceUri: UI_RESOURCE_URI } },
    },
    async (args) => {
      const client = getBrainClient()
      const createdIds: number[] = []
      let duplicateCount = 0

      for (const item of args.items) {
        const res = await client.call('capture-snippet', {
          body: item.body,
          ...(item.kind ? { kind: item.kind } : {}),
          ...(item.people?.length ? { people: item.people } : {}),
          ...(item.projects?.length ? { projects: item.projects } : {}),
          ...(item.topics?.length ? { topics: item.topics } : {}),
          ...(item.requestId ? { requestId: item.requestId } : {}),
          ...(item.capturedAt !== undefined
            ? { capturedAt: item.capturedAt }
            : {}),
        })
        createdIds.push(res.id)
        if (res.duplicate) duplicateCount++
      }

      const snapshot = await fetchBrainSnapshot({
        expectSnippetIds: createdIds,
      })
      const byId = new Map(snapshot.snippets.map((s) => [s.id, s]))
      const captured: SnippetView[] = []
      for (const id of createdIds) {
        const row = byId.get(id)
        if (row) captured.push(row)
      }

      const title =
        captured.length === 1
          ? 'Captured 1 snippet'
          : `Captured ${captured.length} snippets`
      const subtitle =
        duplicateCount > 0 ? `${duplicateCount} already existed` : 'Saved live'

      const structured: AppViewPayload = {
        view: 'captured',
        title,
        subtitle,
        snippets: captured,
        entities: snapshot.entities,
      }

      return {
        content: [
          { type: 'text', text: formatSnippetsMarkdown(title, captured) },
        ],
        structuredContent: structured,
      }
    },
  )

  registerAppTool(
    server,
    'upsert_entities',
    {
      title: 'Create or Update People, Projects & Topics (Single or Bulk)',
      description:
        'Create or update one or many people, projects (work/personal, active/paused/done), or topics in Second Brain. Call only when Charles explicitly asks to add or update entities.',
      inputSchema: z.object({
        entities: z
          .array(
            z.object({
              type: z.enum(['person', 'project', 'topic']),
              id: z.number().int().positive().optional(),
              name: z.string().min(1),
              slug: z.string().optional(),
              role: z
                .string()
                .nullable()
                .optional()
                .describe('Person role, e.g. Staff Engineer.'),
              description: z.string().nullable().optional(),
              scope: z
                .enum(['work', 'personal'])
                .optional()
                .describe('Project scope.'),
              status: z
                .enum(['active', 'paused', 'done'])
                .optional()
                .describe('Project lifecycle status.'),
            }),
          )
          .min(1)
          .max(100),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false },
      _meta: { ui: { resourceUri: UI_RESOURCE_URI } },
    },
    async (args) => {
      const client = getBrainClient()
      const saved: Array<{
        id: number
        type: EntityType
        slug: string
        name: string
      }> = []
      for (const item of args.entities) {
        const res = await client.call('upsert-entity', {
          type: item.type,
          ...(item.id !== undefined ? { id: item.id } : {}),
          name: item.name,
          ...(item.slug ? { slug: item.slug } : {}),
          ...(item.role !== undefined ? { role: item.role } : {}),
          ...(item.description !== undefined
            ? { description: item.description }
            : {}),
          ...(item.scope ? { scope: item.scope } : {}),
          ...(item.status ? { status: item.status } : {}),
        })
        saved.push({ ...res, name: item.name })
      }

      const snapshot = await fetchBrainSnapshot({
        expectEntities: saved.map((e) => ({ type: e.type, id: e.id })),
      })
      const lines = [
        '[Note for assistant: saved entities are shown in the inline Second Brain widget. Confirm briefly without repeating the full list.]',
        '',
        `## Saved ${saved.length} entit${saved.length === 1 ? 'y' : 'ies'}`,
        '',
        ...saved.map(
          (e) =>
            `- **${e.name}** (${e.type}, slug: \`${e.slug}\`, id: #${e.id})`,
        ),
      ]

      const structured: AppViewPayload = {
        view: 'entities',
        title: `Saved ${saved.length} entit${saved.length === 1 ? 'y' : 'ies'}`,
        entities: snapshot.entities,
        snippets: [],
      }

      return {
        content: [{ type: 'text', text: lines.join('\n') }],
        structuredContent: structured,
      }
    },
  )

  registerAppTool(
    server,
    'update_snippet',
    {
      title: 'Update Snippet, Thread Status, or Tags',
      description:
        'Update a snippet’s verbatim body, kind (thought/decision/thread), radar thread status (open/resolved), or add/remove/move entity tags. Callable by the inline MCP App UI or on explicit user request.',
      inputSchema: z.object({
        id: z.number().int().positive(),
        body: z.string().min(1).optional(),
        kind: z.enum(['thought', 'decision', 'thread']).optional(),
        status: z.enum(['open', 'resolved']).optional(),
        add: z
          .object({
            type: z.enum(['person', 'project', 'topic']),
            name: z.string().min(1),
          })
          .optional(),
        remove: z
          .object({
            type: z.enum(['person', 'project', 'topic']),
            name: z.string().min(1),
          })
          .optional(),
        move: z
          .object({
            from: z.object({
              type: z.enum(['person', 'project', 'topic']),
              name: z.string().min(1),
            }),
            to: z.object({
              type: z.enum(['person', 'project', 'topic']),
              name: z.string().min(1),
            }),
          })
          .optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false },
      _meta: { ui: { resourceUri: UI_RESOURCE_URI } },
    },
    async (args) => {
      const client = getBrainClient()
      await client.call('update-snippet', {
        id: args.id,
        ...(args.body !== undefined ? { body: args.body } : {}),
        ...(args.kind !== undefined ? { kind: args.kind } : {}),
        ...(args.status !== undefined ? { status: args.status } : {}),
        ...(args.add ? { add: args.add } : {}),
        ...(args.remove ? { remove: args.remove } : {}),
        ...(args.move ? { move: args.move } : {}),
      })

      const snapshot = await fetchBrainSnapshot({
        expectSnippetMatch: (rows) => {
          const row = rows.find((r) => r.id === args.id)
          if (!row) return false
          if (args.status !== undefined && row.status !== args.status)
            return false
          if (args.kind !== undefined && row.kind !== args.kind) return false
          if (
            args.body !== undefined &&
            row.body.normalize('NFC') !== args.body.normalize('NFC')
          ) {
            return false
          }
          return true
        },
      })
      const updated = snapshot.snippets.find((s) => s.id === args.id)
      const list = updated ? [updated] : []

      const structured: AppViewPayload = {
        view: 'updated',
        title: `Updated snippet #${args.id}`,
        snippets: list,
        entities: snapshot.entities,
      }

      return {
        content: [
          {
            type: 'text',
            text: formatSnippetsMarkdown(`Updated #${args.id}`, list),
          },
        ],
        structuredContent: structured,
      }
    },
  )

  registerAppTool(
    server,
    'delete_snippet',
    {
      title: 'Delete Snippet',
      description:
        'Permanently delete a snippet by id. Only call when Charles explicitly asks.',
      inputSchema: z.object({
        id: z.number().int().positive(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true },
      _meta: { ui: { resourceUri: UI_RESOURCE_URI } },
    },
    async (args) => {
      await getBrainClient().call('delete-snippet', { id: args.id })
      return {
        content: [{ type: 'text', text: `Deleted snippet #${args.id}.` }],
      }
    },
  )

  return server
}

const startStdio = async () => {
  const server = createSecondBrainMcpServer()
  const transport = new StdioServerTransport()
  await server.connect(transport)
}

const startHttp = async (port: number) => {
  const validateHost = localhostHostValidation()
  const httpServer = createServer(async (req, res) => {
    if (!validateHost(req, res)) return
    const url = new URL(
      req.url ?? '/',
      `http://${req.headers.host ?? '127.0.0.1'}`,
    )
    if (url.pathname !== '/mcp') {
      res
        .writeHead(404, { 'content-type': 'text/plain' })
        .end('Not found. Use /mcp')
      return
    }
    const server = createSecondBrainMcpServer()
    const transport = new NodeStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    })
    res.on('close', () => {
      void transport.close()
      void server.close()
    })
    await server.connect(transport)
    await transport.handleRequest(req, res)
  })

  httpServer.listen(port, '127.0.0.1', () => {
    console.error(
      `Second Brain MCP (Streamable HTTP) listening on http://127.0.0.1:${port}/mcp`,
    )
  })
}

const main = async () => {
  const args = process.argv.slice(2)
  const httpIdx = args.indexOf('--http')

  const shutdown = () => {
    void closeBrainClient().finally(() => process.exit(0))
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)

  if (httpIdx !== -1) {
    const rawPort = Number(args[httpIdx + 1] ?? process.env.MCP_PORT ?? 3333)
    const port = Number.isInteger(rawPort) && rawPort > 0 ? rawPort : 3333
    await startHttp(port)
  } else {
    await startStdio()
  }
}

void main().catch((err) => {
  console.error('second-brain MCP fatal:', err)
  process.exit(1)
})
