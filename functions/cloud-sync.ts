import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import type { BasedFunctionClient } from '@based'
import {
  parseJsonlOps,
  serializeOp,
  type BrainOp,
} from '../packages/core/oplog.js'
import { decryptOpPayload, encryptOpPayload } from './crypto.js'
import {
  deleteKeychainSecret,
  readKeychainSecret,
  writeKeychainSecret,
} from './keychain.js'
import {
  bootstrapOplogFromBased,
  getDeviceId,
  readAllOplogFiles,
  reconcileOplogIntoBased,
  shardFilename,
} from './oplog-io.js'
import { withSyncLock } from './sync-lock.js'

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
  tooLarge: number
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
const PENDING_APPLY_FILE = 'pending-apply'
const PUSH_BATCH_SIZE = 200
const PUSH_BATCH_BYTES = 200 * 1024
const REQUEST_TIMEOUT_MS = 20_000

const requestCloud = async (
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<{ ok: boolean; status: number; text: string }> => {
  const signal = AbortSignal.timeout(timeoutMs)
  try {
    const res = await fetchImpl(url, { ...init, signal })
    return { ok: res.ok, status: res.status, text: await res.text() }
  } catch (err) {
    if (signal.aborted) throw new Error('Cloud sync timed out')
    throw err
  }
}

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
  const path = join(syncDir, STATE_FILE)
  writeFileSync(`${path}.tmp`, JSON.stringify(state, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  })
  renameSync(`${path}.tmp`, path)
}

export const verifyCloudConnection = async (
  config: CloudSyncConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<{ latestSeq: number }> => {
  const res = await requestCloud(
    fetchImpl,
    `${normalizeUrl(config.url)}/health`,
    { headers: { Authorization: `Bearer ${config.token.trim()}` } },
  )
  if (!res.ok) {
    throw new Error(
      `Cloud sync health check failed (${res.status}): ${res.text}`,
    )
  }
  const json = JSON.parse(res.text) as { ok?: boolean; latestSeq?: number }
  if (!json.ok) throw new Error('Unexpected cloud sync health response')
  return { latestSeq: Number(json.latestSeq ?? 0) }
}

type OutgoingOp = { id: string; json: string }

const batchOutgoingOps = (
  ops: BrainOp[],
  encKey: string | undefined,
): OutgoingOp[][] => {
  const batches: OutgoingOp[][] = []
  let current: OutgoingOp[] = []
  let bytes = 0
  for (const op of ops) {
    const serialized = serializeOp(op)
    const json = JSON.stringify({
      id: op.id,
      dev: op.dev,
      ts: Math.round(op.ts),
      payload: encKey ? encryptOpPayload(serialized, encKey) : serialized,
    })
    const size = Buffer.byteLength(json) + 1
    if (
      current.length > 0 &&
      (current.length >= PUSH_BATCH_SIZE || bytes + size > PUSH_BATCH_BYTES)
    ) {
      batches.push(current)
      current = []
      bytes = 0
    }
    current.push({ id: op.id, json })
    bytes += size
  }
  if (current.length > 0) batches.push(current)
  return batches
}

// Present while pulled ops are in the log but maybe not in the database yet.
// scripts/rollback.sh writes it too, so a restored database catches up.
const markPendingApply = (syncDir: string): void =>
  writeFileSync(join(syncDir, PENDING_APPLY_FILE), '', { mode: 0o600 })

export const syncWithCloud = async (opts: {
  syncDir: string
  config: CloudSyncConfig
  fullPull?: boolean
  fetchImpl?: typeof fetch
  timeoutMs?: number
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
    const res = await requestCloud(
      doFetch,
      `${baseUrl}/ops?since=${since}&limit=2000&dev=${encodeURIComponent(devId)}`,
      { headers: { Authorization: `Bearer ${config.token}` } },
      opts.timeoutMs,
    )
    if (!res.ok) {
      throw new Error(`Cloud sync pull failed (${res.status}): ${res.text}`)
    }
    const page = JSON.parse(res.text) as {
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

    if (byShard.size > 0) markPendingApply(syncDir)
    for (const [shard, lines] of byShard) {
      appendFileSync(join(eventsDir, shard), `${lines.join('\n')}\n`, {
        encoding: 'utf8',
        mode: 0o600,
      })
    }

    // Only rows this device actually read may move the cursor: the server's
    // latestSeq can already include ops another device pushed in between.
    state.lastPulledSeq = Math.max(state.lastPulledSeq, since)
    state.pushedIds = Array.from(pushedSet)
    saveState(syncDir, state)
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

  const postOps = async (
    batch: OutgoingOp[],
  ): Promise<{ ok: boolean; status: number; text: string }> => {
    const res = await requestCloud(
      doFetch,
      `${baseUrl}/ops`,
      {
        method: 'POST',
        headers,
        body: `{"ops":[${batch.map((o) => o.json).join(',')}]}`,
      },
      opts.timeoutMs,
    )
    if (res.ok) {
      for (const o of batch) pushedSet.add(o.id)
      pushed += batch.length
      const { latestSeq: seq } = JSON.parse(res.text) as { latestSeq?: number }
      latestSeq = Math.max(latestSeq, Number(seq ?? 0))
      state.pushedIds = Array.from(pushedSet)
      saveState(syncDir, state)
    }
    return res
  }

  let tooLarge = 0
  for (const batch of batchOutgoingOps(toPush, encKey)) {
    const res = await postOps(batch)
    if (res.ok) continue
    if (res.status !== 400 && res.status !== 413) {
      throw new Error(`Cloud sync push failed (${res.status}): ${res.text}`)
    }
    // One op the server refuses must not hold back the others
    for (const single of batch) {
      const retry = batch.length === 1 ? res : await postOps([single])
      if (retry.ok) continue
      if (retry.status !== 400 && retry.status !== 413) {
        throw new Error(
          `Cloud sync push failed (${retry.status}): ${retry.text}`,
        )
      }
      tooLarge++
    }
  }

  state.lastSyncedAt = Date.now()
  saveState(syncDir, state)

  return {
    configured: true,
    url: baseUrl,
    encrypted: Boolean(encKey),
    pulled,
    pushed,
    tooLarge,
    latestSeq,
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

export const syncAndApply = (
  based: BasedFunctionClient,
  opts: {
    syncDir: string
    config: CloudSyncConfig | null
    fullPull?: boolean
    rebuild?: boolean
    fetchImpl?: typeof fetch
  },
) =>
  withSyncLock(opts.syncDir, async () => {
    const { syncDir, config, fetchImpl } = opts
    const marker = join(syncDir, PENDING_APPLY_FILE)
    const interrupted = existsSync(marker)
    const boot = await bootstrapOplogFromBased(based, syncDir)

    let cloud: CloudSyncResult | null = null
    let cloudError: unknown
    if (config) {
      try {
        cloud = await syncWithCloud({
          syncDir,
          config,
          fullPull: opts.fullPull,
          fetchImpl,
        })
      } catch (err) {
        cloudError = err
      }
    }

    // Ops pulled before a failed push still belong in the database
    if (opts.rebuild && !cloudError) markPendingApply(syncDir)
    const needsApply = !config || opts.rebuild || existsSync(marker)
    const incremental = cloud && !interrupted && !opts.fullPull
    const applied =
      needsApply && !(opts.rebuild && cloudError)
        ? await reconcileOplogIntoBased(based, syncDir, {
            rebuild: Boolean(opts.rebuild),
            ...(cloud && incremental
              ? {
                  onlyEntityKeys: new Set(cloud.touchedEntityKeys),
                  onlySnippetUuids: new Set(cloud.touchedSnippetUuids),
                }
              : {}),
          })
        : null
    if (applied) rmSync(marker, { force: true })
    if (cloudError) throw cloudError
    return { boot, cloud, applied }
  })
