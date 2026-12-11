export const ENTITY_TYPES = ['person', 'project', 'topic'] as const
export type EntityType = (typeof ENTITY_TYPES)[number]

export const SNIPPET_KINDS = ['thought', 'decision', 'thread'] as const
export type SnippetKind = (typeof SNIPPET_KINDS)[number]

export const THREAD_STATUSES = ['open', 'resolved'] as const
export type ThreadStatus = (typeof THREAD_STATUSES)[number]

export const PROJECT_STATUSES = ['active', 'paused', 'done'] as const
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]

export const PROJECT_SCOPES = ['work', 'personal'] as const
export type ProjectScope = (typeof PROJECT_SCOPES)[number]

export const ENTITY_FIELD_MAP = {
  person: 'people',
  project: 'projects',
  topic: 'topics',
} as const satisfies Record<EntityType, string>

export type EntityField = (typeof ENTITY_FIELD_MAP)[EntityType]

export const slugify = (input: string): string => {
  const slug = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (!slug) throw new Error(`Cannot derive slug from "${input}"`)
  return slug
}
