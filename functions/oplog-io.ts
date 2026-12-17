import { randomBytes, randomUUID } from 'node:crypto'
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { homedir, hostname } from 'node:os'
import { join } from 'node:path'
import type { BasedFunctionClient } from '@based'
import {
  slugify,
  type EntityType,
  type ProjectScope,
  type ProjectStatus,
  type SnippetKind,
  type ThreadStatus,
} from '../packages/core/entities.js'
import {
  deviceIdFromFilename,
  parseJsonlOps,
  reduceOps,
  serializeOp,
  type BrainOp,
} from '../packages/core/oplog.js'
import { embedSnippetInBackground } from './embeddings.js'

export const PUSH_DEBOUNCE_MS = 500

const cachedDeviceIds = new Map<string, string>()

export const resolveSyncDir = (override?: string): string | null => {
  if (override && override.trim()) return override.trim()
  const envDir = process.env.SECOND_BRAIN_SYNC_DIR?.trim()
  if (envDir === 'off' || envDir === 'false') return null
  if (envDir) return envDir
  const dataDir = process.env.SECOND_BRAIN_DATA_DIR?.trim()
  if (dataDir) return join(dataDir, 'sync')
  return null
}

/**
 * Guaranteed-unique ID per device/installation, persisted in `<syncDir>/device-id`
 * so multiple MacBooks (even with identical hostnames) never collide.
 */
export const getDeviceId = (syncDirOverride?: string): string => {
  const envDev = process.env.SECOND_BRAIN_DEVICE_ID?.trim()
  if (envDev) return slugify(envDev)

  const syncDir =
    resolveSyncDir(syncDirOverride) ?? join(homedir(), '.second-brain')
  const cached = cachedDeviceIds.get(syncDir)
  if (cached) return cached

  const idFile = join(syncDir, 'device-id')
  if (existsSync(idFile)) {
    const saved = readFileSync(idFile, 'utf8').trim()
    if (saved) {
      cachedDeviceIds.set(syncDir, saved)
      return saved
    }
  }

  const host = slugify(hostname().replace(/\.local$/i, '') || 'mac')
  const id = `mac-${host}-${randomUUID().slice(0, 8)}`
  mkdirSync(syncDir, { recursive: true })
  writeFileSync(idFile, `${id}\n`, { encoding: 'utf8', mode: 0o600 })
  cachedDeviceIds.set(syncDir, id)
  return id
}

export const shardFilename = (deviceId: string, ts = Date.now()): string => {
  const d = new Date(ts)
  const yyyy = d.getUTCFullYear()
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0')
  return `${deviceId}-${yyyy}-${mm}.jsonl`
}

export const shortId = (bytes = 4): string => randomBytes(bytes).toString('hex')

export const makeOpBase = (
  ts = Date.now(),
): { id: string; ts: number; dev: string } => ({
  id: shortId(4),
  ts,
  dev: getDeviceId(),
})

export const appendLocalOps = (
  ops: BrainOp[],
  syncDirOverride?: string,
): boolean => {
  if (ops.length === 0) return false
  const syncDir = resolveSyncDir(syncDirOverride)
  if (!syncDir) return false
  const eventsDir = join(syncDir, 'events')
  mkdirSync(eventsDir, { recursive: true })
  const deviceId = getDeviceId(syncDir)

  const filePath = join(eventsDir, shardFilename(deviceId, Date.now()))
  const payload = `${ops.map(serializeOp).join('\n')}\n`
  appendFileSync(filePath, payload, { encoding: 'utf8', mode: 0o600 })
  return true
}

export type EventFileStat = {
  name: string
  bytes: number
  ops: number
}

export const readAllOplogFiles = (
  syncDir: string,
): { ops: BrainOp[]; files: EventFileStat[]; totalBytes: number } => {
  const eventsDir = join(syncDir, 'events')
  if (!existsSync(eventsDir)) return { ops: [], files: [], totalBytes: 0 }

  const names = readdirSync(eventsDir)
    .filter((n) => n.endsWith('.jsonl') && !n.startsWith('.'))
    .sort()

  const ops: BrainOp[] = []
  const files: EventFileStat[] = []
  let totalBytes = 0

  for (const name of names) {
    const full = join(eventsDir, name)
    const stat = statSync(full)
    const text = readFileSync(full, 'utf8')
    const parsed = parseJsonlOps(text, deviceIdFromFilename(name))
    for (const op of parsed) ops.push(op)
    files.push({ name, bytes: stat.size, ops: parsed.length })
    totalBytes += stat.size
  }

  return { ops, files, totalBytes }
}

export const bootstrapOplogFromBased = async (
  based: BasedFunctionClient,
  syncDir: string,
): Promise<{ appendedOps: number; assignedUuids: number }> => {
  const { ops: existingOps } = readAllOplogFiles(syncDir)
  const existingState = reduceOps(existingOps)
  const loggedEntities = new Set(
    existingState.entities.map((e) => `${e.type}:${e.slug}`),
  )
  const loggedSnippets = new Set(existingState.snippets.map((s) => s.uuid))

  const [people, projects, topics, snippets] = await Promise.all([
    based.db
      .query('person')
      .include('name', 'slug', 'role', 'archivedAt')
      .range(0, 1000)
      .get(),
    based.db
      .query('project')
      .include('name', 'slug', 'scope', 'status', 'description', 'archivedAt')
      .range(0, 1000)
      .get(),
    based.db
      .query('topic')
      .include('name', 'slug', 'scope', 'description', 'archivedAt')
      .range(0, 1000)
      .get(),
    based.db
      .query('snippet')
      .include(
        'uuid',
        'requestId',
        'body',
        'kind',
        'status',
        'resolvedAt',
        'archivedAt',
        'createdAt',
        'people.slug',
        'projects.slug',
        'topics.slug',
      )
      .range(0, 2000)
      .get(),
  ])

  const toAppend: BrainOp[] = []
  let assignedUuids = 0
  const baseTs = Date.now()
  const dev = getDeviceId(syncDir)
  const opBase = (ts: number, id = shortId(4)) => ({ id, ts, dev })

  for (const p of people) {
    if (loggedEntities.has(`person:${p.slug}`)) continue
    toAppend.push({
      ...opBase(baseTs),
      op: 'entity.upsert',
      entityType: 'person',
      slug: p.slug,
      name: p.name,
      ...(p.role ? { role: p.role } : {}),
      ...(p.archivedAt ? { archivedAt: p.archivedAt } : {}),
    })
  }

  for (const p of projects) {
    if (loggedEntities.has(`project:${p.slug}`)) continue
    toAppend.push({
      ...opBase(baseTs),
      op: 'entity.upsert',
      entityType: 'project',
      slug: p.slug,
      name: p.name,
      scope: (p.scope ?? 'work') as ProjectScope,
      status: (p.status ?? 'active') as ProjectStatus,
      ...(p.description ? { description: p.description } : {}),
      ...(p.archivedAt ? { archivedAt: p.archivedAt } : {}),
    })
  }

  for (const t of topics) {
    if (loggedEntities.has(`topic:${t.slug}`)) continue
    toAppend.push({
      ...opBase(baseTs),
      op: 'entity.upsert',
      entityType: 'topic',
      slug: t.slug,
      name: t.name,
      scope: (t.scope ?? 'work') as ProjectScope,
      ...(t.description ? { description: t.description } : {}),
      ...(t.archivedAt ? { archivedAt: t.archivedAt } : {}),
    })
  }

  for (const s of snippets) {
    let uuid = s.uuid?.trim()
    if (!uuid) {
      uuid = s.requestId?.trim() || shortId(6)
      based.db.update('snippet', s.id, { uuid })
      assignedUuids++
    }
    if (loggedSnippets.has(uuid)) continue
    const tags: Array<[EntityType, string]> = []
    for (const p of s.people) tags.push(['person', p.slug])
    for (const p of s.projects) tags.push(['project', p.slug])
    for (const t of s.topics) tags.push(['topic', t.slug])

    toAppend.push({
      ...opBase(s.createdAt ?? baseTs, uuid),
      op: 'snippet.create',
      uuid,
      body: s.body,
      kind: (s.kind ?? 'thought') as SnippetKind,
      status: (s.status ?? 'open') as ThreadStatus,
      ...(s.resolvedAt ? { resolvedAt: s.resolvedAt } : {}),
      ...(s.archivedAt ? { archivedAt: s.archivedAt } : {}),
      createdAt: s.createdAt ?? baseTs,
      ...(tags.length > 0 ? { tags } : {}),
    })
  }

  if (assignedUuids > 0) await based.db.drain()
  if (toAppend.length > 0) appendLocalOps(toAppend, syncDir)

  return { appendedOps: toAppend.length, assignedUuids }
}

const sameNumberSet = (a: number[], b: number[]): boolean => {
  if (a.length !== b.length) return false
  const set = new Set(a)
  for (const v of b) if (!set.has(v)) return false
  return true
}

export const reconcileOplogIntoBased = async (
  based: BasedFunctionClient,
  syncDir: string,
  opts?: {
    rebuild?: boolean
    onlyEntityKeys?: ReadonlySet<string>
    onlySnippetUuids?: ReadonlySet<string>
  },
): Promise<{
  opCount: number
  entitiesApplied: number
  snippetsCreated: number
  snippetsUpdated: number
  snippetsDeleted: number
}> => {
  const { ops } = readAllOplogFiles(syncDir)
  const state = reduceOps(ops)
  const incremental =
    !opts?.rebuild && Boolean(opts?.onlyEntityKeys || opts?.onlySnippetUuids)

  if (opts?.rebuild) {
    const [allSnippets, allPeople, allProjects, allTopics] = await Promise.all([
      based.db.query('snippet').include('id').range(0, 5000).get(),
      based.db.query('person').include('id').range(0, 1000).get(),
      based.db.query('project').include('id').range(0, 1000).get(),
      based.db.query('topic').include('id').range(0, 1000).get(),
    ])
    for (const s of allSnippets) based.db.delete('snippet', s.id)
    for (const p of allPeople) based.db.delete('person', p.id)
    for (const p of allProjects) based.db.delete('project', p.id)
    for (const t of allTopics) based.db.delete('topic', t.id)
    await based.db.drain()
  }

  const entityIdByKey = new Map<string, number>()
  if (incremental) {
    const [existingPeople, existingProjects, existingTopics] =
      await Promise.all([
        based.db.query('person').include('id', 'slug').range(0, 1000).get(),
        based.db.query('project').include('id', 'slug').range(0, 1000).get(),
        based.db.query('topic').include('id', 'slug').range(0, 1000).get(),
      ])
    for (const p of existingPeople) entityIdByKey.set(`person:${p.slug}`, p.id)
    for (const p of existingProjects)
      entityIdByKey.set(`project:${p.slug}`, p.id)
    for (const t of existingTopics) entityIdByKey.set(`topic:${t.slug}`, t.id)
  }

  let entitiesApplied = 0
  const pendingEntityUpserts: Array<{ key: string; handle: Promise<number> }> =
    []

  const targetEntities =
    incremental && opts?.onlyEntityKeys
      ? state.entities.filter(
          (e) =>
            opts.onlyEntityKeys!.has(`${e.type}:${e.slug}`) ||
            (!e.deleted && !entityIdByKey.has(`${e.type}:${e.slug}`)),
        )
      : state.entities

  for (const entity of targetEntities) {
    const key = `${entity.type}:${entity.slug}`
    if (entity.deleted) {
      const knownId = entityIdByKey.get(key)
      if (knownId !== undefined) {
        based.db.delete(entity.type, knownId)
        entityIdByKey.delete(key)
        entitiesApplied++
      } else if (!incremental) {
        const existing = await based.db
          .query(entity.type, { slug: entity.slug })
          .include('id')
          .get()
        if (existing) {
          based.db.delete(entity.type, existing.id)
          entitiesApplied++
        }
      }
      continue
    }

    const handle =
      entity.type === 'person'
        ? based.db.upsert(
            'person',
            { slug: entity.slug },
            {
              name: entity.name,
              slug: entity.slug,
              ...(entity.role !== null ? { role: entity.role } : {}),
              archivedAt: entity.archivedAt ?? 0,
            },
          )
        : entity.type === 'project'
          ? based.db.upsert(
              'project',
              { slug: entity.slug },
              {
                name: entity.name,
                slug: entity.slug,
                scope: entity.scope,
                status: entity.status,
                ...(entity.description !== null
                  ? { description: entity.description }
                  : {}),
                archivedAt: entity.archivedAt ?? 0,
              },
            )
          : based.db.upsert(
              'topic',
              { slug: entity.slug },
              {
                name: entity.name,
                slug: entity.slug,
                scope: entity.scope,
                ...(entity.description !== null
                  ? { description: entity.description }
                  : {}),
                archivedAt: entity.archivedAt ?? 0,
              },
            )
    pendingEntityUpserts.push({ key, handle })
    entitiesApplied++
  }

  if (entitiesApplied > 0) {
    await based.db.drain()
    const ids = await Promise.all(pendingEntityUpserts.map((e) => e.handle))
    for (let i = 0; i < pendingEntityUpserts.length; i++) {
      entityIdByKey.set(pendingEntityUpserts[i]!.key, ids[i]!)
    }
  }

  const targetSnippets =
    incremental && opts?.onlySnippetUuids
      ? state.snippets.filter((s) => opts.onlySnippetUuids!.has(s.uuid))
      : state.snippets

  const existingByUuid = new Map<
    string,
    Awaited<
      ReturnType<ReturnType<typeof based.db.query<'snippet'>>['include']>
    > extends never
      ? never
      : {
          id: number
          body: string
          kind: string | null
          status: string | null
          resolvedAt: number | null
          archivedAt: number | null
          unassigned: boolean
          people: Array<{ id: number }>
          projects: Array<{ id: number }>
          topics: Array<{ id: number }>
        }
  >()

  if (!opts?.rebuild && targetSnippets.length > 0) {
    const queried = await Promise.all(
      targetSnippets.map((target) =>
        based.db
          .query('snippet', { uuid: target.uuid })
          .include(
            'id',
            'body',
            'kind',
            'status',
            'resolvedAt',
            'archivedAt',
            'unassigned',
            'people.id',
            'projects.id',
            'topics.id',
          )
          .get(),
      ),
    )
    for (let i = 0; i < targetSnippets.length; i++) {
      const row = queried[i]
      if (row) existingByUuid.set(targetSnippets[i]!.uuid, row)
    }
  }

  let snippetsCreated = 0
  let snippetsUpdated = 0
  let snippetsDeleted = 0
  const pendingCreates: Array<{ handle: Promise<number>; body: string }> = []
  const toEmbed: Array<{ id: number; body: string }> = []

  for (const target of targetSnippets) {
    const existing = existingByUuid.get(target.uuid)

    if (target.deleted) {
      if (existing) {
        based.db.delete('snippet', existing.id)
        snippetsDeleted++
      }
      continue
    }

    const people: number[] = []
    const projects: number[] = []
    const topics: number[] = []
    for (const [eType, eSlug] of target.tags) {
      const id = entityIdByKey.get(`${eType}:${eSlug}`)
      if (id === undefined) continue
      if (eType === 'person') people.push(id)
      else if (eType === 'project') projects.push(id)
      else topics.push(id)
    }

    const unassigned =
      people.length === 0 && projects.length === 0 && topics.length === 0

    if (!existing) {
      const handle = based.db.create('snippet', {
        uuid: target.uuid,
        body: target.body,
        kind: target.kind,
        status: target.status,
        unassigned,
        createdAt: target.createdAt,
        ...(target.resolvedAt !== null
          ? { resolvedAt: target.resolvedAt }
          : {}),
        ...(target.archivedAt !== null
          ? { archivedAt: target.archivedAt }
          : {}),
        ...(people.length > 0 ? { people } : {}),
        ...(projects.length > 0 ? { projects } : {}),
        ...(topics.length > 0 ? { topics } : {}),
      })
      pendingCreates.push({ handle, body: target.body })
      snippetsCreated++
      continue
    }

    const bodyChanged =
      existing.body.normalize('NFC') !== target.body.normalize('NFC')
    const kindChanged = (existing.kind ?? 'thought') !== target.kind
    const statusChanged = (existing.status ?? 'open') !== target.status
    const resolvedChanged = (existing.resolvedAt ?? null) !== target.resolvedAt
    const archivedChanged = (existing.archivedAt ?? null) !== target.archivedAt
    const peopleChanged = !sameNumberSet(
      existing.people.map((p: { id: number }) => p.id),
      people,
    )
    const projectsChanged = !sameNumberSet(
      existing.projects.map((p: { id: number }) => p.id),
      projects,
    )
    const topicsChanged = !sameNumberSet(
      existing.topics.map((t: { id: number }) => t.id),
      topics,
    )
    const unassignedChanged = Boolean(existing.unassigned) !== unassigned

    if (
      bodyChanged ||
      kindChanged ||
      statusChanged ||
      resolvedChanged ||
      archivedChanged ||
      peopleChanged ||
      projectsChanged ||
      topicsChanged ||
      unassignedChanged
    ) {
      based.db.update('snippet', existing.id, {
        ...(bodyChanged ? { body: target.body, hasEmbedding: false } : {}),
        ...(kindChanged ? { kind: target.kind } : {}),
        ...(statusChanged ? { status: target.status } : {}),
        ...(resolvedChanged ? { resolvedAt: target.resolvedAt } : {}),
        ...(archivedChanged ? { archivedAt: target.archivedAt } : {}),
        ...(peopleChanged ? { people } : {}),
        ...(projectsChanged ? { projects } : {}),
        ...(topicsChanged ? { topics } : {}),
        ...(unassignedChanged ? { unassigned } : {}),
      })
      snippetsUpdated++
      if (bodyChanged) toEmbed.push({ id: existing.id, body: target.body })
    }
  }

  if (snippetsCreated > 0 || snippetsUpdated > 0 || snippetsDeleted > 0) {
    await based.db.drain()
    if (pendingCreates.length > 0) {
      const createdIds = await Promise.all(pendingCreates.map((c) => c.handle))
      for (let i = 0; i < pendingCreates.length; i++) {
        toEmbed.push({ id: createdIds[i]!, body: pendingCreates[i]!.body })
      }
    }
  }

  for (const item of toEmbed) {
    embedSnippetInBackground(based, item.id, item.body)
  }

  return {
    opCount: state.opCount,
    entitiesApplied,
    snippetsCreated,
    snippetsUpdated,
    snippetsDeleted,
  }
}
