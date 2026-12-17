import type { BasedFunction } from '@based'
import { reduceOps } from '../../packages/core/oplog.js'
import {
  clearStoredCloudAuth,
  compactCloudLog,
  getCloudConfig,
  getCloudSyncStatusMeta,
  saveStoredCloudAuth,
  syncWithCloud,
  verifyCloudConnection,
} from '../cloud-sync.js'
import {
  hasOpenRouterApiKey,
  OPENROUTER_KEYCHAIN_ACCOUNT,
} from '../embeddings.js'
import { deleteKeychainSecret, writeKeychainSecret } from '../keychain.js'
import {
  appendLocalOps,
  bootstrapOplogFromBased,
  getDeviceId,
  makeOpBase,
  readAllOplogFiles,
  reconcileOplogIntoBased,
  resolveSyncDir,
} from '../oplog-io.js'

export type SyncOplogPayload = {
  action?:
    | 'status'
    | 'sync'
    | 'bootstrap'
    | 'rebuild'
    | 'compact'
    | 'pref-set'
    | 'config-save'
    | 'config-clear'
    | 'openrouter-save'
    | 'openrouter-clear'
  syncDir?: string
  url?: string
  token?: string
  encryptionKey?: string
  apiKey?: string
  prefKey?: string
  prefValue?: unknown
  force?: boolean
}

export default (async (based, payload) => {
  const action = payload?.action ?? 'sync'
  const syncDir = resolveSyncDir(payload?.syncDir)
  const deviceId = getDeviceId(syncDir ?? undefined)

  if (action === 'openrouter-save') {
    const apiKey = payload?.apiKey?.trim() ?? ''
    if (!apiKey) throw new Error('OpenRouter API key is required')
    if (!writeKeychainSecret(OPENROUTER_KEYCHAIN_ACCOUNT, apiKey)) {
      throw new Error('macOS Keychain is unavailable in this environment')
    }
    const cloudConfig = await getCloudConfig(based, syncDir)
    const stats = syncDir
      ? readAllOplogFiles(syncDir)
      : { files: [], ops: [], totalBytes: 0 }
    const meta = syncDir
      ? getCloudSyncStatusMeta(syncDir)
      : { lastPulledSeq: 0 }
    return {
      enabled: Boolean(syncDir),
      deviceId,
      syncDir,
      cloudUrl: cloudConfig?.url ?? null,
      hasEncryptionKey: Boolean(cloudConfig?.encryptionKey),
      hasOpenRouterKey: true,
      lastPulledSeq: meta.lastPulledSeq,
      files: stats.files,
      totalOps: stats.ops.length,
      totalBytes: stats.totalBytes,
    }
  }

  if (action === 'openrouter-clear') {
    deleteKeychainSecret(OPENROUTER_KEYCHAIN_ACCOUNT)
    const [cloudConfig, hasOpenRouterKey] = await Promise.all([
      getCloudConfig(based, syncDir),
      hasOpenRouterApiKey(based),
    ])
    const stats = syncDir
      ? readAllOplogFiles(syncDir)
      : { files: [], ops: [], totalBytes: 0 }
    const meta = syncDir
      ? getCloudSyncStatusMeta(syncDir)
      : { lastPulledSeq: 0 }
    return {
      enabled: Boolean(syncDir),
      deviceId,
      syncDir,
      cloudUrl: cloudConfig?.url ?? null,
      hasEncryptionKey: Boolean(cloudConfig?.encryptionKey),
      hasOpenRouterKey,
      lastPulledSeq: meta.lastPulledSeq,
      files: stats.files,
      totalOps: stats.ops.length,
      totalBytes: stats.totalBytes,
    }
  }

  const hasOpenRouterKey = await hasOpenRouterApiKey(based)

  if (!syncDir) {
    return {
      enabled: false,
      deviceId,
      syncDir: null,
      cloudUrl: null,
      hasEncryptionKey: false,
      hasOpenRouterKey,
      lastPulledSeq: 0,
      files: [],
      totalOps: 0,
      totalBytes: 0,
    }
  }

  if (action === 'config-save') {
    const url = payload?.url?.trim() ?? ''
    const token = payload?.token?.trim() ?? ''
    const encryptionKey = payload?.encryptionKey?.trim() || undefined
    if (!url || !token) {
      throw new Error('Sync URL and Secret Token are required')
    }
    const config = { url, token, ...(encryptionKey ? { encryptionKey } : {}) }
    await verifyCloudConnection(config)
    saveStoredCloudAuth(syncDir, config)

    const boot = await bootstrapOplogFromBased(based, syncDir)
    const cloud = await syncWithCloud({ syncDir, config, fullPull: true })
    const result = await reconcileOplogIntoBased(based, syncDir, {
      rebuild: false,
    })
    const { files, totalBytes } = readAllOplogFiles(syncDir)
    return {
      enabled: true,
      deviceId,
      syncDir,
      cloudUrl: cloud.url,
      hasEncryptionKey: Boolean(encryptionKey),
      hasOpenRouterKey,
      lastPulledSeq: cloud.latestSeq,
      cloud,
      ...boot,
      ...result,
      files,
      totalOps: result.opCount,
      totalBytes,
    }
  }

  if (action === 'config-clear') {
    clearStoredCloudAuth(syncDir)
    const { files, ops, totalBytes } = readAllOplogFiles(syncDir)
    return {
      enabled: true,
      deviceId,
      syncDir,
      cloudUrl: null,
      hasEncryptionKey: false,
      hasOpenRouterKey,
      lastPulledSeq: 0,
      files,
      totalOps: ops.length,
      totalBytes,
    }
  }

  const cloudConfig = await getCloudConfig(based, syncDir)

  if (action === 'pref-set') {
    const prefKey = payload?.prefKey?.trim() ?? ''
    if (!prefKey) throw new Error('prefKey is required')
    appendLocalOps(
      [
        {
          ...makeOpBase(),
          op: 'pref.set',
          key: prefKey,
          value: payload?.prefValue ?? null,
        },
      ],
      syncDir,
    )
    const { files, ops, totalBytes } = readAllOplogFiles(syncDir)
    const meta = getCloudSyncStatusMeta(syncDir)
    return {
      enabled: true,
      deviceId,
      syncDir,
      cloudUrl: cloudConfig?.url ?? null,
      hasEncryptionKey: Boolean(cloudConfig?.encryptionKey),
      hasOpenRouterKey,
      lastPulledSeq: meta.lastPulledSeq,
      prefs: reduceOps(ops).prefs,
      files,
      totalOps: ops.length,
      totalBytes,
    }
  }

  if (action === 'compact') {
    if (!cloudConfig) throw new Error('Cloud sync is not configured')
    const compact = await compactCloudLog({
      syncDir,
      config: cloudConfig,
      force: Boolean(payload?.force),
    })
    const { files, ops, totalBytes } = readAllOplogFiles(syncDir)
    const meta = getCloudSyncStatusMeta(syncDir)
    return {
      enabled: true,
      deviceId,
      syncDir,
      cloudUrl: cloudConfig.url,
      hasEncryptionKey: Boolean(cloudConfig.encryptionKey),
      hasOpenRouterKey,
      lastPulledSeq: meta.lastPulledSeq,
      compact,
      prefs: reduceOps(ops).prefs,
      files,
      totalOps: ops.length,
      totalBytes,
    }
  }

  if (action === 'status') {
    const { files, ops, totalBytes } = readAllOplogFiles(syncDir)
    const meta = getCloudSyncStatusMeta(syncDir)
    return {
      enabled: true,
      deviceId,
      syncDir,
      cloudUrl: cloudConfig?.url ?? null,
      hasEncryptionKey: Boolean(cloudConfig?.encryptionKey),
      hasOpenRouterKey,
      lastPulledSeq: meta.lastPulledSeq,
      prefs: reduceOps(ops).prefs,
      files,
      totalOps: ops.length,
      totalBytes,
    }
  }

  if (action === 'bootstrap') {
    const boot = await bootstrapOplogFromBased(based, syncDir)
    const { files, ops, totalBytes } = readAllOplogFiles(syncDir)
    const meta = getCloudSyncStatusMeta(syncDir)
    return {
      enabled: true,
      deviceId,
      syncDir,
      cloudUrl: cloudConfig?.url ?? null,
      hasEncryptionKey: Boolean(cloudConfig?.encryptionKey),
      hasOpenRouterKey,
      lastPulledSeq: meta.lastPulledSeq,
      ...boot,
      files,
      totalOps: ops.length,
      totalBytes,
    }
  }

  if (action === 'rebuild') {
    const cloud = cloudConfig
      ? await syncWithCloud({ syncDir, config: cloudConfig, fullPull: true })
      : null
    const result = await reconcileOplogIntoBased(based, syncDir, {
      rebuild: true,
    })
    const { files, totalBytes } = readAllOplogFiles(syncDir)
    const meta = getCloudSyncStatusMeta(syncDir)
    return {
      enabled: true,
      deviceId,
      syncDir,
      cloudUrl: cloudConfig?.url ?? null,
      hasEncryptionKey: Boolean(cloudConfig?.encryptionKey),
      hasOpenRouterKey,
      lastPulledSeq: cloud?.latestSeq ?? meta.lastPulledSeq,
      cloud,
      ...result,
      files,
      totalOps: result.opCount,
      totalBytes,
    }
  }

  const boot = await bootstrapOplogFromBased(based, syncDir)
  const cloud = cloudConfig
    ? await syncWithCloud({ syncDir, config: cloudConfig })
    : null
  const result =
    !cloud || cloud.pulled > 0
      ? await reconcileOplogIntoBased(based, syncDir, {
          rebuild: false,
          ...(cloud
            ? {
                onlyEntityKeys: new Set(cloud.touchedEntityKeys),
                onlySnippetUuids: new Set(cloud.touchedSnippetUuids),
              }
            : {}),
        })
      : null
  const { files, ops, totalBytes } = readAllOplogFiles(syncDir)
  const meta = getCloudSyncStatusMeta(syncDir)
  const reduced = reduceOps(ops)

  // Silently trim redundant history / deleted-item tombstones on D1 whenever all active devices are caught up
  const liveCount =
    reduced.entities.filter((e) => !e.deleted).length +
    reduced.snippets.filter((s) => !s.deleted).length +
    Object.keys(reduced.prefs).length
  if (
    cloudConfig &&
    ops.length >= 200 &&
    ops.length > Math.ceil(liveCount * 1.35)
  ) {
    void compactCloudLog({
      syncDir,
      config: cloudConfig,
      force: false,
    }).catch(() => {})
  }

  return {
    enabled: true,
    deviceId,
    syncDir,
    cloudUrl: cloudConfig?.url ?? null,
    hasEncryptionKey: Boolean(cloudConfig?.encryptionKey),
    hasOpenRouterKey,
    lastPulledSeq: cloud?.latestSeq ?? meta.lastPulledSeq,
    prefs: reduced.prefs,
    cloud,
    ...boot,
    ...(result ?? {
      opCount: ops.length,
      entitiesApplied: 0,
      snippetsCreated: 0,
      snippetsUpdated: 0,
      snippetsDeleted: 0,
    }),
    files,
    totalOps: result ? result.opCount : ops.length,
    totalBytes,
  }
}) satisfies BasedFunction<SyncOplogPayload | undefined>
