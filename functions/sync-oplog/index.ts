import type { BasedFunction } from '@based'
import {
  clearStoredCloudAuth,
  getCloudConfig,
  getCloudSyncStatusMeta,
  saveStoredCloudAuth,
  syncWithCloud,
  verifyCloudConnection,
} from '../cloud-sync.js'
import {
  bootstrapOplogFromBased,
  getDeviceId,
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
    | 'config-save'
    | 'config-clear'
  syncDir?: string
  url?: string
  token?: string
}

export default (async (based, payload) => {
  const action = payload?.action ?? 'sync'
  const syncDir = resolveSyncDir(payload?.syncDir)
  const deviceId = getDeviceId(syncDir ?? undefined)

  if (!syncDir) {
    return {
      enabled: false,
      deviceId,
      syncDir: null,
      cloudUrl: null,
      lastPulledSeq: 0,
      files: [],
      totalOps: 0,
      totalBytes: 0,
    }
  }

  if (action === 'config-save') {
    const url = payload?.url?.trim() ?? ''
    const token = payload?.token?.trim() ?? ''
    if (!url || !token) {
      throw new Error('Sync URL and Secret Token are required')
    }
    const config = { url, token }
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
      lastPulledSeq: 0,
      files,
      totalOps: ops.length,
      totalBytes,
    }
  }

  const cloudConfig = await getCloudConfig(based, syncDir)

  if (action === 'status') {
    const { files, ops, totalBytes } = readAllOplogFiles(syncDir)
    const meta = getCloudSyncStatusMeta(syncDir)
    return {
      enabled: true,
      deviceId,
      syncDir,
      cloudUrl: cloudConfig?.url ?? null,
      lastPulledSeq: meta.lastPulledSeq,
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
      ? await reconcileOplogIntoBased(based, syncDir, { rebuild: false })
      : null
  const { files, ops, totalBytes } = readAllOplogFiles(syncDir)
  const meta = getCloudSyncStatusMeta(syncDir)
  return {
    enabled: true,
    deviceId,
    syncDir,
    cloudUrl: cloudConfig?.url ?? null,
    lastPulledSeq: cloud?.latestSeq ?? meta.lastPulledSeq,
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
