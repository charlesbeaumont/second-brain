import type {
  EntityType,
  ProjectScope,
  ProjectStatus,
  SnippetKind,
  ThreadStatus,
} from './entities.js'

export const CLUSTER_MODES = [
  'inbox',
  'date',
  'person',
  'project',
  'topic',
  'thread',
  'logbook',
] as const

export type ClusterMode = (typeof CLUSTER_MODES)[number]

export type EntityTag = {
  id: number
  type: EntityType
  name: string
  slug: string
}

export type EntitySummary = EntityTag & {
  count: number
  role?: string | null
  description?: string | null
  scope?: ProjectScope | null
  status?: ProjectStatus | null
  archivedAt?: number | null
  updatedAt?: number | null
}

export type SnippetView = {
  id: number
  body: string
  kind: SnippetKind
  status: ThreadStatus
  resolvedAt?: number | null
  archivedAt?: number | null
  unassigned: boolean
  createdAt?: number | null
  updatedAt?: number | null
  people: Array<{ id: number; name: string; slug: string }>
  projects: Array<{ id: number; name: string; slug: string }>
  topics: Array<{ id: number; name: string; slug: string }>
}

export type ClusterGroup = {
  key: string
  label: string
  subtitle?: string
  entityType?: EntityType
  entityId?: number
  items: SnippetView[]
}

export type DirectoryItem = EntitySummary & {
  openThreadCount: number
  latestAt: number
}

export const DAY_MS = 86_400_000

const normalize = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()

export const getSnippetTags = (snippet: SnippetView): EntityTag[] => {
  const tags: EntityTag[] = []
  for (const p of snippet.people)
    tags.push({ id: p.id, type: 'person', name: p.name, slug: p.slug })
  for (const p of snippet.projects) {
    tags.push({ id: p.id, type: 'project', name: p.name, slug: p.slug })
  }
  for (const t of snippet.topics)
    tags.push({ id: t.id, type: 'topic', name: t.name, slug: t.slug })
  return tags
}

export const hasTag = (
  snippet: SnippetView,
  target: { type: EntityType; id: number },
): boolean => {
  if (target.type === 'person')
    return snippet.people.some((e) => e.id === target.id)
  if (target.type === 'project')
    return snippet.projects.some((e) => e.id === target.id)
  return snippet.topics.some((e) => e.id === target.id)
}

export const startOfLocalDay = (ts: number): number => {
  const d = new Date(ts)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

export const formatDay = (
  ts: number | null | undefined,
  now: number,
): string => {
  if (!ts) return ''
  const d = new Date(ts)
  const daysAgo = Math.round(
    (startOfLocalDay(now) - startOfLocalDay(ts)) / DAY_MS,
  )
  if (daysAgo === 0) return 'Today'
  if (daysAgo === 1) return 'Yesterday'
  if (daysAgo > 1 && daysAgo < 7) {
    return d.toLocaleDateString('en-US', { weekday: 'long' })
  }
  const base = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return d.getFullYear() === new Date(now).getFullYear()
    ? base
    : `${base} '${String(d.getFullYear()).slice(-2)}`
}

// Monday-start local calendar week
export const startOfLocalWeek = (ts: number): number => {
  const d = new Date(ts)
  const day = d.getDay()
  const diffToMonday = day === 0 ? 6 : day - 1
  return new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate() - diffToMonday,
  ).getTime()
}

const formatMonthDay = (ts: number, includeYear: boolean): string =>
  new Date(ts).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' } : {}),
  })

export const weekBucket = (
  ts: number | null | undefined,
  now: number,
): { key: string; label: string; subtitle?: string } => {
  if (!ts) return { key: 'undated', label: 'Undated' }
  const currentWeekStart = startOfLocalWeek(now)
  const itemWeekStart = startOfLocalWeek(ts)
  const itemWeekEnd = itemWeekStart + 6 * DAY_MS
  const diffWeeks = Math.round(
    (currentWeekStart - itemWeekStart) / (7 * DAY_MS),
  )
  const sameYear =
    new Date(itemWeekStart).getFullYear() === new Date(now).getFullYear()
  const rangeText = `${formatMonthDay(itemWeekStart, false)} – ${formatMonthDay(itemWeekEnd, !sameYear)}`

  if (diffWeeks <= 0) {
    return {
      key: `week:${itemWeekStart}`,
      label: 'This week',
      subtitle: rangeText,
    }
  }
  if (diffWeeks === 1) {
    return {
      key: `week:${itemWeekStart}`,
      label: 'Last week',
      subtitle: rangeText,
    }
  }
  return {
    key: `week:${itemWeekStart}`,
    label: `Week of ${formatMonthDay(itemWeekStart, !sameYear)}`,
    subtitle: rangeText,
  }
}

export type ParsedSearch = {
  textQuery: string
  tagQuery: string
  isTagActive: boolean
}

export const parseSearchInput = (raw: string): ParsedSearch => {
  const match = raw.match(/(?:^|\s)#(.*)$/)
  if (!match) {
    return { textQuery: raw.trim(), tagQuery: '', isTagActive: false }
  }
  const idx = match.index ?? 0
  const textQuery = raw.slice(0, idx).trim()
  return { textQuery, tagQuery: (match[1] ?? '').trim(), isTagActive: true }
}

export const stripTrailingTagToken = (raw: string): string => {
  const match = raw.match(/(?:^|\s)#(.*)$/)
  if (!match) return raw
  const idx = match.index ?? 0
  return raw.slice(0, idx).trim()
}

export const rankEntities = <
  T extends { name: string; slug: string; type: EntityType },
>(
  entities: T[],
  rawQuery: string,
): T[] => {
  const q = normalize(rawQuery)
  if (!q) return entities

  const scored: Array<{ item: T; score: number }> = []
  for (const item of entities) {
    const name = normalize(item.name)
    const slug = normalize(item.slug)
    const type = item.type

    let score = 0
    if (name === q || slug === q) score = 120
    else if (name.startsWith(q) || slug.startsWith(q)) score = 100
    else if (type === q) score = 90
    else if (name.split(/[\s\-_/]+/).some((w) => w.startsWith(q))) score = 80
    else if (type.startsWith(q)) score = 70
    else if (name.includes(q) || slug.includes(q)) score = 50

    if (score > 0) scored.push({ item, score })
  }

  scored.sort(
    (a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name),
  )
  return scored.map((entry) => entry.item)
}

export type FilterState = {
  clusterMode: ClusterMode
  searchQuery: string
  pinnedTags: EntityTag[]
  selectedEntity: EntityTag | null
  retainedIds?: ReadonlySet<number>
}

const matchesTextOrTags = (snippet: SnippetView, q: string): boolean => {
  if (normalize(snippet.body).includes(q)) return true
  if (snippet.kind.startsWith(q)) return true
  if (q === 'inbox' && snippet.unassigned) return true
  for (const tag of getSnippetTags(snippet)) {
    if (normalize(tag.name).includes(q) || normalize(tag.slug).includes(q))
      return true
  }
  return false
}

export const filterSnippets = (
  snippets: SnippetView[],
  state: FilterState,
): SnippetView[] => {
  const q = normalize(state.searchQuery)

  const out: SnippetView[] = []
  for (const snippet of snippets) {
    const isArchived = Boolean(snippet.archivedAt)
    if (state.clusterMode === 'logbook') {
      if (!isArchived) continue
    } else if (isArchived) {
      continue
    }
    if (state.selectedEntity && !hasTag(snippet, state.selectedEntity)) continue
    let allPinnedMatch = true
    for (const tag of state.pinnedTags) {
      if (!hasTag(snippet, tag)) {
        allPinnedMatch = false
        break
      }
    }
    if (!allPinnedMatch) continue
    if (state.clusterMode === 'thread') {
      const isOpenThread =
        snippet.kind === 'thread' && snippet.status === 'open'
      if (!isOpenThread && !state.retainedIds?.has(snippet.id)) continue
    }
    if (
      state.clusterMode === 'inbox' &&
      !snippet.unassigned &&
      !state.retainedIds?.has(snippet.id)
    ) {
      continue
    }
    if (q && !matchesTextOrTags(snippet, q)) continue
    out.push(snippet)
  }
  return out
}

export const sortClusterItems = (
  items: SnippetView[],
  prioritizeOpenThreads: boolean,
  pinnedThreadStatus?: ReadonlyMap<number, ThreadStatus>,
): SnippetView[] =>
  [...items].sort((a, b) => {
    if (prioritizeOpenThreads) {
      const aStatus = pinnedThreadStatus?.get(a.id) ?? a.status
      const bStatus = pinnedThreadStatus?.get(b.id) ?? b.status
      const aOpen = a.kind === 'thread' && aStatus === 'open' ? 1 : 0
      const bOpen = b.kind === 'thread' && bStatus === 'open' ? 1 : 0
      if (aOpen !== bOpen) return bOpen - aOpen
    }
    return (b.createdAt ?? 0) - (a.createdAt ?? 0) || b.id - a.id
  })

export const sliceDateWindow = (
  snippets: SnippetView[],
  daysVisible: number,
  now: number,
): {
  visible: SnippetView[]
  remainingCount: number
  nextDaysStep: number
} => {
  const sorted = sortClusterItems(snippets, false)
  const todayStart = startOfLocalDay(now)
  const cutoffMs = todayStart - (daysVisible - 1) * DAY_MS

  const visible: SnippetView[] = []
  let nextOlderTs: number | null = null

  for (const snippet of sorted) {
    const ts = snippet.createdAt ?? now
    if (ts >= cutoffMs) {
      visible.push(snippet)
    } else if (nextOlderTs === null) {
      nextOlderTs = ts
    }
  }

  const remainingCount = sorted.length - visible.length
  const stepDays = 60
  let nextDaysStep = daysVisible + stepDays
  if (nextOlderTs !== null) {
    const daysAgo = Math.max(
      0,
      Math.floor((todayStart - startOfLocalDay(nextOlderTs)) / DAY_MS),
    )
    if (daysAgo >= nextDaysStep) {
      const stepsNeeded = Math.ceil((daysAgo - daysVisible + 1) / stepDays)
      nextDaysStep = daysVisible + stepsNeeded * stepDays
    }
  }

  return { visible, remainingCount, nextDaysStep }
}

const entityRefsForMode = (
  snippet: SnippetView,
  mode: 'person' | 'project' | 'topic',
): Array<{ id: number; name: string; slug: string }> => {
  if (mode === 'person') return snippet.people
  if (mode === 'project') return snippet.projects
  return snippet.topics
}

export const buildEntityDirectory = (
  allEntities: EntitySummary[],
  snippets: SnippetView[],
  type: EntityType,
  rawQuery = '',
): DirectoryItem[] => {
  const openThreadsByEntity = new Map<number, number>()
  const latestByEntity = new Map<number, number>()
  const countByEntity = new Map<number, number>()

  for (const snippet of snippets) {
    if (snippet.archivedAt) continue
    const refs = entityRefsForMode(snippet, type)
    const ts = snippet.createdAt ?? 0
    const isOpenThread = snippet.kind === 'thread' && snippet.status === 'open'
    for (const ref of refs) {
      countByEntity.set(ref.id, (countByEntity.get(ref.id) ?? 0) + 1)
      if (isOpenThread) {
        openThreadsByEntity.set(
          ref.id,
          (openThreadsByEntity.get(ref.id) ?? 0) + 1,
        )
      }
      if (ts > (latestByEntity.get(ref.id) ?? 0)) latestByEntity.set(ref.id, ts)
    }
  }

  const typedEntities = allEntities.filter((e) => e.type === type)
  const q = normalize(rawQuery)
  const ranked = q
    ? rankEntities(typedEntities, rawQuery).filter(
        (e) => normalize(e.name).includes(q) || normalize(e.slug).includes(q),
      )
    : typedEntities

  const items: DirectoryItem[] = ranked.map((entity) => ({
    ...entity,
    count: countByEntity.get(entity.id) ?? entity.count,
    openThreadCount: openThreadsByEntity.get(entity.id) ?? 0,
    latestAt: latestByEntity.get(entity.id) ?? 0,
  }))

  if (!rawQuery.trim()) {
    const scopeRank = (item: DirectoryItem): number =>
      type === 'project' || type === 'topic'
        ? (item.scope ?? 'work') === 'personal'
          ? 1
          : 0
        : 0
    items.sort(
      (a, b) =>
        (a.archivedAt ? 1 : 0) - (b.archivedAt ? 1 : 0) ||
        (a.archivedAt ? 0 : scopeRank(a) - scopeRank(b)) ||
        b.latestAt - a.latestAt ||
        b.count - a.count ||
        a.name.localeCompare(b.name),
    )
  } else {
    items.sort((a, b) => (a.archivedAt ? 1 : 0) - (b.archivedAt ? 1 : 0))
  }

  return items
}

export const clusterSnippets = (
  snippets: SnippetView[],
  mode: ClusterMode,
  now: number,
  pinnedThreadStatus?: ReadonlyMap<number, ThreadStatus>,
  retainedIds?: ReadonlySet<number>,
): ClusterGroup[] => {
  if (mode === 'logbook') {
    const items = [...snippets]
      .filter((s) => Boolean(s.archivedAt))
      .sort(
        (a, b) =>
          (b.archivedAt ?? b.createdAt ?? 0) -
            (a.archivedAt ?? a.createdAt ?? 0) || b.id - a.id,
      )
    return items.length > 0 ? [{ key: 'logbook', label: 'Logbook', items }] : []
  }

  if (mode === 'inbox') {
    const items = sortClusterItems(
      snippets.filter((s) => s.unassigned || retainedIds?.has(s.id)),
      false,
    )
    return items.length > 0 ? [{ key: 'inbox', label: 'Inbox', items }] : []
  }

  if (mode === 'date') {
    const map = new Map<string, ClusterGroup>()
    for (const snippet of sortClusterItems(snippets, false)) {
      const bucket = weekBucket(snippet.createdAt, now)
      const existing = map.get(bucket.key)
      if (existing) existing.items.push(snippet)
      else {
        map.set(bucket.key, {
          key: bucket.key,
          label: bucket.label,
          subtitle: bucket.subtitle,
          items: [snippet],
        })
      }
    }
    return [...map.values()]
  }

  if (mode === 'thread') {
    const open = sortClusterItems(
      snippets.filter(
        (s) =>
          (s.kind === 'thread' && s.status === 'open') ||
          retainedIds?.has(s.id),
      ),
      false,
    )
    return open.length > 0
      ? [{ key: 'thread:open', label: 'Active threads', items: open }]
      : []
  }

  const byEntity = new Map<
    number,
    { id: number; name: string; slug: string; items: SnippetView[] }
  >()
  const unassignedForMode: SnippetView[] = []

  for (const snippet of snippets) {
    const refs = entityRefsForMode(snippet, mode)
    if (refs.length === 0) {
      unassignedForMode.push(snippet)
      continue
    }
    for (const ref of refs) {
      const bucket = byEntity.get(ref.id)
      if (bucket) bucket.items.push(snippet)
      else
        byEntity.set(ref.id, {
          id: ref.id,
          name: ref.name,
          slug: ref.slug,
          items: [snippet],
        })
    }
  }

  const entityGroups: ClusterGroup[] = []
  for (const entry of byEntity.values()) {
    entityGroups.push({
      key: `${mode}:${entry.id}`,
      label: entry.name,
      entityType: mode,
      entityId: entry.id,
      items: sortClusterItems(entry.items, true, pinnedThreadStatus),
    })
  }

  entityGroups.sort((a, b) => {
    const aOpen = a.items.filter(
      (s) => s.kind === 'thread' && s.status === 'open',
    ).length
    const bOpen = b.items.filter(
      (s) => s.kind === 'thread' && s.status === 'open',
    ).length
    if (aOpen !== bOpen) return bOpen - aOpen
    return b.items.length - a.items.length || a.label.localeCompare(b.label)
  })

  if (unassignedForMode.length > 0) {
    entityGroups.push({
      key: `${mode}:unassigned`,
      label: `No ${mode}`,
      items: sortClusterItems(unassignedForMode, false),
    })
  }

  return entityGroups
}
