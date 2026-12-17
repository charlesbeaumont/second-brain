import type { Authorize } from '@based'

// Local-first personal app (ADR-0003): no login wall locally, but fail closed
// to an explicit allowlist of Second Brain functions AND reject cross-origin
// browser requests from external websites (prevents CSRF / DNS-rebinding reads).
const ALLOWED_FUNCTIONS = new Set([
  'snippets',
  'entities',
  'capture-snippet',
  'capture-snippets',
  'update-snippet',
  'delete-snippet',
  'upsert-entity',
  'delete-entity',
  'destinations',
  'semantic-search',
  'suggest-tags',
  'backfill-embeddings',
  'sync-oplog',
])

const isAllowedOrigin = (origin: string | undefined): boolean => {
  if (!origin) return true // Non-browser local callers (Capture Launcher, MCP, curl)
  return (
    origin === 'tauri://localhost' ||
    origin === 'https://tauri.localhost' ||
    /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)
  )
}

const authorize: Authorize = async (_based, ctx, name) => {
  if (ctx.session?.authState?.type === 'based') return true
  if (!isAllowedOrigin(ctx.session?.origin)) return false
  return ALLOWED_FUNCTIONS.has(name)
}

export default authorize
