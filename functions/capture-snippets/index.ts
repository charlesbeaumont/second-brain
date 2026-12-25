import type { BasedFunction } from '@based'
import { captureSnippets, type CaptureItem } from '../capture.js'

export type CaptureSnippetsPayload = {
  items: CaptureItem[]
  createMissing?: boolean
}

const MAX_ITEMS = 100

export default (async (based, payload) => {
  if (!payload || !Array.isArray(payload.items) || payload.items.length === 0) {
    throw new Error('capture-snippets requires a non-empty items array')
  }
  if (payload.items.length > MAX_ITEMS) {
    throw new Error(`capture-snippets accepts at most ${MAX_ITEMS} items`)
  }
  const results = await captureSnippets(
    based,
    payload.items,
    payload.createMissing === true,
  )
  return { results }
}) satisfies BasedFunction<CaptureSnippetsPayload>
