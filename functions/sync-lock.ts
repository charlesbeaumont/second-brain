import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  statSync,
  writeSync,
} from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const LOCK_FILE = 'sync.lock'
const STALE_MS = 10 * 60_000
const POLL_MS = 50

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM'
  }
}

const isStale = (path: string): boolean => {
  try {
    const age = Date.now() - statSync(path).mtimeMs
    if (age > STALE_MS) return true
    const pid = Number(readFileSync(path, 'utf8'))
    // A lock whose pid is not written yet belongs to a sync that just started
    return pid > 0 ? !isAlive(pid) : age > 1000
  } catch {
    return false
  }
}

// Each Based function is its own bundle, so module state cannot serialize the job and manual syncs
export const withSyncLock = async <T>(
  syncDir: string,
  run: () => Promise<T>,
  waitMs = 90_000,
): Promise<T> => {
  mkdirSync(syncDir, { recursive: true })
  const path = join(syncDir, LOCK_FILE)
  const deadline = Date.now() + waitMs
  for (;;) {
    try {
      const fd = openSync(path, 'wx', 0o600)
      writeSync(fd, String(process.pid))
      closeSync(fd)
      break
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
    }
    if (isStale(path)) {
      rmSync(path, { force: true })
      continue
    }
    if (Date.now() > deadline) throw new Error('Another sync is still running')
    await sleep(POLL_MS)
  }
  try {
    return await run()
  } finally {
    rmSync(path, { force: true })
  }
}
