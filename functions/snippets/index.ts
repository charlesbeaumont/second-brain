import type { BasedQueryFunction } from '@based'
import type { SnippetKind, ThreadStatus } from '../../packages/core/entities.js'

export type SnippetsPayload = {
  kind?: SnippetKind
  status?: ThreadStatus
  unassigned?: boolean
  personId?: number
  projectId?: number
  topicId?: number
  q?: string
  limit?: number
}

export default ((based, payload) => {
  const q = based.db
    .query('snippet')
    .include(
      'body',
      'kind',
      'status',
      'resolvedAt',
      'archivedAt',
      'unassigned',
      'createdAt',
      'updatedAt',
      'people.name',
      'people.slug',
      'projects.name',
      'projects.slug',
      'topics.name',
      'topics.slug',
    )

  if (payload?.kind) q.filter('kind', '=', payload.kind)
  if (payload?.status) q.filter('status', '=', payload.status)
  if (payload?.unassigned !== undefined)
    q.filter('unassigned', '=', payload.unassigned)
  if (payload?.personId !== undefined)
    q.filter('people', 'includes', payload.personId)
  if (payload?.projectId !== undefined)
    q.filter('projects', 'includes', payload.projectId)
  if (payload?.topicId !== undefined)
    q.filter('topics', 'includes', payload.topicId)

  const limit =
    payload?.limit && payload.limit > 0 ? Math.min(payload.limit, 2000) : 1000
  const search = payload?.q?.trim()
  if (search) {
    return q.search(search, 'body').range(0, limit)
  }

  return q.sort('id', 'desc').range(0, limit)
}) satisfies BasedQueryFunction<SnippetsPayload | undefined>
