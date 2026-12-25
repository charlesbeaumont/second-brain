import type { EntityType } from '../../packages/core/entities.js'

const STORAGE_KEY = 'second-brain.mru-tags.v1'
const MAX_ENTRIES = 120

export type MruTagMap = Record<string, number>

export const mruTagKey = (type: EntityType, id: number): string =>
  `${type}:${id}`

export const loadMruTags = (): MruTagMap => {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    const out: MruTagMap = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = v
    }
    return out
  } catch {
    return {}
  }
}

export const recordMruTags = (
  prev: MruTagMap,
  keys: string[],
  now = Date.now(),
): MruTagMap => {
  if (keys.length === 0) return prev
  const next: MruTagMap = { ...prev }
  for (let i = 0; i < keys.length; i++) {
    next[keys[i]!] = now + i
  }
  const entries = Object.entries(next)
  if (entries.length > MAX_ENTRIES) {
    entries.sort((a, b) => b[1] - a[1])
    const trimmed: MruTagMap = {}
    for (const [k, v] of entries.slice(0, MAX_ENTRIES)) trimmed[k] = v
    saveMruTags(trimmed)
    return trimmed
  }
  saveMruTags(next)
  return next
}

const saveMruTags = (map: MruTagMap): void => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map))
  } catch {
    // Ignore storage quota errors
  }
}
