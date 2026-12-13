import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto'

export const E2EE_PREFIX = 'enc:v1:'
const NONCE_BYTES = 12
const TAG_BYTES = 16
const HEX64 = /^[0-9a-fA-F]{64}$/

export const generateEncryptionKey = (): string =>
  randomBytes(32).toString('hex')

/** Derives a 32-byte AES-256 key identically on Node and iOS CryptoKit. */
export const deriveAesKey = (secret: string): Buffer => {
  const trimmed = secret.trim()
  if (HEX64.test(trimmed)) return Buffer.from(trimmed, 'hex')
  return createHash('sha256').update(trimmed, 'utf8').digest()
}

/**
 * Encrypts a JSONL op payload with AES-256-GCM.
 * Wire layout matches Apple CryptoKit `AES.GCM.SealedBox.combined`:
 * `enc:v1:<base64(12-byte-nonce || ciphertext || 16-byte-tag)>`
 */
export const encryptOpPayload = (plaintext: string, secret: string): string => {
  const key = deriveAesKey(secret)
  const iv = randomBytes(NONCE_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ])
  const tag = cipher.getAuthTag()
  const combined = Buffer.concat([iv, encrypted, tag])
  return `${E2EE_PREFIX}${combined.toString('base64')}`
}

/**
 * Decrypts `enc:v1:...` payloads when an encryption key is configured, and passes
 * legacy plaintext JSONL lines through unchanged for zero-downtime migration.
 */
export const decryptOpPayload = (
  wire: string,
  secret?: string | null,
): string => {
  if (!wire.startsWith(E2EE_PREFIX)) return wire
  const keySecret = secret?.trim()
  if (!keySecret) {
    throw new Error(
      'Encrypted op received — enter your Encryption key in Settings',
    )
  }
  const combined = Buffer.from(wire.slice(E2EE_PREFIX.length), 'base64')
  if (combined.byteLength <= NONCE_BYTES + TAG_BYTES) {
    throw new Error('Invalid encrypted op payload')
  }
  const iv = combined.subarray(0, NONCE_BYTES)
  const tag = combined.subarray(combined.byteLength - TAG_BYTES)
  const ciphertext = combined.subarray(
    NONCE_BYTES,
    combined.byteLength - TAG_BYTES,
  )
  const decipher = createDecipheriv('aes-256-gcm', deriveAesKey(keySecret), iv)
  decipher.setAuthTag(tag)
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()])
  return plain.toString('utf8')
}
