import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
} from 'node:fs'
import { join } from 'node:path'

const KEEP_DAYS = 14
const DAILY = /^daily-\d{4}-\d{2}-\d{2}$/

const dayName = (now: Date): string => {
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  return `daily-${now.getFullYear()}-${mm}-${dd}`
}

// Copies the op log, not the database: the log is append-only, so a copy taken
// while the app is writing is still complete, and the database rebuilds from it.
export const backupOplogOncePerDay = (
  syncDir: string,
  backupDir: string,
  now = new Date(),
): boolean => {
  const events = join(syncDir, 'events')
  const target = join(backupDir, dayName(now))
  if (!existsSync(events) || existsSync(target)) return false

  mkdirSync(backupDir, { recursive: true, mode: 0o700 })
  const partial = `${target}.partial`
  rmSync(partial, { recursive: true, force: true })
  cpSync(events, join(partial, 'events'), { recursive: true })
  renameSync(partial, target)

  const daily = readdirSync(backupDir)
    .filter((name) => DAILY.test(name))
    .sort()
  for (const name of daily.slice(0, -KEEP_DAYS)) {
    rmSync(join(backupDir, name), { recursive: true, force: true })
  }
  return true
}
