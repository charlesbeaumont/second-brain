import { join } from 'node:path'
import type { BasedJobFunction } from '@based'
import { backupOplogOncePerDay } from '../backup.js'
import { resolveSyncDir } from '../oplog-io.js'

const HOUR_MS = 60 * 60_000

const backupJob: BasedJobFunction = () => {
  const syncDir = resolveSyncDir()
  const dataDir = process.env.SECOND_BRAIN_DATA_DIR?.trim()
  if (!syncDir || !dataDir) return () => {}

  const run = () => {
    try {
      backupOplogOncePerDay(syncDir, join(dataDir, 'backups'))
    } catch (err) {
      console.warn(
        'Daily backup failed:',
        err instanceof Error ? err.message : err,
      )
    }
  }
  run()
  const timer = setInterval(run, HOUR_MS)
  return () => clearInterval(timer)
}

export default backupJob
