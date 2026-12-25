import type { BasedQueryFunction } from '@based'

export default ((based) =>
  based.query({
    people: based.db
      .query('person')
      .include('name', 'slug', 'role', 'archivedAt', 'updatedAt', (s) =>
        s('snippets').count(),
      )
      .sort('name', 'asc')
      .range(0, 500),
    projects: based.db
      .query('project')
      .include(
        'name',
        'slug',
        'scope',
        'status',
        'description',
        'archivedAt',
        'updatedAt',
        (s) => s('snippets').count(),
      )
      .sort('name', 'asc')
      .range(0, 500),
    topics: based.db
      .query('topic')
      .include(
        'name',
        'slug',
        'scope',
        'description',
        'archivedAt',
        'updatedAt',
        (s) => s('snippets').count(),
      )
      .sort('name', 'asc')
      .range(0, 500),
    embeddedCount: based.db
      .query('snippet')
      .filter('hasEmbedding', '=', true)
      .count(),
  })) satisfies BasedQueryFunction
