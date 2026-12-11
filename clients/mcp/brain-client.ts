import { based as createRawClient } from '@based/sdk/client'
import type { BasedClient } from '@based'
import type {
  EntitySummary,
  SnippetView,
} from '../../packages/core/brain-view.js'
import type {
  EntityType,
  ProjectScope,
  ProjectStatus,
  SnippetKind,
  ThreadStatus,
} from '../../packages/core/entities.js'

export type BrainSnapshot = {
  snippets: SnippetView[]
  entities: EntitySummary[]
  embeddedCount: number
}

export type AppViewPayload = {
  view: 'search' | 'context' | 'captured' | 'entities' | 'updated'
  title: string
  subtitle?: string
  query?: string
  focusEntity?: {
    id: number
    type: EntityType
    name: string
    slug: string
  } | null
  snippets: SnippetView[]
  entities: EntitySummary[]
  semanticScores?: Record<number, number>
  summary?: string
}

const DEFAULT_URL = 'ws://127.0.0.1:1234'

let cachedClient: BasedClient | null = null

export const getBrainClient = (): BasedClient => {
  if (!cachedClient) {
    const url = process.env.SECOND_BRAIN_URL?.trim() || DEFAULT_URL
    cachedClient = createRawClient({
      url,
      silent: true,
    }) as unknown as BasedClient
  }
  return cachedClient
}

export const closeBrainClient = async (): Promise<void> => {
  if (!cachedClient) return
  const client = cachedClient
  cachedClient = null
  await client.destroy()
}

export const fetchBrainSnapshot = async (opts?: {
  expectSnippetIds?: number[]
  expectSnippetMatch?: (
    rows: Array<{
      id: number
      body: string
      kind: string | null
      status: string | null
    }>,
  ) => boolean
  expectEntities?: Array<{ type: EntityType; id: number }>
}): Promise<BrainSnapshot> => {
  const client = getBrainClient()
  const snippetsQuery = client.query(
    'snippets',
    { limit: 1000 },
    { clearCacheOnUnsubscribe: true },
  )
  const entitiesQuery = client.query('entities', undefined, {
    clearCacheOnUnsubscribe: true,
  })

  const [rawSnippets, rawEntities] = await Promise.all([
    opts?.expectSnippetMatch
      ? snippetsQuery.getWhen(
          (rows) => Array.isArray(rows) && opts.expectSnippetMatch!(rows),
          {
            timeout: 4000,
          },
        )
      : opts?.expectSnippetIds && opts.expectSnippetIds.length > 0
        ? snippetsQuery.getWhen(
            (rows) =>
              Array.isArray(rows) &&
              opts.expectSnippetIds!.every((id) =>
                rows.some((r) => r.id === id),
              ),
            { timeout: 4000 },
          )
        : snippetsQuery.get(),
    opts?.expectEntities && opts.expectEntities.length > 0
      ? entitiesQuery.getWhen(
          (res) =>
            Boolean(res) &&
            opts.expectEntities!.every((target) => {
              const list =
                target.type === 'person'
                  ? res.people
                  : target.type === 'project'
                    ? res.projects
                    : res.topics
              return list.some((e) => e.id === target.id)
            }),
          { timeout: 4000 },
        )
      : entitiesQuery.get(),
  ])

  const snippets: SnippetView[] = rawSnippets.map((s) => ({
    id: s.id,
    body: s.body,
    kind: (s.kind ?? 'thought') as SnippetKind,
    status: (s.status ?? 'open') as ThreadStatus,
    resolvedAt: s.resolvedAt ?? null,
    unassigned: Boolean(s.unassigned),
    createdAt: s.createdAt ?? null,
    updatedAt: s.updatedAt ?? null,
    people: s.people,
    projects: s.projects,
    topics: s.topics,
  }))

  const entities: EntitySummary[] = []
  for (const p of rawEntities.people) {
    entities.push({
      id: p.id,
      type: 'person',
      name: p.name,
      slug: p.slug,
      role: p.role,
      updatedAt: p.updatedAt,
      count: p.snippets.count,
    })
  }
  for (const p of rawEntities.projects) {
    entities.push({
      id: p.id,
      type: 'project',
      name: p.name,
      slug: p.slug,
      scope: (p.scope ?? 'work') as ProjectScope,
      status: (p.status ?? 'active') as ProjectStatus,
      description: p.description,
      updatedAt: p.updatedAt,
      count: p.snippets.count,
    })
  }
  for (const t of rawEntities.topics) {
    entities.push({
      id: t.id,
      type: 'topic',
      name: t.name,
      slug: t.slug,
      description: t.description,
      updatedAt: t.updatedAt,
      count: t.snippets.count,
    })
  }

  return {
    snippets,
    entities,
    embeddedCount: rawEntities.embeddedCount?.count ?? 0,
  }
}

export const formatSnippetsMarkdown = (
  title: string,
  snippets: SnippetView[],
  semanticScores?: Record<number, number>,
): string => {
  const lines: string[] = [
    '[Note for assistant: these results are already displayed to the user in the inline Second Brain widget. Do NOT repeat or re-list the snippets in your reply — briefly synthesize or directly answer the question.]',
    '',
    `## ${title} (${snippets.length})`,
    '',
  ]
  if (snippets.length === 0) {
    lines.push('_No matching snippets._')
    return lines.join('\n')
  }

  for (const s of snippets) {
    const marker =
      s.kind === 'thread'
        ? s.status === 'resolved'
          ? '○'
          : '●'
        : s.kind === 'decision'
          ? '◆'
          : '·'
    const tags: string[] = []
    if (s.kind === 'thread')
      tags.push(s.status === 'resolved' ? 'resolved' : 'thread')
    if (s.kind === 'decision') tags.push('decision')
    for (const p of s.people) tags.push(p.name)
    for (const p of s.projects) tags.push(p.name)
    for (const t of s.topics) tags.push(t.name)
    if (s.unassigned) tags.push('inbox')
    const score = semanticScores?.[s.id]
    if (typeof score === 'number')
      tags.push(`${Math.round(score * 100)}% match`)
    const dateStr = s.createdAt
      ? new Date(s.createdAt).toISOString().slice(0, 10)
      : ''
    const tagSuffix = tags.length > 0 ? ` _[${tags.join(' · ')}]_` : ''
    const datePrefix = dateStr ? `(${dateStr}) ` : ''
    lines.push(
      `- ${marker} [#${s.id}] ${datePrefix}${s.body.replace(/\n+/g, ' / ')}${tagSuffix}`,
    )
  }

  return lines.join('\n')
}
