import type { BasedFunction } from '@based'
import { appendLocalOps, makeOpBase, resolveSyncDir } from '../oplog-io.js'

export type DeleteSnippetPayload = {
  id: number
}

export default (async (based, payload) => {
  if (!payload || !Number.isInteger(payload.id) || payload.id <= 0) {
    throw new Error('delete-snippet requires a valid snippet id')
  }

  const existing = await based.db
    .query('snippet', payload.id)
    .include('id', 'uuid', 'requestId')
    .get()
  if (!existing) throw new Error(`Snippet not found: ${payload.id}`)

  based.db.delete('snippet', payload.id)
  await based.db.drain()

  const uuid = existing.uuid?.trim() || existing.requestId?.trim()
  if (uuid && resolveSyncDir()) {
    appendLocalOps([{ ...makeOpBase(), op: 'snippet.delete', uuid }])
  }

  return { deleted: true, id: payload.id }
}) satisfies BasedFunction<DeleteSnippetPayload>
