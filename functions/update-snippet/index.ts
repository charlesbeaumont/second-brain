import { randomUUID } from 'node:crypto'
import type { BasedFunction } from '@based'
import {
  SNIPPET_KINDS,
  THREAD_STATUSES,
  type EntityType,
  type SnippetKind,
  type ThreadStatus,
} from '../../packages/core/entities.js'
import type { BrainOp } from '../../packages/core/oplog.js'
import { embedSnippetsInBackground } from '../embeddings.js'
import { appendLocalOps, makeOpBase, resolveSyncDir } from '../oplog-io.js'
import {
  resolveEntityId,
  resolveEntityList,
  type DestinationInput,
  type EntityRefInput,
} from '../resolve-entities.js'

export type UpdateSnippetPayload = {
  id: number
  body?: string
  kind?: SnippetKind
  status?: ThreadStatus
  archived?: boolean
  people?: EntityRefInput[]
  projects?: EntityRefInput[]
  topics?: EntityRefInput[]
  add?: DestinationInput
  remove?: DestinationInput
  move?: {
    from: DestinationInput
    to: DestinationInput
  }
}

const bucketKey = (type: EntityType): 'people' | 'projects' | 'topics' => {
  if (type === 'person') return 'people'
  if (type === 'project') return 'projects'
  return 'topics'
}

export default (async (based, payload) => {
  if (!payload || !Number.isInteger(payload.id) || payload.id <= 0) {
    throw new Error('update-snippet requires a valid snippet id')
  }

  const current = await based.db
    .query('snippet', payload.id)
    .include(
      'uuid',
      'requestId',
      'kind',
      'status',
      'unassigned',
      'people.id',
      'people.slug',
      'projects.id',
      'projects.slug',
      'topics.id',
      'topics.slug',
    )
    .get()

  if (!current) throw new Error(`Snippet not found: ${payload.id}`)

  const nextKind: SnippetKind = payload.kind ?? current.kind ?? 'thought'
  if (!SNIPPET_KINDS.includes(nextKind)) {
    throw new Error(`Invalid snippet kind: ${String(nextKind)}`)
  }

  if (
    payload.status !== undefined &&
    !THREAD_STATUSES.includes(payload.status)
  ) {
    throw new Error(`Invalid thread status: ${String(payload.status)}`)
  }

  const patch: Record<string, unknown> = {}
  const uuid = current.uuid?.trim() || current.requestId?.trim() || randomUUID()
  if (!current.uuid) patch.uuid = uuid

  if (payload.body !== undefined) {
    if (typeof payload.body !== 'string' || payload.body.trim().length === 0) {
      throw new Error('Snippet body cannot be empty')
    }
    patch.body = payload.body
    patch.hasEmbedding = false
  }

  if (payload.kind !== undefined) patch.kind = nextKind

  let resolvedAt: number | null | undefined
  if (nextKind !== 'thread') {
    if (payload.kind !== undefined) {
      patch.status = 'open'
      patch.resolvedAt = null
      resolvedAt = null
    }
  } else if (payload.status !== undefined) {
    resolvedAt = payload.status === 'resolved' ? Date.now() : null
    patch.status = payload.status
    patch.resolvedAt = resolvedAt
  }

  let archivedAt: number | null | undefined
  if (payload.archived !== undefined) {
    archivedAt = payload.archived ? Date.now() : null
    patch.archivedAt = archivedAt
  }

  const replacingLists =
    payload.people !== undefined ||
    payload.projects !== undefined ||
    payload.topics !== undefined

  let checkUnassignedAfterDrain = false
  const addedRefs: Array<{ type: EntityType; id: number }> = []
  const removedRefs: Array<{ type: EntityType; id: number }> = []

  if (replacingLists) {
    const links = {
      people:
        payload.people !== undefined
          ? await resolveEntityList(based, 'person', payload.people)
          : current.people.map((node: { id: number }) => node.id),
      projects:
        payload.projects !== undefined
          ? await resolveEntityList(based, 'project', payload.projects)
          : current.projects.map((node: { id: number }) => node.id),
      topics:
        payload.topics !== undefined
          ? await resolveEntityList(based, 'topic', payload.topics)
          : current.topics.map((node: { id: number }) => node.id),
    }

    if (payload.remove) {
      const removeId = await resolveEntityId(
        based,
        payload.remove.type,
        payload.remove,
      )
      const key = bucketKey(payload.remove.type)
      links[key] = links[key].filter((id) => id !== removeId)
    }
    if (payload.add) {
      const addId = await resolveEntityId(based, payload.add.type, payload.add)
      const key = bucketKey(payload.add.type)
      if (!links[key].includes(addId)) links[key].push(addId)
    }
    if (payload.move) {
      const [fromId, toId] = await Promise.all([
        resolveEntityId(based, payload.move.from.type, payload.move.from),
        resolveEntityId(based, payload.move.to.type, payload.move.to),
      ])
      const fromKey = bucketKey(payload.move.from.type)
      const toKey = bucketKey(payload.move.to.type)
      links[fromKey] = links[fromKey].filter((id) => id !== fromId)
      if (!links[toKey].includes(toId)) links[toKey].push(toId)
    }

    const diffList = (
      type: EntityType,
      before: Array<{ id: number }>,
      after: number[],
    ) => {
      const beforeSet = new Set(before.map((n) => n.id))
      const afterSet = new Set(after)
      for (const id of after)
        if (!beforeSet.has(id)) addedRefs.push({ type, id })
      for (const id of beforeSet)
        if (!afterSet.has(id)) removedRefs.push({ type, id })
    }
    diffList('person', current.people, links.people)
    diffList('project', current.projects, links.projects)
    diffList('topic', current.topics, links.topics)

    patch.people = links.people
    patch.projects = links.projects
    patch.topics = links.topics
    patch.unassigned =
      links.people.length === 0 &&
      links.projects.length === 0 &&
      links.topics.length === 0
  } else {
    // Use atomic Based reference ops ({ add } / { delete }) so rapid
    // concurrent checklist toggles never overwrite each other.
    if (payload.add) {
      const addId = await resolveEntityId(based, payload.add.type, payload.add)
      patch[bucketKey(payload.add.type)] = { add: [addId] }
      patch.unassigned = false
      addedRefs.push({ type: payload.add.type, id: addId })
    }
    if (payload.remove) {
      const removeId = await resolveEntityId(
        based,
        payload.remove.type,
        payload.remove,
      )
      const key = bucketKey(payload.remove.type)
      const existingOp = patch[key] as
        | { add?: number[]; delete?: number[] }
        | undefined
      patch[key] = existingOp
        ? { ...existingOp, delete: [removeId] }
        : { delete: [removeId] }
      checkUnassignedAfterDrain = true
      removedRefs.push({ type: payload.remove.type, id: removeId })
    }
    if (payload.move) {
      const [fromId, toId] = await Promise.all([
        resolveEntityId(based, payload.move.from.type, payload.move.from),
        resolveEntityId(based, payload.move.to.type, payload.move.to),
      ])
      const fromKey = bucketKey(payload.move.from.type)
      const toKey = bucketKey(payload.move.to.type)
      if (fromKey === toKey) {
        patch[fromKey] = { delete: [fromId], add: [toId] }
      } else {
        patch[fromKey] = { delete: [fromId] }
        patch[toKey] = { add: [toId] }
      }
      patch.unassigned = false
      removedRefs.push({ type: payload.move.from.type, id: fromId })
      addedRefs.push({ type: payload.move.to.type, id: toId })
    }
  }

  if (Object.keys(patch).length > 0) {
    based.db.update('snippet', payload.id, patch)
    await based.db.drain()
  }

  let unassigned = Boolean(patch.unassigned ?? current.unassigned)

  if (checkUnassignedAfterDrain) {
    const after = await based.db
      .query('snippet', payload.id)
      .include('people.id', 'projects.id', 'topics.id')
      .get()
    if (after) {
      unassigned =
        after.people.length === 0 &&
        after.projects.length === 0 &&
        after.topics.length === 0
      based.db.update('snippet', payload.id, { unassigned })
      await based.db.drain()
    }
  }

  if (resolveSyncDir()) {
    const ops: BrainOp[] = []
    if (payload.body !== undefined) {
      ops.push({
        ...makeOpBase(),
        op: 'snippet.setBody',
        uuid,
        body: payload.body,
      })
    }
    if (payload.kind !== undefined) {
      ops.push({ ...makeOpBase(), op: 'snippet.setKind', uuid, kind: nextKind })
    }
    if (nextKind === 'thread' && payload.status !== undefined) {
      ops.push({
        ...makeOpBase(),
        op: 'snippet.setStatus',
        uuid,
        status: payload.status,
        resolvedAt: resolvedAt ?? null,
      })
    }
    if (payload.archived === true) {
      ops.push({
        ...makeOpBase(archivedAt ?? Date.now()),
        op: 'snippet.archive',
        uuid,
        archivedAt: archivedAt ?? Date.now(),
      })
    } else if (payload.archived === false) {
      ops.push({
        ...makeOpBase(),
        op: 'snippet.unarchive',
        uuid,
      })
    }
    for (const ref of addedRefs) {
      const node = await based.db
        .query(ref.type, ref.id)
        .include('name', 'slug')
        .get()
      if (node) {
        ops.push({
          ...makeOpBase(),
          op: 'entity.upsert',
          entityType: ref.type,
          slug: node.slug,
          name: node.name,
        })
        ops.push({
          ...makeOpBase(),
          op: 'snippet.addTag',
          uuid,
          entityType: ref.type,
          slug: node.slug,
        })
      }
    }
    for (const ref of removedRefs) {
      const fromCurrent =
        ref.type === 'person'
          ? current.people.find((n: { id: number }) => n.id === ref.id)?.slug
          : ref.type === 'project'
            ? current.projects.find((n: { id: number }) => n.id === ref.id)
                ?.slug
            : current.topics.find((n: { id: number }) => n.id === ref.id)?.slug
      const slug =
        fromCurrent ||
        (await based.db.query(ref.type, ref.id).include('slug').get())?.slug
      if (slug) {
        ops.push({
          ...makeOpBase(),
          op: 'snippet.removeTag',
          uuid,
          entityType: ref.type,
          slug,
        })
      }
    }
    appendLocalOps(ops)
  }

  if (payload.body !== undefined) {
    embedSnippetsInBackground(based, [{ id: payload.id, body: payload.body }])
  }

  return { id: payload.id, unassigned }
}) satisfies BasedFunction<UpdateSnippetPayload>
