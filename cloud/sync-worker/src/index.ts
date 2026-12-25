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

type DeviceRow = {
  dev: string
  last_seq: number
  updated_at: number
}

const MAX_POST_BYTES = 1_500_000
const MAX_BATCH_OPS = 500
const MAX_PAYLOAD_CHARS = 1_000_000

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

const getOpStats = async (
  db: D1Database,
): Promise<{ latestSeq: number; opCount: number }> => {
  const row = await db
    .prepare('SELECT COALESCE(MAX(seq), 0) AS latest, COUNT(*) AS cnt FROM ops')
    .first<{ latest: number; cnt: number }>()
  return {
    latestSeq: Number(row?.latest ?? 0),
    opCount: Number(row?.cnt ?? 0),
  }
}

const validateOpInput = (op: PushOpInput): boolean =>
  Boolean(
    op &&
    typeof op.id === 'string' &&
    typeof op.dev === 'string' &&
    typeof op.ts === 'number' &&
    typeof op.payload === 'string' &&
    op.id &&
    op.id.length <= 128 &&
    op.dev.length <= 128 &&
    op.payload &&
    op.payload.length <= MAX_PAYLOAD_CHARS,
  )

const recordDeviceWatermark = async (
  db: D1Database,
  dev: string,
  seq: number,
): Promise<void> => {
  const clean = dev.trim()
  if (!clean || clean.length > 128) return
  try {
    await db
      .prepare(
        `INSERT INTO devices (dev, last_seq, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(dev) DO UPDATE SET
           last_seq = MAX(devices.last_seq, excluded.last_seq),
           updated_at = excluded.updated_at`,
      )
      .bind(clean, Math.max(0, Math.floor(seq)), Date.now())
      .run()
  } catch {
    // Allow reads to proceed even before devices table migration runs
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!(await isAuthorized(request, env))) {
      return json({ error: 'Unauthorized' }, 401)
    }

    const url = new URL(request.url)

    if (request.method === 'GET' && url.pathname === '/health') {
      const { latestSeq, opCount } = await getOpStats(env.DB)
      let devices: Array<{ dev: string; lastSeq: number; updatedAt: number }> =
        []
      try {
        const devRows = await env.DB.prepare(
          'SELECT dev, last_seq, updated_at FROM devices ORDER BY updated_at DESC',
        ).all<DeviceRow>()
        devices = (devRows.results ?? []).map((r) => ({
          dev: r.dev,
          lastSeq: Number(r.last_seq),
          updatedAt: Number(r.updated_at),
        }))
      } catch {
        devices = []
      }
      return json({ ok: true, latestSeq, opCount, devices })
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
      const devParam = url.searchParams.get('dev')?.trim() ?? ''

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

      if (devParam && !hasMore) {
        await recordDeviceWatermark(env.DB, devParam, latestSeq)
      }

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
        if (!validateOpInput(op)) {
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
