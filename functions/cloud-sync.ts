import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import type { BasedFunctionClient } from '@based'
import {
  compactBrainStateToOps,
  parseJsonlOps,
  reduceOps,
  serializeOp,
  type BrainOp,
} from '../packages/core/oplog.js'
import { decryptOpPayload, encryptOpPayload } from './crypto.js'
import {
  deleteKeychainSecret,
  readKeychainSecret,
  writeKeychainSecret,
} from './keychain.js'
import { getDeviceId, readAllOplogFiles, shardFilename } from './oplog-io.js'

export type CloudSyncConfig = {
  url: string
  token: string
  encryptionKey?: string
}

type CloudSyncState = {
  lastPulledSeq: number
  pushedIds: string[]
  lastSyncedAt?: number
}

export type CloudSyncResult = {
  configured: boolean
  url: string | null
  encrypted: boolean
  pulled: number
  pushed: number
  latestSeq: number
  touchedEntityKeys: string[]
  touchedSnippetUuids: string[]
}

type RemoteOpRow = {
  seq: number
  id: string
  dev: string
  ts: number
  payload: string
}

const KEYCHAIN_ACCOUNT = 'cloud-sync-config'
const AUTH_FILE = 'cloud-auth.json'
const STATE_FILE = 'cloud-state.json'
const PUSH_BATCH_SIZE = 200

const normalizeUrl = (raw: string): string => raw.trim().replace(/\/+$/, '')

const parseConfigJson = (raw: string): CloudSyncConfig | null => {
  try {
    const parsed = JSON.parse(raw) as Partial<CloudSyncConfig>
    const url = parsed.url ? normalizeUrl(parsed.url) : ''
    const token = parsed.token?.trim() ?? ''
    const encryptionKey = parsed.encryptionKey?.trim() || undefined
    if (!url || !token) return null
    return { url, token, ...(encryptionKey ? { encryptionKey } : {}) }
  } catch {
    return null
  }
}

export const loadStoredCloudAuth = (
  syncDir: string,
): CloudSyncConfig | null => {
  const fromKeychain = readKeychainSecret(KEYCHAIN_ACCOUNT)
  if (fromKeychain) {
    const parsed = parseConfigJson(fromKeychain)
    if (parsed) return parsed
  }

  const path = join(syncDir, AUTH_FILE)
  if (!existsSync(path)) return null
  const legacy = parseConfigJson(readFileSync(path, 'utf8'))
  if (!legacy) return null

  // Migrate legacy plaintext cloud-auth.json into macOS Keychain when available
  if (writeKeychainSecret(KEYCHAIN_ACCOUNT, JSON.stringify(legacy))) {
    rmSync(path, { force: true })
  }
  return legacy
}

export const saveStoredCloudAuth = (
  syncDir: string,
  config: CloudSyncConfig,
): CloudSyncConfig => {
  const encryptionKey = config.encryptionKey?.trim() || undefined
  const normalized: CloudSyncConfig = {
    url: normalizeUrl(config.url),
    token: config.token.trim(),
    ...(encryptionKey ? { encryptionKey } : {}),
  }
  const serialized = JSON.stringify(normalized, null, 2)
  const storedInKeychain = writeKeychainSecret(KEYCHAIN_ACCOUNT, serialized)
  const legacyPath = join(syncDir, AUTH_FILE)
  if (storedInKeychain) {
    if (existsSync(legacyPath)) rmSync(legacyPath, { force: true })
  } else {
    mkdirSync(syncDir, { recursive: true })
    writeFileSync(legacyPath, serialized, { encoding: 'utf8', mode: 0o600 })
  }
  return normalized
}

export const clearStoredCloudAuth = (syncDir: string): void => {
  deleteKeychainSecret(KEYCHAIN_ACCOUNT)
  const authPath = join(syncDir, AUTH_FILE)
  const statePath = join(syncDir, STATE_FILE)
  if (existsSync(authPath)) rmSync(authPath, { force: true })
  if (existsSync(statePath)) rmSync(statePath, { force: true })
}

export const getCloudConfig = async (
  based: BasedFunctionClient,
  syncDir?: string | null,
): Promise<CloudSyncConfig | null> => {
  if (syncDir) {
    const stored = loadStoredCloudAuth(syncDir)
    if (stored) return stored
  }

  const [urlRaw, tokenRaw] = await Promise.all([
    based.query('based:secret', 'SECOND_BRAIN_SYNC_URL').get(),
    based.query('based:secret', 'SECOND_BRAIN_SYNC_TOKEN').get(),
  ])
  const url = typeof urlRaw === 'string' ? normalizeUrl(urlRaw) : ''
  const token = typeof tokenRaw === 'string' ? tokenRaw.trim() : ''
  if (!url || !token) return null
  return { url, token }
}

const loadState = (syncDir: string): CloudSyncState => {
  const path = join(syncDir, STATE_FILE)
  if (!existsSync(path)) return { lastPulledSeq: 0, pushedIds: [] }
  try {
    const parsed = JSON.parse(
      readFileSync(path, 'utf8'),
    ) as Partial<CloudSyncState>
    return {
      lastPulledSeq:
        typeof parsed.lastPulledSeq === 'number' ? parsed.lastPulledSeq : 0,
      pushedIds: Array.isArray(parsed.pushedIds) ? parsed.pushedIds : [],
      lastSyncedAt: parsed.lastSyncedAt,
    }
  } catch {
    return { lastPulledSeq: 0, pushedIds: [] }
  }
}

const saveState = (syncDir: string, state: CloudSyncState): void => {
  mkdirSync(syncDir, { recursive: true })
  writeFileSync(join(syncDir, STATE_FILE), JSON.stringify(state, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  })
}

export const verifyCloudConnection = async (
  config: CloudSyncConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<{ latestSeq: number }> => {
  const res = await fetchImpl(`${normalizeUrl(config.url)}/health`, {
    headers: { Authorization: `Bearer ${config.token.trim()}` },
  })
  if (!res.ok) {
    throw new Error(
      `Cloud sync health check failed (${res.status}): ${await res.text()}`,
    )
  }
  const json = (await res.json()) as { ok?: boolean; latestSeq?: number }
  if (!json.ok) throw new Error('Unexpected cloud sync health response')
  return { latestSeq: Number(json.latestSeq ?? 0) }
}

export const syncWithCloud = async (opts: {
  syncDir: string
  config: CloudSyncConfig
  fullPull?: boolean
  fetchImpl?: typeof fetch
}): Promise<CloudSyncResult> => {
  const { syncDir, config } = opts
  const doFetch = opts.fetchImpl ?? fetch
  const baseUrl = normalizeUrl(config.url)
  const encKey = config.encryptionKey?.trim() || undefined
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.token}`,
    'Content-Type': 'application/json',
  }

  const eventsDir = join(syncDir, 'events')
  mkdirSync(eventsDir, { recursive: true })

  const state = loadState(syncDir)
  const pushedSet = new Set(state.pushedIds)
  const { ops: localOps } = readAllOplogFiles(syncDir)
  const localIdSet = new Set(localOps.map((op) => op.id))

  let pulled = 0
  let pushed = 0
  let since = opts.fullPull ? 0 : state.lastPulledSeq
  let latestSeq = state.lastPulledSeq
  const touchedEntityKeys = new Set<string>()
  const touchedSnippetUuids = new Set<string>()

  // 1. Pull only new ops since `lastPulledSeq` (paginated)
  const devId = getDeviceId(syncDir)
  let hasMore = true
  while (hasMore) {
    const res = await doFetch(
      `${baseUrl}/ops?since=${since}&limit=2000&dev=${encodeURIComponent(devId)}`,
      {
        headers: { Authorization: `Bearer ${config.token}` },
      },
    )
    if (!res.ok) {
      throw new Error(
        `Cloud sync pull failed (${res.status}): ${await res.text()}`,
      )
    }
    const page = (await res.json()) as {
      ops: RemoteOpRow[]
      latestSeq: number
      hasMore: boolean
    }

    const byShard = new Map<string, string[]>()
    for (const row of page.ops) {
      pushedSet.add(row.id)
      if (row.seq > since) since = row.seq
      if (localIdSet.has(row.id)) continue
      localIdSet.add(row.id)

      const plainPayload = decryptOpPayload(row.payload, encKey)
      const parsed = parseJsonlOps(plainPayload, row.dev)
      if (parsed.length === 0) continue
      const op = parsed[0]!
      if (op.op === 'entity.upsert' || op.op === 'entity.delete') {
        touchedEntityKeys.add(`${op.entityType}:${op.slug}`)
      } else if (op.op !== 'pref.set') {
        touchedSnippetUuids.add(op.uuid)
        if (op.op === 'snippet.create' && op.tags) {
          for (const [eType, eSlug] of op.tags) {
            touchedEntityKeys.add(`${eType}:${eSlug}`)
          }
        } else if (
          op.op === 'snippet.addTag' ||
          op.op === 'snippet.removeTag'
        ) {
          touchedEntityKeys.add(`${op.entityType}:${op.slug}`)
        }
      }
      const shard = shardFilename(row.dev, row.ts)
      const list = byShard.get(shard) ?? []
      list.push(serializeOp(op))
      byShard.set(shard, list)
      pulled++
    }

    for (const [shard, lines] of byShard) {
      appendFileSync(join(eventsDir, shard), `${lines.join('\n')}\n`, {
        encoding: 'utf8',
        mode: 0o600,
      })
    }

    latestSeq = Math.max(latestSeq, Number(page.latestSeq ?? since))
    hasMore = Boolean(page.hasMore)
  }

  // 2. Push any local ops not yet confirmed by D1 (AES-256-GCM encrypted when encKey is set)
  const toPush: BrainOp[] = []
  const seenPush = new Set<string>()
  for (const op of localOps) {
    if (pushedSet.has(op.id) || seenPush.has(op.id)) continue
    seenPush.add(op.id)
    toPush.push(op)
  }

  for (let i = 0; i < toPush.length; i += PUSH_BATCH_SIZE) {
    const chunk = toPush.slice(i, i + PUSH_BATCH_SIZE)
    const res = await doFetch(`${baseUrl}/ops`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ops: chunk.map((op) => {
          const serialized = serializeOp(op)
          return {
            id: op.id,
            dev: op.dev,
            ts: Math.round(op.ts),
            payload: encKey ? encryptOpPayload(serialized, encKey) : serialized,
          }
        }),
      }),
    })
    if (!res.ok) {
      throw new Error(
        `Cloud sync push failed (${res.status}): ${await res.text()}`,
      )
    }
    const pushJson = (await res.json()) as {
      latestSeq: number
      inserted: number
    }
    for (const op of chunk) pushedSet.add(op.id)
    pushed += chunk.length
    latestSeq = Math.max(latestSeq, Number(pushJson.latestSeq ?? latestSeq))
  }

  state.lastPulledSeq = Math.max(since, latestSeq)
  state.pushedIds = Array.from(pushedSet)
  state.lastSyncedAt = Date.now()
  saveState(syncDir, state)

  return {
    configured: true,
    url: baseUrl,
    encrypted: Boolean(encKey),
    pulled,
    pushed,
    latestSeq: state.lastPulledSeq,
    touchedEntityKeys: Array.from(touchedEntityKeys),
    touchedSnippetUuids: Array.from(touchedSnippetUuids),
  }
}

export const getCloudSyncStatusMeta = (
  syncDir: string,
): { lastPulledSeq: number; lastSyncedAt: number | null } => {
  const state = loadState(syncDir)
  return {
    lastPulledSeq: state.lastPulledSeq,
    lastSyncedAt: state.lastSyncedAt ?? null,
  }
}

export type CloudCompactResult = {
  ok: boolean
  compactedBeforeSeq: number
  removed: number
  inserted: number
  latestSeq: number
  opCount: number
}

export const compactCloudLog = async (opts: {
  syncDir: string
  config: CloudSyncConfig
  force?: boolean
  fetchImpl?: typeof fetch
}): Promise<CloudCompactResult> => {
  const { syncDir, config } = opts
  const doFetch = opts.fetchImpl ?? fetch
  const baseUrl = normalizeUrl(config.url)
  const encKey = config.encryptionKey?.trim() || undefined

  // Always sync first so local state includes every op up through beforeSeq
  const synced = await syncWithCloud({ syncDir, config, fetchImpl: doFetch })
  const beforeSeq = synced.latestSeq
  const { ops } = readAllOplogFiles(syncDir)
  const state = reduceOps(ops)
  const snapshotOps = compactBrainStateToOps(
    state,
    Date.now(),
    getDeviceId(syncDir),
  )

  const res = await doFetch(`${baseUrl}/compact`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      beforeSeq,
      force: Boolean(opts.force),
      ops: snapshotOps.map((op) => {
        const serialized = serializeOp(op)
        return {
          id: op.id,
          dev: op.dev,
          ts: Math.round(op.ts),
          payload: encKey ? encryptOpPayload(serialized, encKey) : serialized,
        }
      }),
    }),
  })
  if (!res.ok) {
    throw new Error(`Cloud compact failed (${res.status}): ${await res.text()}`)
  }
  const result = (await res.json()) as CloudCompactResult
  const nextState = loadState(syncDir)
  const pushedSet = new Set(nextState.pushedIds)
  for (const op of snapshotOps) pushedSet.add(op.id)
  nextState.lastPulledSeq = Math.max(nextState.lastPulledSeq, result.latestSeq)
  nextState.pushedIds = Array.from(pushedSet)
  saveState(syncDir, nextState)
  return result
}
