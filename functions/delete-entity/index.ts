import type { BasedFunction } from '@based'
import { ENTITY_TYPES, type EntityType } from '../../packages/core/entities.js'
import type { BrainOp } from '../../packages/core/oplog.js'
import { appendLocalOps, makeOpBase, resolveSyncDir } from '../oplog-io.js'

export type DeleteEntityMode = 'detach' | 'archive-exclusive'

export type DeleteEntityPayload = {
  type: EntityType
  id: number
  mode?: DeleteEntityMode
}

export default (async (based, payload) => {
  if (!payload || !ENTITY_TYPES.includes(payload.type)) {
    throw new Error(`Invalid entity type: ${String(payload?.type)}`)
  }
  if (!Number.isInteger(payload.id) || payload.id <= 0) {
    throw new Error(`Invalid entity id: ${payload.id}`)
  }
  const mode: DeleteEntityMode = payload.mode ?? 'detach'
  if (mode !== 'detach' && mode !== 'archive-exclusive') {
    throw new Error(`Invalid delete mode: ${String(mode)}`)
  }

  const entity = await based.db
    .query(payload.type, payload.id)
    .include(
      'id',
      'slug',
      'snippets.id',
      'snippets.uuid',
      'snippets.archivedAt',
      'snippets.people.id',
      'snippets.projects.id',
      'snippets.topics.id',
    )
    .get()

  if (!entity) throw new Error(`${payload.type} not found: ${payload.id}`)

  const linkedSnippets = entity.snippets ?? []
  based.db.delete(payload.type, payload.id)

  const archiveTs = Date.now()
  const archivedUuids: string[] = []
  let archivedCount = 0

  for (const snippet of linkedSnippets) {
    const remaining =
      (payload.type === 'person'
        ? snippet.people.filter((p: { id: number }) => p.id !== payload.id)
            .length
        : snippet.people.length) +
      (payload.type === 'project'
        ? snippet.projects.filter((p: { id: number }) => p.id !== payload.id)
            .length
        : snippet.projects.length) +
      (payload.type === 'topic'
        ? snippet.topics.filter((t: { id: number }) => t.id !== payload.id)
            .length
        : snippet.topics.length)

    if (remaining === 0) {
      if (mode === 'archive-exclusive' && !snippet.archivedAt) {
        based.db.update('snippet', snippet.id, {
          unassigned: true,
          archivedAt: archiveTs,
        })
        archivedCount += 1
        if (snippet.uuid) archivedUuids.push(snippet.uuid)
      } else {
        based.db.update('snippet', snippet.id, { unassigned: true })
      }
    }
  }

  await based.db.drain()
  if (resolveSyncDir()) {
    const ops: BrainOp[] = [
      {
        ...makeOpBase(),
        op: 'entity.delete',
        entityType: payload.type,
        slug: entity.slug,
      },
    ]
    for (const uuid of archivedUuids) {
      ops.push({
        ...makeOpBase(archiveTs),
        op: 'snippet.archive',
        uuid,
        archivedAt: archiveTs,
      })
    }
    appendLocalOps(ops)
  }
  return {
    deleted: true,
    type: payload.type,
    id: payload.id,
    mode,
    archivedCount,
  }
}) satisfies BasedFunction<DeleteEntityPayload>
