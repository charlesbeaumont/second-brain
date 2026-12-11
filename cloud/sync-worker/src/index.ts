type Env = {
  DB: D1Database
  BRAIN_TOKEN: string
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

const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })

const sha256 = async (value: string): Promise<Uint8Array> => {
  const buf = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value),
  )
  return new Uint8Array(buf)
}

const isAuthorized = async (req: Request, env: Env): Promise<boolean> => {
  const expected = env.BRAIN_TOKEN?.trim()
  if (!expected) return false
  const header = req.headers.get('authorization') ?? ''
  if (!header.startsWith('Bearer ')) return false
  const given = header.slice(7).trim()
  if (!given) return false
  const [a, b] = await Promise.all([sha256(given), sha256(expected)])
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!
  return diff === 0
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
      let body: { ops?: PushOpInput[] }
      try {
        body = (await request.json()) as { ops?: PushOpInput[] }
      } catch {
        return json({ error: 'Invalid JSON body' }, 400)
      }

      const incoming = Array.isArray(body.ops) ? body.ops : []
      if (incoming.length === 0) {
        const latestSeq = await getLatestSeq(env.DB)
        return json({ latestSeq, inserted: 0 })
      }
      if (incoming.length > 500) {
        return json({ error: 'Max 500 ops per batch' }, 400)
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
          !op.payload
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
