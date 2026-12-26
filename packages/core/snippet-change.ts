import type { EntityTag, SnippetView } from './brain-view.js'
import {
  ENTITY_FIELD_MAP,
  type EntityType,
  type SnippetKind,
  type ThreadStatus,
} from './entities.js'

export type TagRef = { type: EntityType; id?: number; name?: string }

export type SnippetChange = {
  body?: string
  kind?: SnippetKind
  status?: ThreadStatus
  archived?: boolean
  add?: TagRef
  remove?: TagRef
  move?: { from: TagRef; to: TagRef }
}

// A label created by name carries a temporary negative id until the server
// answers, so the name is the fallback identity
const findTag = (snippet: SnippetView, ref: TagRef): EntityTag | undefined => {
  const list = snippet[ENTITY_FIELD_MAP[ref.type]]
  const name = ref.name?.trim().toLowerCase()
  const match =
    list.find((e) => ref.id !== undefined && e.id === ref.id) ??
    list.find((e) => e.name.toLowerCase() === name)
  return match && { ...match, type: ref.type }
}

export const applyChange = (
  snippet: SnippetView,
  change: SnippetChange,
  now: number,
): Partial<SnippetView> => {
  const patch: Partial<SnippetView> = {}
  if (change.body !== undefined) patch.body = change.body
  if (change.kind !== undefined) {
    patch.kind = change.kind
    if (change.kind !== 'thread') {
      patch.status = 'open'
      patch.resolvedAt = null
    }
  }
  if (change.status !== undefined) {
    patch.status = change.status
    patch.resolvedAt = change.status === 'resolved' ? now : null
  }
  if (change.archived !== undefined) {
    patch.archivedAt = change.archived ? now : null
  }

  const removals = [change.remove, change.move?.from].filter((r) => !!r)
  const additions = [change.add, change.move?.to].filter((r) => !!r)
  if (removals.length === 0 && additions.length === 0) return patch

  const next = {
    people: [...snippet.people],
    projects: [...snippet.projects],
    topics: [...snippet.topics],
  }
  for (const ref of removals) {
    const tag = findTag(snippet, ref)
    const key = ENTITY_FIELD_MAP[ref.type]
    if (tag) next[key] = next[key].filter((e) => e.id !== tag.id)
  }
  for (const ref of additions) {
    if (findTag({ ...snippet, ...next }, ref)) continue
    const name = ref.name ?? 'New'
    next[ENTITY_FIELD_MAP[ref.type]].push({
      id: ref.id ?? -now,
      name,
      slug: name.toLowerCase(),
    })
  }
  return {
    ...patch,
    ...next,
    unassigned:
      next.people.length + next.projects.length + next.topics.length === 0,
  }
}

export const invertChange = (
  snippet: SnippetView,
  change: SnippetChange,
): SnippetChange | null => {
  const inverse: SnippetChange = {}
  if (change.body !== undefined && change.body !== snippet.body) {
    inverse.body = snippet.body
  }
  if (change.kind !== undefined && change.kind !== snippet.kind) {
    inverse.kind = snippet.kind
    if (snippet.kind === 'thread') inverse.status = snippet.status
  }
  if (change.status !== undefined && change.status !== snippet.status) {
    inverse.status = snippet.status
  }
  if (
    change.archived !== undefined &&
    change.archived !== Boolean(snippet.archivedAt)
  ) {
    inverse.archived = !change.archived
  }
  if (change.add && !findTag(snippet, change.add)) inverse.remove = change.add
  if (change.remove) {
    const tag = findTag(snippet, change.remove)
    if (tag) inverse.add = tag
  }
  if (change.move) {
    const from = findTag(snippet, change.move.from)
    const hadTarget = Boolean(findTag(snippet, change.move.to))
    if (from && hadTarget) inverse.add = from
    else if (from) inverse.move = { from: change.move.to, to: from }
  }
  return Object.keys(inverse).length > 0 ? inverse : null
}

export const describeChange = (change: SnippetChange): string => {
  if (change.archived !== undefined) {
    return change.archived ? 'Archived' : 'Restored'
  }
  if (change.kind) return `Changed to ${change.kind}`
  if (change.status) {
    return change.status === 'resolved' ? 'Resolved' : 'Reopened'
  }
  if (change.move) return 'Label moved'
  if (change.add) return 'Label added'
  if (change.remove) return 'Label removed'
  return 'Edited'
}

const toWireTag = ({ type, id, name }: TagRef) =>
  id !== undefined && id > 0 ? { type, id } : { type, name }

export const toUpdatePayload = (id: number, change: SnippetChange) => ({
  ...change,
  id,
  ...(change.add ? { add: toWireTag(change.add) } : {}),
  ...(change.remove ? { remove: toWireTag(change.remove) } : {}),
  ...(change.move
    ? {
        move: {
          from: toWireTag(change.move.from),
          to: toWireTag(change.move.to),
        },
      }
    : {}),
})
