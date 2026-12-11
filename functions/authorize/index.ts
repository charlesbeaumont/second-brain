import type { Authorize } from '@based'

// Local-first personal app (ADR-0003): no login wall locally, but still fail
// closed to an explicit allowlist of Second Brain functions so raw DB or admin
// built-ins are never exposed to arbitrary callers.
const ALLOWED_FUNCTIONS = new Set([
  'snippets',
  'entities',
  'capture-snippet',
  'update-snippet',
  'delete-snippet',
  'upsert-entity',
  'delete-entity',
  'destinations',
  'semantic-search',
  'backfill-embeddings',
  'sync-oplog',
])

const authorize: Authorize = async (_based, ctx, name) => {
  if (ctx.session?.authState?.type === 'based') return true
  return ALLOWED_FUNCTIONS.has(name)
}

export default authorize
