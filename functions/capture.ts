import type { BasedFunctionClient } from '@based'
import {
  SNIPPET_KINDS,
  type EntityType,
  type SnippetKind,
} from '../packages/core/entities.js'
import type { BrainOp } from '../packages/core/oplog.js'
import { embedSnippetsInBackground } from './embeddings.js'
import {
  appendLocalOps,
  makeOpBase,
  resolveSyncDir,
  shortId,
} from './oplog-io.js'
import {
  findEntityId,
  resolveEntityId,
  type EntityRefInput,
} from './resolve-entities.js'

export type CaptureItem = {
  body: string
  kind?: SnippetKind
  people?: EntityRefInput[]
  projects?: EntityRefInput[]
  topics?: EntityRefInput[]
  requestId?: string
  uuid?: string
  capturedAt?: number | string
}

export type UnresolvedRef = { type: EntityType; ref: string }

export type CaptureResult = {
  id: number
  uuid: string
  duplicate: boolean
  unassigned: boolean
  unresolved: UnresolvedRef[]
}

const ENTITY_BUCKETS = [
  ['person', 'people'],
  ['project', 'projects'],
  ['topic', 'topics'],
] as const

const parseTimestamp = (
  value: number | string | null | undefined,
): number | undefined => {
  if (value === undefined || value === null || value === '') return undefined
  const ms = typeof value === 'number' ? value : Date.parse(value)
  if (!Number.isFinite(ms)) throw new Error(`Invalid timestamp: ${value}`)
  return ms
}

const describeRef = (ref: EntityRefInput): string =>
  typeof ref === 'number'
    ? `#${ref}`
    : typeof ref === 'string'
      ? ref
      : (ref.name ?? ref.slug ?? `#${ref.id}`)

const entityOps = async (
  based: BasedFunctionClient,
  ids: Record<EntityType, Set<number>>,
): Promise<{ ops: BrainOp[]; slugs: Map<string, string> }> => {
  const [people, projects, topics] = await Promise.all([
    ids.person.size > 0
      ? based.db
          .query('person', [...ids.person])
          .include('name', 'slug')
          .get()
      : [],
    ids.project.size > 0
      ? based.db
          .query('project', [...ids.project])
          .include('name', 'slug', 'scope', 'status')
          .get()
      : [],
    ids.topic.size > 0
      ? based.db
          .query('topic', [...ids.topic])
          .include('name', 'slug')
          .get()
      : [],
  ])
  const ops: BrainOp[] = []
  const slugs = new Map<string, string>()
  for (const n of people) {
    slugs.set(`person:${n.id}`, n.slug)
    ops.push({
      ...makeOpBase(),
      op: 'entity.upsert',
      entityType: 'person',
      slug: n.slug,
      name: n.name,
    })
  }
  for (const n of projects) {
    slugs.set(`project:${n.id}`, n.slug)
    ops.push({
      ...makeOpBase(),
      op: 'entity.upsert',
      entityType: 'project',
      slug: n.slug,
      name: n.name,
      scope: n.scope ?? 'work',
      status: n.status ?? 'active',
    })
  }
  for (const n of topics) {
    slugs.set(`topic:${n.id}`, n.slug)
    ops.push({
      ...makeOpBase(),
      op: 'entity.upsert',
      entityType: 'topic',
      slug: n.slug,
      name: n.name,
    })
  }
  return { ops, slugs }
}

export const captureSnippets = async (
  based: BasedFunctionClient,
  items: CaptureItem[],
  createMissing: boolean,
): Promise<CaptureResult[]> => {
  for (const item of items) {
    if (typeof item.body !== 'string' || item.body.trim().length === 0) {
      throw new Error('capture requires a non-empty body')
    }
    if (item.kind !== undefined && !SNIPPET_KINDS.includes(item.kind)) {
      throw new Error(`Invalid snippet kind: ${String(item.kind)}`)
    }
  }

  const requestIds = items.map((item) => item.requestId?.trim() || undefined)
  const existing = await Promise.all(
    requestIds.map((requestId) =>
      requestId
        ? based.db
            .query('snippet', { requestId })
            .include('id', 'uuid', 'unassigned')
            .get()
        : null,
    ),
  )

  const resolved = new Map<string, number | null>()
  for (const item of items) {
    for (const [type, key] of ENTITY_BUCKETS) {
      for (const ref of item[key] ?? []) {
        const cacheKey = JSON.stringify([type, ref])
        if (resolved.has(cacheKey)) continue
        resolved.set(
          cacheKey,
          createMissing
            ? await resolveEntityId(based, type, ref)
            : await findEntityId(based, type, ref),
        )
      }
    }
  }

  const results: CaptureResult[] = []
  const handles: Array<Promise<number> | null> = []
  const created: Array<{
    index: number
    body: string
    kind: SnippetKind
    createdAt: number
    links: Record<EntityType, number[]>
  }> = []
  const seenRequestIds = new Map<string, number>()
  const usedIds: Record<EntityType, Set<number>> = {
    person: new Set(),
    project: new Set(),
    topic: new Set(),
  }

  for (let index = 0; index < items.length; index++) {
    const item = items[index]!
    const requestId = requestIds[index]
    const links: Record<EntityType, number[]> = {
      person: [],
      project: [],
      topic: [],
    }
    const unresolved: UnresolvedRef[] = []
    for (const [type, key] of ENTITY_BUCKETS) {
      for (const ref of item[key] ?? []) {
        const id = resolved.get(JSON.stringify([type, ref]))
        if (id === null || id === undefined) {
          unresolved.push({ type, ref: describeRef(ref) })
        } else if (!links[type].includes(id)) {
          links[type].push(id)
        }
      }
    }

    const prior = existing[index]
    if (prior) {
      const unassigned = Boolean(prior.unassigned)
      results.push({
        id: prior.id,
        uuid: prior.uuid ?? '',
        duplicate: true,
        unassigned,
        // Once the user has placed the snippet, the retry's old labels are moot.
        unresolved: unassigned ? unresolved : [],
      })
      handles.push(null)
      continue
    }
    if (requestId && seenRequestIds.has(requestId)) {
      results.push({
        ...results[seenRequestIds.get(requestId)!]!,
        duplicate: true,
      })
      handles.push(null)
      continue
    }
    if (requestId) seenRequestIds.set(requestId, index)
    for (const [type] of ENTITY_BUCKETS) {
      for (const id of links[type]) usedIds[type].add(id)
    }

    const kind = item.kind ?? 'thought'
    const createdAt = parseTimestamp(item.capturedAt) ?? Date.now()
    const uuid = item.uuid?.trim() || requestId || shortId(6)
    const unassigned =
      links.person.length === 0 &&
      links.project.length === 0 &&
      links.topic.length === 0

    handles.push(
      based.db.create('snippet', {
        uuid,
        body: item.body,
        kind,
        status: 'open',
        unassigned,
        createdAt,
        ...(requestId !== undefined ? { requestId } : {}),
        ...(links.person.length > 0 ? { people: links.person } : {}),
        ...(links.project.length > 0 ? { projects: links.project } : {}),
        ...(links.topic.length > 0 ? { topics: links.topic } : {}),
      }),
    )
    results.push({ id: 0, uuid, duplicate: false, unassigned, unresolved })
    created.push({ index, body: item.body, kind, createdAt, links })
  }

  await based.db.drain()
  for (const entry of created) {
    results[entry.index]!.id = await handles[entry.index]!
  }
  for (let index = 0; index < results.length; index++) {
    const requestId = requestIds[index]
    const first = requestId ? seenRequestIds.get(requestId) : undefined
    if (first !== undefined && first !== index && !existing[index]) {
      results[index]!.id = results[first]!.id
    }
  }

  if (created.length > 0 && resolveSyncDir()) {
    const { ops, slugs } = await entityOps(based, usedIds)
    for (const entry of created) {
      const uuid = results[entry.index]!.uuid
      const tags: Array<[EntityType, string]> = []
      for (const [type] of ENTITY_BUCKETS) {
        for (const id of entry.links[type]) {
          tags.push([type, slugs.get(`${type}:${id}`)!])
        }
      }
      ops.push({
        ...makeOpBase(entry.createdAt),
        id: uuid,
        op: 'snippet.create',
        uuid,
        body: entry.body,
        kind: entry.kind,
        status: 'open',
        createdAt: entry.createdAt,
        ...(tags.length > 0 ? { tags } : {}),
      })
    }
    appendLocalOps(ops)
  }

  embedSnippetsInBackground(
    based,
    created.map((entry) => ({
      id: results[entry.index]!.id,
      body: entry.body,
    })),
  )
  return results
}
