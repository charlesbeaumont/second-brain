import { execFileSync } from 'node:child_process'

const SERVICE = 'com.charlesbeaumont.second-brain'

const isKeychainEnabled = (): boolean =>
  process.platform === 'darwin' &&
  Boolean(process.env.SECOND_BRAIN_DATA_DIR?.trim()) &&
  process.env.SECOND_BRAIN_DISABLE_KEYCHAIN !== '1'

export const readKeychainSecret = (account: string): string | null => {
  if (!isKeychainEnabled()) return null
  try {
    const out = execFileSync(
      '/usr/bin/security',
      ['find-generic-password', '-s', SERVICE, '-a', account, '-w'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim()
    return out.length > 0 ? out : null
  } catch {
    return null
  }
}

export const writeKeychainSecret = (
  account: string,
  value: string,
): boolean => {
  if (!isKeychainEnabled()) return false
  const trimmed = value.trim()
  if (!trimmed) {
    deleteKeychainSecret(account)
    return true
  }
  execFileSync(
    '/usr/bin/security',
    ['add-generic-password', '-U', '-s', SERVICE, '-a', account, '-w', trimmed],
    { stdio: ['ignore', 'ignore', 'ignore'] },
  )
  return true
}

export const deleteKeychainSecret = (account: string): void => {
  if (!isKeychainEnabled()) return
  try {
    execFileSync(
      '/usr/bin/security',
      ['delete-generic-password', '-s', SERVICE, '-a', account],
      { stdio: ['ignore', 'ignore', 'ignore'] },
    )
  } catch {
    // Already absent
  }
}
