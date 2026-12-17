import {
  slugify,
  type EntityType,
  type ProjectScope,
  type ProjectStatus,
  type SnippetKind,
  type ThreadStatus,
} from './entities.js'

type BaseOp = {
  id: string
  ts: number
  dev: string
}

export type EntityUpsertOp = BaseOp & {
  op: 'entity.upsert'
  entityType: EntityType
  slug: string
  name: string
  role?: string | null
  description?: string | null
  scope?: ProjectScope
  status?: ProjectStatus
  archivedAt?: number | null
}

export type EntityDeleteOp = BaseOp & {
  op: 'entity.delete'
  entityType: EntityType
  slug: string
}

export type SnippetCreateOp = BaseOp & {
  op: 'snippet.create'
  uuid: string
  body: string
  kind: SnippetKind
  status?: ThreadStatus
  resolvedAt?: number | null
  archivedAt?: number | null
  createdAt: number
  tags?: Array<[EntityType, string]>
}

export type SnippetSetBodyOp = BaseOp & {
  op: 'snippet.setBody'
  uuid: string
  body: string
}

export type SnippetSetKindOp = BaseOp & {
  op: 'snippet.setKind'
  uuid: string
  kind: SnippetKind
}

export type SnippetSetStatusOp = BaseOp & {
  op: 'snippet.setStatus'
  uuid: string
  status: ThreadStatus
  resolvedAt?: number | null
}

export type SnippetAddTagOp = BaseOp & {
  op: 'snippet.addTag'
  uuid: string
  entityType: EntityType
  slug: string
}

export type SnippetRemoveTagOp = BaseOp & {
  op: 'snippet.removeTag'
  uuid: string
  entityType: EntityType
  slug: string
}

export type SnippetDeleteOp = BaseOp & {
  op: 'snippet.delete'
  uuid: string
}

export type SnippetArchiveOp = BaseOp & {
  op: 'snippet.archive'
  uuid: string
  archivedAt?: number | null
}

export type SnippetUnarchiveOp = BaseOp & {
  op: 'snippet.unarchive'
  uuid: string
}

export type PrefSetOp = BaseOp & {
  op: 'pref.set'
  key: string
  value: unknown
}

export type BrainOp =
  | EntityUpsertOp
  | EntityDeleteOp
  | SnippetCreateOp
  | SnippetSetBodyOp
  | SnippetSetKindOp
  | SnippetSetStatusOp
  | SnippetAddTagOp
  | SnippetRemoveTagOp
  | SnippetArchiveOp
  | SnippetUnarchiveOp
  | SnippetDeleteOp
  | PrefSetOp

type Stamp = readonly [number, string, string]

const isNewer = (candidate: Stamp, current: Stamp | undefined): boolean => {
  if (!current) return true
  if (candidate[0] !== current[0]) return candidate[0] > current[0]
  if (candidate[1] !== current[1]) return candidate[1] > current[1]
  return candidate[2] > current[2]
}

const opStamp = (op: BrainOp): Stamp => [op.ts, op.dev, op.id]

const compareOps = (a: BrainOp, b: BrainOp): number => {
  if (a.ts !== b.ts) return a.ts - b.ts
  if (a.dev !== b.dev) return a.dev < b.dev ? -1 : 1
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

export type MaterializedEntity = {
  type: EntityType
  slug: string
  name: string
  role: string | null
  description: string | null
  scope: ProjectScope
  status: ProjectStatus
  archivedAt: number | null
  deleted: boolean
}

export type MaterializedSnippet = {
  uuid: string
  body: string
  kind: SnippetKind
  status: ThreadStatus
  resolvedAt: number | null
  archivedAt: number | null
  createdAt: number
  tags: Array<[EntityType, string]>
  deleted: boolean
}

export type MaterializedBrain = {
  entities: MaterializedEntity[]
  snippets: MaterializedSnippet[]
  prefs: Record<string, unknown>
  opCount: number
}

type EntityAcc = {
  type: EntityType
  slug: string
  name: string
  nameStamp?: Stamp
  role: string | null
  roleStamp?: Stamp
  description: string | null
  descriptionStamp?: Stamp
  scope: ProjectScope
  scopeStamp?: Stamp
  status: ProjectStatus
  statusStamp?: Stamp
  archivedAt: number | null
  archiveStamp?: Stamp
  aliveStamp?: Stamp
  deletedStamp?: Stamp
}

type SnippetAcc = {
  uuid: string
  body: string
  bodyStamp?: Stamp
  kind: SnippetKind
  kindStamp?: Stamp
  status: ThreadStatus
  resolvedAt: number | null
  statusStamp?: Stamp
  archivedAt: number | null
  archiveStamp?: Stamp
  createdAt: number
  createdStamp?: Stamp
  tags: Map<
    string,
    { type: EntityType; slug: string; present: boolean; stamp: Stamp }
  >
  deletedStamp?: Stamp
}

const entityKey = (type: EntityType, slug: string): string => `${type}:${slug}`

export const reduceOps = (rawOps: BrainOp[]): MaterializedBrain => {
  const seenIds = new Set<string>()
  const uniqueOps: BrainOp[] = []
  for (const op of rawOps) {
    if (!op || typeof op.id !== 'string' || seenIds.has(op.id)) continue
    seenIds.add(op.id)
    uniqueOps.push(op)
  }
  uniqueOps.sort(compareOps)

  const entityMap = new Map<string, EntityAcc>()
  const snippetMap = new Map<string, SnippetAcc>()
  const prefMap = new Map<string, { value: unknown; stamp: Stamp }>()

  const ensureEntity = (
    type: EntityType,
    rawSlug: string,
    fallbackName?: string,
  ): EntityAcc => {
    const slug = slugify(rawSlug)
    const key = entityKey(type, slug)
    let acc = entityMap.get(key)
    if (!acc) {
      acc = {
        type,
        slug,
        name: fallbackName?.trim() || slug,
        role: null,
        description: null,
        scope: 'work',
        status: 'active',
        archivedAt: null,
      }
      entityMap.set(key, acc)
    }
    return acc
  }

  const ensureSnippet = (
    uuid: string,
    fallbackCreatedAt: number,
  ): SnippetAcc => {
    let acc = snippetMap.get(uuid)
    if (!acc) {
      acc = {
        uuid,
        body: '',
        kind: 'thought',
        status: 'open',
        resolvedAt: null,
        archivedAt: null,
        createdAt: fallbackCreatedAt,
        tags: new Map(),
      }
      snippetMap.set(uuid, acc)
    }
    return acc
  }

  for (const op of uniqueOps) {
    const stamp = opStamp(op)

    if (op.op === 'entity.upsert') {
      const acc = ensureEntity(op.entityType, op.slug, op.name)
      if (isNewer(stamp, acc.aliveStamp)) acc.aliveStamp = stamp
      if (op.name.trim() && isNewer(stamp, acc.nameStamp)) {
        acc.name = op.name.trim()
        acc.nameStamp = stamp
      }
      if (op.role !== undefined && isNewer(stamp, acc.roleStamp)) {
        acc.role = op.role
        acc.roleStamp = stamp
      }
      if (
        op.description !== undefined &&
        isNewer(stamp, acc.descriptionStamp)
      ) {
        acc.description = op.description
        acc.descriptionStamp = stamp
      }
      if (op.scope !== undefined && isNewer(stamp, acc.scopeStamp)) {
        acc.scope = op.scope
        acc.scopeStamp = stamp
      }
      if (op.status !== undefined && isNewer(stamp, acc.statusStamp)) {
        acc.status = op.status
        acc.statusStamp = stamp
      }
      if (op.archivedAt !== undefined && isNewer(stamp, acc.archiveStamp)) {
        acc.archivedAt =
          op.archivedAt && op.archivedAt > 0 ? op.archivedAt : null
        acc.archiveStamp = stamp
      }
      continue
    }

    if (op.op === 'entity.delete') {
      const acc = ensureEntity(op.entityType, op.slug)
      if (isNewer(stamp, acc.deletedStamp)) acc.deletedStamp = stamp
      continue
    }

    if (op.op === 'snippet.create') {
      const acc = ensureSnippet(op.uuid, op.createdAt)
      if (!acc.createdStamp || op.createdAt < acc.createdAt) {
        acc.createdAt = op.createdAt
        acc.createdStamp = stamp
      }
      if (isNewer(stamp, acc.bodyStamp)) {
        acc.body = op.body
        acc.bodyStamp = stamp
      }
      if (isNewer(stamp, acc.kindStamp)) {
        acc.kind = op.kind
        acc.kindStamp = stamp
      }
      if (op.status !== undefined && isNewer(stamp, acc.statusStamp)) {
        acc.status = op.status
        acc.resolvedAt =
          op.status === 'resolved' ? (op.resolvedAt ?? op.ts) : null
        acc.statusStamp = stamp
      }
      if (op.archivedAt && isNewer(stamp, acc.archiveStamp)) {
        acc.archivedAt = op.archivedAt
        acc.archiveStamp = stamp
      }
      if (op.tags) {
        for (const [eType, eSlug] of op.tags) {
          const normalized = slugify(eSlug)
          ensureEntity(eType, normalized)
          const key = entityKey(eType, normalized)
          const prev = acc.tags.get(key)
          if (!prev || isNewer(stamp, prev.stamp)) {
            acc.tags.set(key, {
              type: eType,
              slug: normalized,
              present: true,
              stamp,
            })
          }
        }
      }
      continue
    }

    if (op.op === 'snippet.setBody') {
      const acc = ensureSnippet(op.uuid, op.ts)
      if (isNewer(stamp, acc.bodyStamp)) {
        acc.body = op.body
        acc.bodyStamp = stamp
      }
      continue
    }

    if (op.op === 'snippet.setKind') {
      const acc = ensureSnippet(op.uuid, op.ts)
      if (isNewer(stamp, acc.kindStamp)) {
        acc.kind = op.kind
        acc.kindStamp = stamp
        if (op.kind !== 'thread' && isNewer(stamp, acc.statusStamp)) {
          acc.status = 'open'
          acc.resolvedAt = null
          acc.statusStamp = stamp
        }
      }
      continue
    }

    if (op.op === 'snippet.setStatus') {
      const acc = ensureSnippet(op.uuid, op.ts)
      if (isNewer(stamp, acc.statusStamp)) {
        acc.status = op.status
        acc.resolvedAt =
          op.status === 'resolved' ? (op.resolvedAt ?? op.ts) : null
        acc.statusStamp = stamp
      }
      continue
    }

    if (op.op === 'snippet.addTag') {
      const acc = ensureSnippet(op.uuid, op.ts)
      const normalized = slugify(op.slug)
      ensureEntity(op.entityType, normalized)
      const key = entityKey(op.entityType, normalized)
      const prev = acc.tags.get(key)
      if (!prev || isNewer(stamp, prev.stamp)) {
        acc.tags.set(key, {
          type: op.entityType,
          slug: normalized,
          present: true,
          stamp,
        })
      }
      continue
    }

    if (op.op === 'snippet.removeTag') {
      const acc = ensureSnippet(op.uuid, op.ts)
      const normalized = slugify(op.slug)
      const key = entityKey(op.entityType, normalized)
      const prev = acc.tags.get(key)
      if (!prev || isNewer(stamp, prev.stamp)) {
        acc.tags.set(key, {
          type: op.entityType,
          slug: normalized,
          present: false,
          stamp,
        })
      }
      continue
    }

    if (op.op === 'snippet.archive') {
      const acc = ensureSnippet(op.uuid, op.ts)
      if (isNewer(stamp, acc.archiveStamp)) {
        acc.archivedAt = op.archivedAt ?? op.ts
        acc.archiveStamp = stamp
      }
      continue
    }

    if (op.op === 'snippet.unarchive') {
      const acc = ensureSnippet(op.uuid, op.ts)
      if (isNewer(stamp, acc.archiveStamp)) {
        acc.archivedAt = null
        acc.archiveStamp = stamp
      }
      continue
    }

    if (op.op === 'snippet.delete') {
      const acc = ensureSnippet(op.uuid, op.ts)
      if (isNewer(stamp, acc.deletedStamp)) acc.deletedStamp = stamp
      continue
    }

    if (op.op === 'pref.set') {
      const prev = prefMap.get(op.key)
      if (!prev || isNewer(stamp, prev.stamp)) {
        prefMap.set(op.key, { value: op.value, stamp })
      }
    }
  }

  const deletedEntityKeys = new Set<string>()
  const entities: MaterializedEntity[] = []
  for (const acc of entityMap.values()) {
    const deleted = Boolean(
      acc.deletedStamp &&
      (!acc.aliveStamp || isNewer(acc.deletedStamp, acc.aliveStamp)),
    )
    if (deleted) deletedEntityKeys.add(entityKey(acc.type, acc.slug))
    entities.push({
      type: acc.type,
      slug: acc.slug,
      name: acc.name,
      role: acc.role,
      description: acc.description,
      scope: acc.scope,
      status: acc.status,
      archivedAt: acc.archivedAt,
      deleted,
    })
  }

  const snippets: MaterializedSnippet[] = []
  for (const acc of snippetMap.values()) {
    const deleted = Boolean(acc.deletedStamp)
    const activeTags: Array<[EntityType, string]> = []
    for (const [key, entry] of acc.tags.entries()) {
      if (entry.present && !deletedEntityKeys.has(key)) {
        activeTags.push([entry.type, entry.slug])
      }
    }
    activeTags.sort((a, b) =>
      a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0]),
    )

    if (!deleted && !acc.body.trim()) continue
    snippets.push({
      uuid: acc.uuid,
      body: acc.body,
      kind: acc.kind,
      status: acc.kind === 'thread' ? acc.status : 'open',
      resolvedAt:
        acc.kind === 'thread' && acc.status === 'resolved'
          ? acc.resolvedAt
          : null,
      archivedAt: acc.archivedAt,
      createdAt: acc.createdAt,
      tags: activeTags,
      deleted,
    })
  }

  const prefs: Record<string, unknown> = {}
  for (const [k, entry] of prefMap.entries()) prefs[k] = entry.value

  return { entities, snippets, prefs, opCount: uniqueOps.length }
}

/** Materializes a minimal snapshot op list that reduces to the identical live state. */
export const compactBrainStateToOps = (
  state: MaterializedBrain,
  baseTs: number,
  dev: string,
): BrainOp[] => {
  const out: BrainOp[] = []
  let seq = 0
  const nextId = (prefix: string) =>
    `${prefix}-${baseTs.toString(36)}-${(seq++).toString(36)}`

  for (const entity of state.entities) {
    if (entity.deleted) continue
    out.push({
      id: nextId('ce'),
      ts: baseTs,
      dev,
      op: 'entity.upsert',
      entityType: entity.type,
      slug: entity.slug,
      name: entity.name,
      ...(entity.role !== null ? { role: entity.role } : {}),
      ...(entity.description !== null
        ? { description: entity.description }
        : {}),
      ...(entity.type === 'project' || entity.type === 'topic'
        ? { scope: entity.scope }
        : {}),
      ...(entity.type === 'project' ? { status: entity.status } : {}),
      ...(entity.archivedAt ? { archivedAt: entity.archivedAt } : {}),
    })
  }

  for (const snippet of state.snippets) {
    if (snippet.deleted) continue
    out.push({
      id: nextId('cs'),
      ts: baseTs,
      dev,
      op: 'snippet.create',
      uuid: snippet.uuid,
      body: snippet.body,
      kind: snippet.kind,
      status: snippet.status,
      ...(snippet.resolvedAt ? { resolvedAt: snippet.resolvedAt } : {}),
      ...(snippet.archivedAt ? { archivedAt: snippet.archivedAt } : {}),
      createdAt: snippet.createdAt,
      ...(snippet.tags.length > 0 ? { tags: snippet.tags } : {}),
    })
  }

  for (const [key, value] of Object.entries(state.prefs)) {
    out.push({
      id: nextId('cp'),
      ts: baseTs,
      dev,
      op: 'pref.set',
      key,
      value,
    })
  }

  return out
}

const ENTITY_TO_CODE: Record<EntityType, string> = {
  person: 'p',
  project: 'j',
  topic: 't',
}

const CODE_TO_ENTITY: Record<string, EntityType> = {
  p: 'person',
  j: 'project',
  t: 'topic',
}

const KIND_TO_CODE: Record<SnippetKind, string> = {
  thought: 't',
  decision: 'd',
  thread: 'r',
}

const CODE_TO_KIND: Record<string, SnippetKind> = {
  t: 'thought',
  d: 'decision',
  r: 'thread',
}

const encodeTag = (type: EntityType, slug: string): string =>
  `${ENTITY_TO_CODE[type]}:${slug}`

const decodeTag = (raw: string): [EntityType, string] | null => {
  const sep = raw.indexOf(':')
  if (sep !== 1) return null
  const type = CODE_TO_ENTITY[raw[0]!]
  const slug = raw.slice(2)
  return type && slug ? [type, slug] : null
}

export const deviceIdFromFilename = (filename: string): string =>
  filename.replace(/\.jsonl$/i, '').replace(/-\d{4}-\d{2}$/, '') || 'unknown'

/** Compact keyed JSONL v2 serializer (omits `dev`, defaults, and redundant `i`/`c`). */
export const serializeOp = (op: BrainOp): string => {
  switch (op.op) {
    case 'entity.upsert': {
      const out: Record<string, unknown> = {
        o: 'eu',
        t: op.ts,
        i: op.id,
        e: ENTITY_TO_CODE[op.entityType],
        l: op.slug,
        n: op.name,
      }
      if (op.role !== undefined && op.role !== null && op.role !== '')
        out.ro = op.role
      if (
        op.description !== undefined &&
        op.description !== null &&
        op.description !== ''
      ) {
        out.d = op.description
      }
      if (op.scope) out.sc = op.scope
      if (op.status && op.status !== 'active') out.st = op.status
      if (op.archivedAt !== undefined) out.ar = op.archivedAt ?? 0
      return JSON.stringify(out)
    }

    case 'entity.delete':
      return JSON.stringify({
        o: 'ed',
        t: op.ts,
        i: op.id,
        e: ENTITY_TO_CODE[op.entityType],
        l: op.slug,
      })

    case 'snippet.create': {
      const out: Record<string, unknown> = {
        o: 'sc',
        t: op.ts,
        ...(op.id !== op.uuid ? { i: op.id } : {}),
        u: op.uuid,
        b: op.body,
      }
      if (op.kind !== 'thought') out.k = KIND_TO_CODE[op.kind]
      if (op.status === 'resolved') {
        out.s = 'x'
        if (op.resolvedAt && op.resolvedAt !== op.ts) out.ra = op.resolvedAt
      }
      if (op.archivedAt) out.ar = op.archivedAt
      if (op.createdAt !== op.ts) out.c = op.createdAt
      if (op.tags && op.tags.length > 0) {
        out.g = op.tags.map(([type, slug]) => encodeTag(type, slug))
      }
      return JSON.stringify(out)
    }

    case 'snippet.setBody':
      return JSON.stringify({
        o: 'sb',
        t: op.ts,
        i: op.id,
        u: op.uuid,
        b: op.body,
      })

    case 'snippet.setKind':
      return JSON.stringify({
        o: 'sk',
        t: op.ts,
        i: op.id,
        u: op.uuid,
        k: KIND_TO_CODE[op.kind],
      })

    case 'snippet.setStatus': {
      const out: Record<string, unknown> = {
        o: 'ss',
        t: op.ts,
        i: op.id,
        u: op.uuid,
        s: op.status === 'resolved' ? 'x' : 'o',
      }
      if (
        op.status === 'resolved' &&
        op.resolvedAt &&
        op.resolvedAt !== op.ts
      ) {
        out.ra = op.resolvedAt
      }
      return JSON.stringify(out)
    }

    case 'snippet.addTag':
      return JSON.stringify({
        o: 'st',
        t: op.ts,
        i: op.id,
        u: op.uuid,
        g: encodeTag(op.entityType, op.slug),
      })

    case 'snippet.removeTag':
      return JSON.stringify({
        o: 'sr',
        t: op.ts,
        i: op.id,
        u: op.uuid,
        g: encodeTag(op.entityType, op.slug),
      })

    case 'snippet.archive': {
      const out: Record<string, unknown> = {
        o: 'sa',
        t: op.ts,
        i: op.id,
        u: op.uuid,
      }
      if (op.archivedAt && op.archivedAt !== op.ts) out.ar = op.archivedAt
      return JSON.stringify(out)
    }

    case 'snippet.unarchive':
      return JSON.stringify({
        o: 'su',
        t: op.ts,
        i: op.id,
        u: op.uuid,
      })

    case 'snippet.delete':
      return JSON.stringify({
        o: 'sd',
        t: op.ts,
        i: op.id,
        u: op.uuid,
      })

    case 'pref.set':
      return JSON.stringify({
        o: 'ps',
        t: op.ts,
        i: op.id,
        k: op.key,
        v: op.value,
      })
  }
}

const parseCompactOp = (
  raw: Record<string, unknown>,
  defaultDev: string,
): BrainOp | null => {
  const code = raw.o
  const ts = raw.t
  if (typeof code !== 'string' || typeof ts !== 'number') return null
  const dev = typeof raw.dv === 'string' ? raw.dv : defaultDev

  switch (code) {
    case 'eu': {
      const e = typeof raw.e === 'string' ? CODE_TO_ENTITY[raw.e] : undefined
      if (
        !e ||
        typeof raw.l !== 'string' ||
        typeof raw.n !== 'string' ||
        typeof raw.i !== 'string'
      )
        return null
      return {
        id: raw.i,
        ts,
        dev,
        op: 'entity.upsert',
        entityType: e,
        slug: raw.l,
        name: raw.n,
        ...(typeof raw.ro === 'string' ? { role: raw.ro } : {}),
        ...(typeof raw.d === 'string' ? { description: raw.d } : {}),
        ...(raw.sc === 'work' || raw.sc === 'personal'
          ? { scope: raw.sc }
          : {}),
        ...(raw.st === 'active' || raw.st === 'paused' || raw.st === 'done'
          ? { status: raw.st }
          : {}),
        ...(typeof raw.ar === 'number'
          ? { archivedAt: raw.ar > 0 ? raw.ar : null }
          : {}),
      }
    }

    case 'ed': {
      const e = typeof raw.e === 'string' ? CODE_TO_ENTITY[raw.e] : undefined
      if (!e || typeof raw.l !== 'string' || typeof raw.i !== 'string')
        return null
      return {
        id: raw.i,
        ts,
        dev,
        op: 'entity.delete',
        entityType: e,
        slug: raw.l,
      }
    }

    case 'sc': {
      if (typeof raw.u !== 'string' || typeof raw.b !== 'string') return null
      const id = typeof raw.i === 'string' ? raw.i : raw.u
      const kind =
        typeof raw.k === 'string'
          ? (CODE_TO_KIND[raw.k] ?? 'thought')
          : 'thought'
      const status: ThreadStatus = raw.s === 'x' ? 'resolved' : 'open'
      const createdAt = typeof raw.c === 'number' ? raw.c : ts
      const tags: Array<[EntityType, string]> = []
      if (Array.isArray(raw.g)) {
        for (const item of raw.g) {
          if (typeof item === 'string') {
            const pair = decodeTag(item)
            if (pair) tags.push(pair)
          }
        }
      }
      return {
        id,
        ts,
        dev,
        op: 'snippet.create',
        uuid: raw.u,
        body: raw.b,
        kind,
        status,
        ...(status === 'resolved'
          ? { resolvedAt: typeof raw.ra === 'number' ? raw.ra : ts }
          : {}),
        ...(typeof raw.ar === 'number' ? { archivedAt: raw.ar } : {}),
        createdAt,
        ...(tags.length > 0 ? { tags } : {}),
      }
    }

    case 'sb':
      if (
        typeof raw.i !== 'string' ||
        typeof raw.u !== 'string' ||
        typeof raw.b !== 'string'
      )
        return null
      return {
        id: raw.i,
        ts,
        dev,
        op: 'snippet.setBody',
        uuid: raw.u,
        body: raw.b,
      }

    case 'sk': {
      const kind = typeof raw.k === 'string' ? CODE_TO_KIND[raw.k] : undefined
      if (typeof raw.i !== 'string' || typeof raw.u !== 'string' || !kind)
        return null
      return { id: raw.i, ts, dev, op: 'snippet.setKind', uuid: raw.u, kind }
    }

    case 'ss': {
      if (typeof raw.i !== 'string' || typeof raw.u !== 'string') return null
      const status: ThreadStatus = raw.s === 'x' ? 'resolved' : 'open'
      return {
        id: raw.i,
        ts,
        dev,
        op: 'snippet.setStatus',
        uuid: raw.u,
        status,
        ...(status === 'resolved'
          ? { resolvedAt: typeof raw.ra === 'number' ? raw.ra : ts }
          : {}),
      }
    }

    case 'st':
    case 'sr': {
      const pair = typeof raw.g === 'string' ? decodeTag(raw.g) : null
      if (typeof raw.i !== 'string' || typeof raw.u !== 'string' || !pair)
        return null
      return {
        id: raw.i,
        ts,
        dev,
        op: code === 'st' ? 'snippet.addTag' : 'snippet.removeTag',
        uuid: raw.u,
        entityType: pair[0],
        slug: pair[1],
      }
    }

    case 'sa':
      if (typeof raw.i !== 'string' || typeof raw.u !== 'string') return null
      return {
        id: raw.i,
        ts,
        dev,
        op: 'snippet.archive',
        uuid: raw.u,
        archivedAt: typeof raw.ar === 'number' ? raw.ar : ts,
      }

    case 'su':
      if (typeof raw.i !== 'string' || typeof raw.u !== 'string') return null
      return { id: raw.i, ts, dev, op: 'snippet.unarchive', uuid: raw.u }

    case 'sd':
      if (typeof raw.i !== 'string' || typeof raw.u !== 'string') return null
      return { id: raw.i, ts, dev, op: 'snippet.delete', uuid: raw.u }

    case 'ps':
      if (typeof raw.i !== 'string' || typeof raw.k !== 'string') return null
      return {
        id: raw.i,
        ts,
        dev,
        op: 'pref.set',
        key: raw.k,
        value: raw.v,
      }

    default:
      return null
  }
}

/** Parses both compact v2 JSONL and legacy v1 verbose JSONL lines. */
export const parseJsonlOps = (
  text: string,
  defaultDev = 'unknown',
): BrainOp[] => {
  const ops: BrainOp[] = []
  const lines = text.split('\n')
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    try {
      const parsed = JSON.parse(line) as Record<string, unknown>
      if (!parsed || typeof parsed !== 'object') continue
      if (typeof parsed.o === 'string') {
        const op = parseCompactOp(parsed, defaultDev)
        if (op) ops.push(op)
        continue
      }
      // Legacy v1 verbose line
      if (
        typeof parsed.id === 'string' &&
        typeof parsed.ts === 'number' &&
        typeof parsed.op === 'string'
      ) {
        ops.push({
          ...(parsed as unknown as BrainOp),
          dev: typeof parsed.dev === 'string' ? parsed.dev : defaultDev,
        })
      }
    } catch {
      // Ignore a partial trailing line if cloud sync is mid-write
    }
  }
  return ops
}
