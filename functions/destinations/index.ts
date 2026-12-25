import type { BasedFunction } from '@based'
import type { EntityType, ProjectScope } from '../../packages/core/entities.js'

export type DestinationsPayload = {
  includeDone?: boolean
}

export type DestinationRow = {
  id: number
  type: EntityType
  scope?: ProjectScope
  slug: string
  name: string
  updatedAt?: number
}

export default (async (based, payload) => {
  const projectQuery = based.db
    .query('project')
    .include('name', 'slug', 'scope', 'status', 'archivedAt', 'updatedAt')
    .range(0, 500)

  if (!payload?.includeDone) {
    projectQuery.filter('status', '!=', 'done')
  }

  const { people, projects, topics } = await based
    .query({
      people: based.db
        .query('person')
        .include('name', 'slug', 'archivedAt', 'updatedAt')
        .range(0, 500),
      projects: projectQuery,
      topics: based.db
        .query('topic')
        .include('name', 'slug', 'scope', 'archivedAt', 'updatedAt')
        .range(0, 500),
    })
    .get()

  const rows: DestinationRow[] = []

  for (const person of people) {
    if (person.archivedAt) continue
    rows.push({
      id: person.id,
      type: 'person',
      slug: person.slug,
      name: person.name,
      updatedAt: person.updatedAt,
    })
  }
  for (const project of projects) {
    if (project.archivedAt) continue
    rows.push({
      id: project.id,
      type: 'project',
      scope: (project.scope ?? 'work') as ProjectScope,
      slug: project.slug,
      name: project.name,
      updatedAt: project.updatedAt,
    })
  }
  for (const topic of topics) {
    if (topic.archivedAt) continue
    rows.push({
      id: topic.id,
      type: 'topic',
      scope: (topic.scope ?? 'work') as ProjectScope,
      slug: topic.slug,
      name: topic.name,
      updatedAt: topic.updatedAt,
    })
  }

  rows.sort((a, b) => a.name.localeCompare(b.name))
  return { destinations: rows }
}) satisfies BasedFunction<DestinationsPayload | undefined>
