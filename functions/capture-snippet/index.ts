import type { BasedFunction } from '@based'
import {
  SNIPPET_KINDS,
  type EntityType,
  type SnippetKind,
} from '../../packages/core/entities.js'
import type { BrainOp } from '../../packages/core/oplog.js'
import { embedSnippetInBackground } from '../embeddings.js'
import {
  appendLocalOps,
  makeOpBase,
  resolveSyncDir,
  shortId,
} from '../oplog-io.js'
import {
  resolveEntityList,
  type DestinationInput,
  type EntityRefInput,
} from '../resolve-entities.js'

export type CaptureSnippetPayload = {
  body: string
  kind?: SnippetKind
  people?: EntityRefInput[]
  projects?: EntityRefInput[]
  topics?: EntityRefInput[]
  destinations?: DestinationInput[]
  requestId?: string
  uuid?: string
  capturedAt?: number | string
}

const parseTimestamp = (
  value: number | string | null | undefined,
): number | undefined => {
  if (value === undefined || value === null || value === '') return undefined
  const ms = typeof value === 'number' ? value : Date.parse(value)
  if (!Number.isFinite(ms)) throw new Error(`Invalid timestamp: ${value}`)
  return ms
}

export default (async (based, payload) => {
  if (
    !payload ||
    typeof payload.body !== 'string' ||
    payload.body.trim().length === 0
  ) {
    throw new Error('capture-snippet requires a non-empty body')
  }

  const kind: SnippetKind = payload.kind ?? 'thought'
  if (!SNIPPET_KINDS.includes(kind)) {
    throw new Error(`Invalid snippet kind: ${String(kind)}`)
  }

  const requestId = payload.requestId?.trim() || undefined
  if (requestId) {
    const existing = await based.db
      .query('snippet', { requestId })
      .include('id')
      .get()
    if (existing) return { id: existing.id, duplicate: true }
  }

  const uuid = payload.uuid?.trim() || requestId || shortId(6)

  const personRefs: EntityRefInput[] = [...(payload.people ?? [])]
  const projectRefs: EntityRefInput[] = [...(payload.projects ?? [])]
  const topicRefs: EntityRefInput[] = [...(payload.topics ?? [])]

  if (payload.destinations) {
    for (const dest of payload.destinations) {
      if (dest.type === 'person') personRefs.push(dest)
      else if (dest.type === 'project') projectRefs.push(dest)
      else if (dest.type === 'topic') topicRefs.push(dest)
      else throw new Error(`Invalid destination type: ${String(dest.type)}`)
    }
  }

  const [people, projects, topics] = await Promise.all([
    resolveEntityList(based, 'person', personRefs),
    resolveEntityList(based, 'project', projectRefs),
    resolveEntityList(based, 'topic', topicRefs),
  ])

  const unassigned =
    people.length === 0 && projects.length === 0 && topics.length === 0
  const createdAt = parseTimestamp(payload.capturedAt) ?? Date.now()

  const handle = based.db.create('snippet', {
    uuid,
    body: payload.body,
    kind,
    status: 'open',
    unassigned,
    createdAt,
    ...(requestId !== undefined ? { requestId } : {}),
    ...(people.length > 0 ? { people } : {}),
    ...(projects.length > 0 ? { projects } : {}),
    ...(topics.length > 0 ? { topics } : {}),
  })

  await based.db.drain()
  const id = await handle

  if (resolveSyncDir()) {
    const [pNodes, prNodes, tNodes] = await Promise.all([
      people.length > 0
        ? based.db.query('person', people).include('name', 'slug').get()
        : [],
      projects.length > 0
        ? based.db
            .query('project', projects)
            .include('name', 'slug', 'scope', 'status')
            .get()
        : [],
      topics.length > 0
        ? based.db.query('topic', topics).include('name', 'slug').get()
        : [],
    ])
    const ops: BrainOp[] = []
    const tags: Array<[EntityType, string]> = []
    for (const n of pNodes) {
      tags.push(['person', n.slug])
      ops.push({
        ...makeOpBase(),
        op: 'entity.upsert',
        entityType: 'person',
        slug: n.slug,
        name: n.name,
      })
    }
    for (const n of prNodes) {
      tags.push(['project', n.slug])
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
    for (const n of tNodes) {
      tags.push(['topic', n.slug])
      ops.push({
        ...makeOpBase(),
        op: 'entity.upsert',
        entityType: 'topic',
        slug: n.slug,
        name: n.name,
      })
    }
    ops.push({
      ...makeOpBase(createdAt),
      id: uuid,
      op: 'snippet.create',
      uuid,
      body: payload.body,
      kind,
      status: 'open',
      createdAt,
      ...(tags.length > 0 ? { tags } : {}),
    })
    appendLocalOps(ops)
  }

  embedSnippetInBackground(based, id, payload.body)
  return { id, uuid, duplicate: false, unassigned }
}) satisfies BasedFunction<CaptureSnippetPayload>
