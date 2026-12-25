import type { BasedFunction } from '@based'
import {
  ENTITY_TYPES,
  PROJECT_SCOPES,
  PROJECT_STATUSES,
  slugify,
  type EntityType,
  type ProjectScope,
  type ProjectStatus,
} from '../../packages/core/entities.js'
import { appendLocalOps, makeOpBase, resolveSyncDir } from '../oplog-io.js'

export type UpsertEntityPayload = {
  type: EntityType
  id?: number
  name: string
  slug?: string
  role?: string | null
  description?: string | null
  scope?: ProjectScope
  status?: ProjectStatus
  archived?: boolean
}

export default (async (based, payload) => {
  if (!payload || !ENTITY_TYPES.includes(payload.type)) {
    throw new Error(`Invalid entity type: ${String(payload?.type)}`)
  }

  const name = payload.name?.trim()
  if (!name) throw new Error('Entity name is required')

  const slug = slugify(payload.slug?.trim() || name)

  if (
    payload.type === 'project' &&
    payload.status &&
    !PROJECT_STATUSES.includes(payload.status)
  ) {
    throw new Error(`Invalid project status: ${String(payload.status)}`)
  }
  if (
    (payload.type === 'project' || payload.type === 'topic') &&
    payload.scope &&
    !PROJECT_SCOPES.includes(payload.scope)
  ) {
    throw new Error(`Invalid scope: ${String(payload.scope)}`)
  }

  const archivedAtPatch =
    payload.archived === true
      ? Date.now()
      : payload.archived === false
        ? 0
        : undefined

  if (payload.id !== undefined) {
    if (!Number.isInteger(payload.id) || payload.id <= 0) {
      throw new Error(`Invalid entity id: ${payload.id}`)
    }
    if (payload.type === 'person') {
      based.db.update('person', payload.id, {
        name,
        slug,
        ...(payload.role !== undefined ? { role: payload.role } : {}),
        ...(archivedAtPatch !== undefined
          ? { archivedAt: archivedAtPatch }
          : {}),
      })
    } else if (payload.type === 'project') {
      based.db.update('project', payload.id, {
        name,
        slug,
        ...(payload.description !== undefined
          ? { description: payload.description }
          : {}),
        ...(payload.scope !== undefined ? { scope: payload.scope } : {}),
        ...(payload.status !== undefined ? { status: payload.status } : {}),
        ...(archivedAtPatch !== undefined
          ? { archivedAt: archivedAtPatch }
          : {}),
      })
    } else {
      based.db.update('topic', payload.id, {
        name,
        slug,
        ...(payload.description !== undefined
          ? { description: payload.description }
          : {}),
        ...(payload.scope !== undefined ? { scope: payload.scope } : {}),
        ...(archivedAtPatch !== undefined
          ? { archivedAt: archivedAtPatch }
          : {}),
      })
    }
    await based.db.drain()
    if (resolveSyncDir()) {
      appendLocalOps([
        {
          ...makeOpBase(),
          op: 'entity.upsert',
          entityType: payload.type,
          slug,
          name,
          ...(payload.type === 'person' && payload.role !== undefined
            ? { role: payload.role }
            : {}),
          ...(payload.type !== 'person' && payload.description !== undefined
            ? { description: payload.description }
            : {}),
          ...((payload.type === 'project' || payload.type === 'topic') &&
          payload.scope !== undefined
            ? { scope: payload.scope }
            : {}),
          ...(payload.type === 'project' && payload.status !== undefined
            ? { status: payload.status }
            : {}),
          ...(archivedAtPatch !== undefined
            ? { archivedAt: archivedAtPatch > 0 ? archivedAtPatch : null }
            : {}),
        },
      ])
    }
    return { id: payload.id, type: payload.type, slug }
  }

  const handle =
    payload.type === 'person'
      ? based.db.upsert(
          'person',
          { slug },
          {
            name,
            slug,
            ...(payload.role ? { role: payload.role } : {}),
            ...(archivedAtPatch !== undefined
              ? { archivedAt: archivedAtPatch }
              : {}),
          },
        )
      : payload.type === 'project'
        ? based.db.upsert(
            'project',
            { slug },
            {
              name,
              slug,
              ...(payload.description
                ? { description: payload.description }
                : {}),
              ...(payload.scope ? { scope: payload.scope } : {}),
              ...(payload.status ? { status: payload.status } : {}),
              ...(archivedAtPatch !== undefined
                ? { archivedAt: archivedAtPatch }
                : {}),
            },
          )
        : based.db.upsert(
            'topic',
            { slug },
            {
              name,
              slug,
              ...(payload.description
                ? { description: payload.description }
                : {}),
              ...(payload.scope ? { scope: payload.scope } : {}),
              ...(archivedAtPatch !== undefined
                ? { archivedAt: archivedAtPatch }
                : {}),
            },
          )

  await based.db.drain()
  const id = await handle
  if (resolveSyncDir()) {
    appendLocalOps([
      {
        ...makeOpBase(),
        op: 'entity.upsert',
        entityType: payload.type,
        slug,
        name,
        ...(payload.type === 'person' && payload.role
          ? { role: payload.role }
          : {}),
        ...(payload.type !== 'person' && payload.description
          ? { description: payload.description }
          : {}),
        ...((payload.type === 'project' || payload.type === 'topic') &&
        payload.scope
          ? { scope: payload.scope }
          : {}),
        ...(payload.type === 'project' && payload.status
          ? { status: payload.status }
          : {}),
        ...(archivedAtPatch !== undefined
          ? { archivedAt: archivedAtPatch > 0 ? archivedAtPatch : null }
          : {}),
      },
    ])
  }
  return { id, type: payload.type, slug }
}) satisfies BasedFunction<UpsertEntityPayload>
