type Env = {
  DB: D1Database
  BRAIN_TOKEN: string
  BRAIN_TOKEN_PREVIOUS?: string
}

type OpRow = {
  seq: number
  id: string
  dev: string
  ts: number
  payload: string
}

type PushOpInput = {
  id: string
  dev: string
  ts: number
  payload: string
}

const MAX_POST_BYTES = 256 * 1024
const MAX_BATCH_OPS = 500
const MAX_PAYLOAD_CHARS = 64 * 1024

const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'strict-transport-security': 'max-age=31536000; includeSubDomains',
    },
  })

const sha256 = async (value: string): Promise<Uint8Array> => {
  const buf = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value),
  )
  return new Uint8Array(buf)
}

const constantTimeMatch = async (a: string, b: string): Promise<boolean> => {
  const [da, db] = await Promise.all([sha256(a), sha256(b)])
  let diff = 0
  for (let i = 0; i < da.length; i++) diff |= da[i]! ^ db[i]!
  return diff === 0
}

const isAuthorized = async (req: Request, env: Env): Promise<boolean> => {
  const primary = env.BRAIN_TOKEN?.trim()
  if (!primary) return false
  const header = req.headers.get('authorization') ?? ''
  if (!header.startsWith('Bearer ')) return false
  const given = header.slice(7).trim()
  if (!given) return false
  if (await constantTimeMatch(given, primary)) return true
  const previous = env.BRAIN_TOKEN_PREVIOUS?.trim()
  if (previous && (await constantTimeMatch(given, previous))) return true
  return false
}

const getLatestSeq = async (db: D1Database): Promise<number> => {
  const row = await db
    .prepare('SELECT COALESCE(MAX(seq), 0) AS latest FROM ops')
    .first<{ latest: number }>()
  return Number(row?.latest ?? 0)
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!(await isAuthorized(request, env))) {
      return json({ error: 'Unauthorized' }, 401)
    }

    const url = new URL(request.url)

    if (request.method === 'GET' && url.pathname === '/health') {
      const latestSeq = await getLatestSeq(env.DB)
      return json({ ok: true, latestSeq })
    }

    if (request.method === 'GET' && url.pathname === '/ops') {
      const sinceRaw = Number(url.searchParams.get('since') ?? '0')
      const since =
        Number.isFinite(sinceRaw) && sinceRaw >= 0 ? Math.floor(sinceRaw) : 0
      const limitRaw = Number(url.searchParams.get('limit') ?? '2000')
      const limit = Math.min(
        Math.max(Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 2000, 1),
        2000,
      )

      const result = await env.DB.prepare(
        'SELECT seq, id, dev, ts, payload FROM ops WHERE seq > ? ORDER BY seq ASC LIMIT ?',
      )
        .bind(since, limit + 1)
        .all<OpRow>()

      const rows = result.results ?? []
      const hasMore = rows.length > limit
      const ops = hasMore ? rows.slice(0, limit) : rows
      const latestSeq =
        ops.length > 0 ? ops[ops.length - 1]!.seq : await getLatestSeq(env.DB)

      return json({ ops, latestSeq, hasMore })
    }

    if (request.method === 'POST' && url.pathname === '/ops') {
      const contentLength = Number(request.headers.get('content-length') ?? '0')
      if (Number.isFinite(contentLength) && contentLength > MAX_POST_BYTES) {
        return json({ error: 'Payload too large' }, 413)
      }

      const rawText = await request.text()
      if (new TextEncoder().encode(rawText).byteLength > MAX_POST_BYTES) {
        return json({ error: 'Payload too large' }, 413)
      }

      let body: { ops?: PushOpInput[] }
      try {
        body = JSON.parse(rawText) as { ops?: PushOpInput[] }
      } catch {
        return json({ error: 'Invalid JSON body' }, 400)
      }

      const incoming = Array.isArray(body.ops) ? body.ops : []
      if (incoming.length === 0) {
        const latestSeq = await getLatestSeq(env.DB)
        return json({ latestSeq, inserted: 0 })
      }
      if (incoming.length > MAX_BATCH_OPS) {
        return json({ error: `Max ${MAX_BATCH_OPS} ops per batch` }, 400)
      }

      const stmt = env.DB.prepare(
        'INSERT OR IGNORE INTO ops (id, dev, ts, payload) VALUES (?, ?, ?, ?)',
      )
      const batch: D1PreparedStatement[] = []
      for (const op of incoming) {
        if (
          !op ||
          typeof op.id !== 'string' ||
          typeof op.dev !== 'string' ||
          typeof op.ts !== 'number' ||
          typeof op.payload !== 'string' ||
          !op.id ||
          op.id.length > 128 ||
          op.dev.length > 128 ||
          !op.payload ||
          op.payload.length > MAX_PAYLOAD_CHARS
        ) {
          return json({ error: 'Invalid op entry' }, 400)
        }
        batch.push(stmt.bind(op.id, op.dev, Math.round(op.ts), op.payload))
      }

      const results = await env.DB.batch(batch)
      let inserted = 0
      for (const r of results) inserted += r.meta?.changes ?? 0
      const latestSeq = await getLatestSeq(env.DB)
      return json({ latestSeq, inserted })
    }

    return json({ error: 'Not found' }, 404)
  },
} satisfies ExportedHandler<Env>
