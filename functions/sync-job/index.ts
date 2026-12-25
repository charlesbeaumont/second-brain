import { existsSync, mkdirSync, watch, type FSWatcher } from 'node:fs'
import { join } from 'node:path'
import type { BasedJobFunction } from '@based'
import { getCloudConfig, syncAndApply } from '../cloud-sync.js'
import { getDeviceId, PUSH_DEBOUNCE_MS, resolveSyncDir } from '../oplog-io.js'

const syncJob: BasedJobFunction = (based) => {
  const syncDir = resolveSyncDir()
  if (!syncDir) return () => {}

  const deviceId = getDeviceId(syncDir)
  const eventsDir = join(syncDir, 'events')
  mkdirSync(eventsDir, { recursive: true })

  let stopped = false
  let syncing = false
  let pendingFollowUp = false
  let pushTimer: ReturnType<typeof setTimeout> | undefined
  let watcher: FSWatcher | undefined

  const isOwnShard = (filename: string): boolean =>
    filename === `${deviceId}.jsonl` ||
    (filename.startsWith(`${deviceId}-`) && filename.endsWith('.jsonl'))

  const runSync = async () => {
    if (stopped) return
    if (syncing) {
      pendingFollowUp = true
      return
    }
    syncing = true
    try {
      const config = await getCloudConfig(based, syncDir)
      await syncAndApply(based, { syncDir, config })
    } catch (err) {
      console.warn(
        'Cloudflare oplog sync failed:',
        err instanceof Error ? err.message : err,
      )
    } finally {
      syncing = false
      if (pendingFollowUp && !stopped) {
        pendingFollowUp = false
        scheduleDebouncedPush()
      }
    }
  }

  const scheduleDebouncedPush = () => {
    if (stopped) return
    if (pushTimer) clearTimeout(pushTimer)
    pushTimer = setTimeout(() => {
      pushTimer = undefined
      void runSync()
    }, PUSH_DEBOUNCE_MS)
  }

  // Watch local events/ on disk so writes from any Based function bundle
  // reliably schedule a fast debounced push to Cloudflare D1.
  if (existsSync(eventsDir)) {
    watcher = watch(eventsDir, (_eventType, filename) => {
      if (!filename || !isOwnShard(filename)) return
      scheduleDebouncedPush()
    })
  }

  // Initial sync shortly after boot once schema & db are ready
  const bootTimer = setTimeout(() => {
    void runSync()
  }, 1500)

  return () => {
    stopped = true
    clearTimeout(bootTimer)
    if (pushTimer) clearTimeout(pushTimer)
    watcher?.close()
  }
}

export default syncJob
