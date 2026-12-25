import type { BasedFunction } from '@based'
import { reduceOps } from '../../packages/core/oplog.js'
import {
  clearStoredCloudAuth,
  getCloudConfig,
  getCloudSyncStatusMeta,
  saveStoredCloudAuth,
  syncAndApply,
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
  resolveSyncDir,
} from '../oplog-io.js'

export type SyncOplogPayload = {
  action?:
    | 'status'
    | 'sync'
    | 'bootstrap'
    | 'rebuild'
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
}

const NOTHING_APPLIED = {
  entitiesApplied: 0,
  snippetsCreated: 0,
  snippetsUpdated: 0,
  snippetsDeleted: 0,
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

    const { boot, cloud, applied } = await syncAndApply(based, {
      syncDir,
      config,
      fullPull: true,
    })
    const { files, ops, totalBytes } = readAllOplogFiles(syncDir)
    return {
      enabled: true,
      deviceId,
      syncDir,
      cloudUrl: cloud?.url ?? null,
      hasEncryptionKey: Boolean(encryptionKey),
      hasOpenRouterKey,
      lastPulledSeq: getCloudSyncStatusMeta(syncDir).lastPulledSeq,
      cloud,
      ...boot,
      ...NOTHING_APPLIED,
      ...applied,
      files,
      totalOps: ops.length,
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
    const { cloud, applied } = await syncAndApply(based, {
      syncDir,
      config: cloudConfig,
      fullPull: true,
      rebuild: true,
    })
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
      cloud,
      ...NOTHING_APPLIED,
      ...applied,
      files,
      totalOps: ops.length,
      totalBytes,
    }
  }

  const {
    boot,
    cloud,
    applied: result,
  } = await syncAndApply(based, { syncDir, config: cloudConfig })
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
    cloud,
    ...boot,
    ...NOTHING_APPLIED,
    opCount: ops.length,
    ...result,
    files,
    totalOps: ops.length,
    totalBytes,
  }
}) satisfies BasedFunction<SyncOplogPayload | undefined>
