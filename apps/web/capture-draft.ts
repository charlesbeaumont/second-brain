import {
  SNIPPET_KINDS,
  type SnippetKind,
} from '../../packages/core/entities.js'
import type { DraftTag } from './CapturePopover.js'

const STORAGE_KEY = 'second-brain:capture-draft:v1'

export type CaptureDraft = {
  body: string
  kind: SnippetKind
  tags: DraftTag[]
}

export const loadCaptureDraft = (): CaptureDraft | null => {
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (typeof raw?.body !== 'string' || !raw.body.trim()) return null
    return {
      body: raw.body,
      kind: SNIPPET_KINDS.includes(raw.kind) ? raw.kind : 'thought',
      tags: Array.isArray(raw.tags) ? raw.tags : [],
    }
  } catch {
    return null
  }
}

export const saveCaptureDraft = (draft: CaptureDraft): void => {
  try {
    if (draft.body.trim()) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(draft))
    } else {
      window.localStorage.removeItem(STORAGE_KEY)
    }
  } catch {
    // A full or blocked storage only costs the draft its safety net
  }
}

export const clearCaptureDraft = (): void =>
  saveCaptureDraft({ body: '', kind: 'thought', tags: [] })

export const returnToDraft = (failed: CaptureDraft): void => {
  const current = loadCaptureDraft()
  saveCaptureDraft(
    current
      ? { ...current, body: `${failed.body}\n\n${current.body}` }
      : failed,
  )
}
