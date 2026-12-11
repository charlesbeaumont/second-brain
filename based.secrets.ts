import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { BasedSecrets } from '@based'

const readEnvFileKey = (envPath: string, key: string): string => {
  if (!existsSync(envPath)) return ''
  const lines = readFileSync(envPath, 'utf8').split('\n')
  for (const raw of lines) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq === -1) continue
    if (line.slice(0, eq).trim() === key) {
      return line
        .slice(eq + 1)
        .trim()
        .replace(/^['"]|['"]$/g, '')
    }
  }
  return ''
}

const resolveEnvKey = (key: string): string => {
  const dataDir = process.env.SECOND_BRAIN_DATA_DIR?.trim()
  return (
    process.env[key]?.trim() ||
    (dataDir ? readEnvFileKey(join(dataDir, '.env'), key) : '') ||
    readEnvFileKey(join(process.cwd(), '.env'), key)
  )
}

export default (async (env) => {
  if (env === 'test') {
    return {
      OPENROUTER_API_KEY: '',
      SECOND_BRAIN_SYNC_URL: '',
      SECOND_BRAIN_SYNC_TOKEN: '',
    }
  }
  return {
    OPENROUTER_API_KEY: resolveEnvKey('OPENROUTER_API_KEY'),
    SECOND_BRAIN_SYNC_URL: resolveEnvKey('SECOND_BRAIN_SYNC_URL'),
    SECOND_BRAIN_SYNC_TOKEN: resolveEnvKey('SECOND_BRAIN_SYNC_TOKEN'),
  }
}) satisfies BasedSecrets
