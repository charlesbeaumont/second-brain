import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { BasedTestFunction } from '@based'
import {
  syncAndApply,
  syncWithCloud,
  verifyCloudConnection,
} from '../../functions/cloud-sync.js'
import {
  decryptOpPayload,
  E2EE_PREFIX,
  encryptOpPayload,
  generateEncryptionKey,
} from '../../functions/crypto.js'
import {
  appendLocalOps,
  getDeviceId,
  shardFilename,
} from '../../functions/oplog-io.js'
import { withSyncLock } from '../../functions/sync-lock.js'
import {
  deviceIdFromFilename,
  parseJsonlOps,
  reduceOps,
  serializeOp,
  type BrainOp,
} from '../../packages/core/oplog.js'

const makeMockCloudflareD1Fetch = (
  validToken: string,
  limits = { payloadChars: Infinity, postBytes: Infinity },
) => {
  type Row = {
    seq: number
    id: string
    dev: string
    ts: number
    payload: string
  }
  const rows: Row[] = []
  const seen = new Set<string>()
  const devices = new Map<string, { lastSeq: number; updatedAt: number }>()
  let nextSeq = 1

  const insert = (op: Omit<Row, 'seq'>): boolean => {
    if (seen.has(op.id)) return false
    seen.add(op.id)
    rows.push({ seq: nextSeq++, ...op })
    return true
  }

  const latestSeqOf = (): number =>
    rows.length > 0 ? rows[rows.length - 1]!.seq : 0

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.toString())
    const method = init?.method ?? 'GET'
    const headers = new Headers(init?.headers)

    if (headers.get('Authorization') !== `Bearer ${validToken}`) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
      })
    }

    if (method === 'GET' && url.pathname === '/health') {
      return new Response(
        JSON.stringify({
          ok: true,
          latestSeq: latestSeqOf(),
          opCount: rows.length,
          devices: Array.from(devices.entries()).map(([dev, meta]) => ({
            dev,
            ...meta,
          })),
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }

    if (method === 'GET' && url.pathname === '/ops') {
      const since = Number(url.searchParams.get('since') ?? '0')
      const limit = Number(url.searchParams.get('limit') ?? '2000')
      const dev = url.searchParams.get('dev')?.trim() ?? ''
      const matching = rows.filter((r) => r.seq > since)
      const hasMore = matching.length > limit
      const slice = hasMore ? matching.slice(0, limit) : matching
      const latestSeq =
        slice.length > 0 ? slice[slice.length - 1]!.seq : latestSeqOf()
      if (dev && !hasMore) {
        const prev = devices.get(dev)?.lastSeq ?? 0
        devices.set(dev, {
          lastSeq: Math.max(prev, latestSeq),
          updatedAt: Date.now(),
        })
      }
      return new Response(JSON.stringify({ ops: slice, latestSeq, hasMore }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }

    if (method === 'POST' && url.pathname === '/ops') {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        ops: Array<Omit<Row, 'seq'>>
      }
      if (Buffer.byteLength(String(init?.body)) > limits.postBytes) {
        return new Response('Payload too large', { status: 413 })
      }
      if (body.ops.some((op) => op.payload.length > limits.payloadChars)) {
        return new Response('Invalid op entry', { status: 400 })
      }
      let inserted = 0
      for (const op of body.ops ?? []) {
        if (insert(op)) inserted++
      }
      return new Response(
        JSON.stringify({ latestSeq: latestSeqOf(), inserted }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }

    return new Response('not found', { status: 404 })
  }

  return { rows, devices, insert, fetchImpl }
}

export default (async (based, t) => {
  await t.test(
    'pure op-CRDT reducer merges concurrent multi-device edits commutatively',
    async () => {
      const macOps: BrainOp[] = [
        {
          id: 'op-1',
          ts: 1000,
          dev: 'mac-work-1111aaaa',
          op: 'entity.upsert',
          entityType: 'topic',
          slug: 'product',
          name: 'Product',
        },
        {
          id: 'op-2',
          ts: 1001,
          dev: 'mac-work-1111aaaa',
          op: 'snippet.create',
          uuid: 'snip-1',
          body: 'Pricing tiers need a decision',
          kind: 'thread',
          status: 'open',
          createdAt: 1001,
        },
        {
          id: 'op-3',
          ts: 2000,
          dev: 'mac-work-1111aaaa',
          op: 'snippet.addTag',
          uuid: 'snip-1',
          entityType: 'topic',
          slug: 'product',
        },
      ]

      const iosOps: BrainOp[] = [
        {
          id: 'op-4',
          ts: 1500,
          dev: 'iphone-2222bbbb',
          op: 'entity.upsert',
          entityType: 'person',
          slug: 'marcus',
          name: 'Marcus',
        },
        {
          id: 'op-5',
          ts: 2100,
          dev: 'iphone-2222bbbb',
          op: 'snippet.addTag',
          uuid: 'snip-1',
          entityType: 'person',
          slug: 'marcus',
        },
        {
          id: 'op-6',
          ts: 2200,
          dev: 'iphone-2222bbbb',
          op: 'snippet.setStatus',
          uuid: 'snip-1',
          status: 'resolved',
          resolvedAt: 2200,
        },
      ]

      const forward = reduceOps([...macOps, ...iosOps])
      const reversed = reduceOps([...iosOps, ...macOps])

      t.deepEqual(forward, reversed)
      t.equal(forward.snippets.length, 1)
      t.equal(forward.snippets[0]?.status, 'resolved')
      t.deepEqual(forward.snippets[0]?.tags, [
        ['person', 'marcus'],
        ['topic', 'product'],
      ])
    },
  )

  await t.test(
    'assigns unique persisted device IDs across separate machines and shards monthly',
    async () => {
      const prevDev = process.env.SECOND_BRAIN_DEVICE_ID
      delete process.env.SECOND_BRAIN_DEVICE_ID
      const dirA = mkdtempSync(join(tmpdir(), 'sb-mac-a-'))
      const dirB = mkdtempSync(join(tmpdir(), 'sb-mac-b-'))
      try {
        const idA = getDeviceId(dirA)
        const idB = getDeviceId(dirB)
        t.ok(idA.startsWith('mac-'))
        t.ok(idB.startsWith('mac-'))
        t.notEqual(idA, idB)
        t.equal(getDeviceId(dirA), idA)
        t.ok(existsSync(join(dirA, 'device-id')))

        const shard = shardFilename(idA, Date.UTC(2026, 11, 6))
        t.equal(shard, `${idA}-2026-12.jsonl`)
      } finally {
        if (prevDev !== undefined) process.env.SECOND_BRAIN_DEVICE_ID = prevDev
        rmSync(dirA, { recursive: true, force: true })
        rmSync(dirB, { recursive: true, force: true })
      }
    },
  )

  await t.test(
    'syncs delta ops over Cloudflare D1 Worker API with monotonic seq, idempotent push, and full DB rebuild',
    async () => {
      const syncDir = mkdtempSync(join(tmpdir(), 'sb-oplog-test-'))
      const prevSyncDir = process.env.SECOND_BRAIN_SYNC_DIR
      const prevDeviceId = process.env.SECOND_BRAIN_DEVICE_ID
      process.env.SECOND_BRAIN_SYNC_DIR = syncDir
      process.env.SECOND_BRAIN_DEVICE_ID = 'mac-work-a1b2c3d4'

      try {
        const person = await based.call('upsert-entity', {
          type: 'person',
          name: 'Elena Test',
          role: 'VP Product',
        })
        const created = await based.call('capture-snippet', {
          body: 'Mac capture verbatim in Nederlands',
          kind: 'thread',
          people: [person.id],
          capturedAt: Date.parse('2026-11-15T10:00:00Z'),
        })

        const eventFiles = readdirSync(join(syncDir, 'events'))
        t.equal(eventFiles.length, 1)
        const macShard = eventFiles[0]!
        t.ok(/^mac-work-a1b2c3d4-\d{4}-\d{2}\.jsonl$/.test(macShard))

        const macLog = readFileSync(join(syncDir, 'events', macShard), 'utf8')
        t.ok(macLog.includes('Mac capture verbatim in Nederlands'))
        t.ok(!macLog.includes('embedding'))

        const mockD1 = makeMockCloudflareD1Fetch('secret-token-123')
        const cloudConfig = {
          url: 'https://second-brain-sync.example.workers.dev',
          token: 'secret-token-123',
        }

        const health = await verifyCloudConnection(
          cloudConfig,
          mockD1.fetchImpl,
        )
        t.equal(health.latestSeq, 0)

        // Initial push uploads local Mac ops
        const firstPush = await syncWithCloud({
          syncDir,
          config: cloudConfig,
          fetchImpl: mockD1.fetchImpl,
        })
        t.ok(firstPush.pushed >= 2)
        t.equal(firstPush.pulled, 0)
        t.equal(firstPush.latestSeq, mockD1.rows.length)

        // Second idle sync transfers 0 ops
        const idleSync = await syncWithCloud({
          syncDir,
          config: cloudConfig,
          fetchImpl: mockD1.fetchImpl,
        })
        t.equal(idleSync.pushed, 0)
        t.equal(idleSync.pulled, 0)

        // Simulate iPhone pushing 3 ops straight to D1
        const iosOps: BrainOp[] = [
          {
            id: 'ios11111',
            ts: Date.now() + 10,
            dev: 'iphone-99887766',
            op: 'entity.upsert',
            entityType: 'project',
            slug: 'mobile-sync',
            name: 'Mobile Sync',
            scope: 'work',
            status: 'active',
          },
          {
            id: 'ios22222',
            ts: Date.now() + 20,
            dev: 'iphone-99887766',
            op: 'snippet.addTag',
            uuid: created.uuid!,
            entityType: 'project',
            slug: 'mobile-sync',
          },
          {
            id: 'iossnip99001',
            ts: Date.now() + 30,
            dev: 'iphone-99887766',
            op: 'snippet.create',
            uuid: 'iossnip99001',
            body: 'Captured from iPhone while walking',
            kind: 'decision',
            createdAt: Date.parse('2026-12-01T08:30:00Z'),
            tags: [['project', 'mobile-sync']],
          },
        ]
        for (const op of iosOps) {
          mockD1.insert({
            id: op.id,
            dev: op.dev,
            ts: Math.round(op.ts),
            payload: serializeOp(op),
          })
        }

        // Delta pull fetches ONLY the 3 new iPhone ops
        const pullRes = await syncWithCloud({
          syncDir,
          config: cloudConfig,
          fetchImpl: mockD1.fetchImpl,
        })
        t.equal(pullRes.pulled, 3)
        t.equal(pullRes.pushed, 0)

        // Reconcile pulled iPhone ops into Based DB
        const synced = await based.call('sync-oplog', {
          action: 'sync',
          syncDir,
        })
        t.equal(synced.enabled, true)

        const iosNode = await t.until(
          based.db
            .query('snippet', { uuid: 'iossnip99001' })
            .include('body', 'kind', 'projects.slug'),
          (n) => n?.body === 'Captured from iPhone while walking',
        )
        t.equal(iosNode.kind, 'decision')
        t.equal(iosNode.projects[0]?.slug, 'mobile-sync')

        const macMerged = await t.until(
          based.db
            .query('snippet', { uuid: created.uuid! })
            .include('people.slug', 'projects.slug'),
          (n) => Boolean(n?.projects.some((p) => p.slug === 'mobile-sync')),
        )
        t.equal(macMerged.people[0]?.slug, 'elena-test')

        // Full disaster-recovery rebuild from D1 log alone
        const rebuilt = await based.call('sync-oplog', {
          action: 'rebuild',
          syncDir,
        })
        t.equal(rebuilt.enabled, true)
        t.ok('snippetsCreated' in rebuilt && rebuilt.snippetsCreated >= 2)

        const rebuiltIos = await t.until(
          based.db
            .query('snippet', { uuid: 'iossnip99001' })
            .include('body', 'createdAt', 'projects.slug'),
        )
        t.equal(rebuiltIos.body, 'Captured from iPhone while walking')
        t.equal(rebuiltIos.createdAt, Date.parse('2026-12-01T08:30:00Z'))
        t.equal(rebuiltIos.projects[0]?.slug, 'mobile-sync')
      } finally {
        if (prevSyncDir === undefined) delete process.env.SECOND_BRAIN_SYNC_DIR
        else process.env.SECOND_BRAIN_SYNC_DIR = prevSyncDir
        if (prevDeviceId === undefined)
          delete process.env.SECOND_BRAIN_DEVICE_ID
        else process.env.SECOND_BRAIN_DEVICE_ID = prevDeviceId
        rmSync(syncDir, { recursive: true, force: true })
      }
    },
  )

  await t.test(
    'compact v2 JSONL round-trips losslessly, omits dev/defaults, and parses legacy v1 lines',
    async () => {
      const sample: BrainOp[] = [
        {
          id: 'a1b2c3d4',
          ts: 1781638130000,
          dev: 'mac-work-1234',
          op: 'entity.upsert',
          entityType: 'project',
          slug: 'atlas',
          name: 'Atlas',
          scope: 'work',
          status: 'active',
        },
        {
          id: 'snip12345678',
          ts: 1781638130000,
          dev: 'mac-work-1234',
          op: 'snippet.create',
          uuid: 'snip12345678',
          body: 'Shipped v1 milestone',
          kind: 'thought',
          status: 'open',
          createdAt: 1781638130000,
          tags: [['project', 'atlas']],
        },
        {
          id: 'e5f6a7b8',
          ts: 1781638200000,
          dev: 'mac-work-1234',
          op: 'snippet.addTag',
          uuid: 'snip12345678',
          entityType: 'topic',
          slug: 'architecture',
        },
      ]

      const v2Text = sample.map(serializeOp).join('\n')
      t.ok(!v2Text.includes('mac-work-1234'))
      t.ok(!v2Text.includes('"thought"'))
      t.ok(!v2Text.includes('"open"'))
      t.ok(v2Text.includes('"j:atlas"'))

      const devFromFile = deviceIdFromFilename('mac-work-1234-2026-12.jsonl')
      t.equal(devFromFile, 'mac-work-1234')

      const parsedV2 = parseJsonlOps(v2Text, devFromFile)
      t.deepEqual(reduceOps(parsedV2), reduceOps(sample))

      const legacyLine = JSON.stringify(sample[1])
      const parsedMixed = parseJsonlOps(`${legacyLine}\n${v2Text}`, devFromFile)
      t.deepEqual(reduceOps(parsedMixed), reduceOps(sample))
    },
  )

  await t.test(
    'client-side AES-256-GCM E2EE encrypts payloads before D1 push and decrypts on pull',
    async () => {
      const key = generateEncryptionKey()
      const plain = JSON.stringify({
        o: 'sc',
        t: 1700000000000,
        u: 'abc',
        b: 'Secret note',
      })
      const encrypted = encryptOpPayload(plain, key)
      t.ok(encrypted.startsWith(E2EE_PREFIX))
      t.ok(!encrypted.includes('Secret note'))
      t.equal(decryptOpPayload(encrypted, key), plain)
      t.equal(decryptOpPayload(plain, key), plain) // Legacy plaintext pass-through

      // End-to-end encrypted push + pull via mock D1
      const dirA = mkdtempSync(join(tmpdir(), 'sb-e2ee-a-'))
      const dirB = mkdtempSync(join(tmpdir(), 'sb-e2ee-b-'))
      const prevSyncDir = process.env.SECOND_BRAIN_SYNC_DIR
      const prevDev = process.env.SECOND_BRAIN_DEVICE_ID
      process.env.SECOND_BRAIN_SYNC_DIR = dirA
      process.env.SECOND_BRAIN_DEVICE_ID = 'mac-e2ee-a'
      try {
        await based.call('capture-snippet', {
          body: 'Top-secret encrypted thought',
          kind: 'thought',
        })
        const mockD1 = makeMockCloudflareD1Fetch('e2ee-tok')
        const cfg = {
          url: 'https://sync.example.workers.dev',
          token: 'e2ee-tok',
          encryptionKey: key,
        }
        const pushed = await syncWithCloud({
          syncDir: dirA,
          config: cfg,
          fetchImpl: mockD1.fetchImpl,
        })
        t.equal(pushed.encrypted, true)
        t.ok(pushed.pushed >= 1)
        t.ok(mockD1.rows.every((r) => r.payload.startsWith(E2EE_PREFIX)))
        t.ok(mockD1.rows.every((r) => !r.payload.includes('Top-secret')))

        const pulled = await syncWithCloud({
          syncDir: dirB,
          config: cfg,
          fetchImpl: mockD1.fetchImpl,
        })
        t.equal(pulled.pulled, pushed.pushed)
        const filesB = readdirSync(join(dirB, 'events'))
        const contentB = readFileSync(join(dirB, 'events', filesB[0]!), 'utf8')
        t.ok(contentB.includes('Top-secret encrypted thought'))
      } finally {
        if (prevSyncDir === undefined) delete process.env.SECOND_BRAIN_SYNC_DIR
        else process.env.SECOND_BRAIN_SYNC_DIR = prevSyncDir
        if (prevDev === undefined) delete process.env.SECOND_BRAIN_DEVICE_ID
        else process.env.SECOND_BRAIN_DEVICE_ID = prevDev
        rmSync(dirA, { recursive: true, force: true })
        rmSync(dirB, { recursive: true, force: true })
      }
    },
  )

  await t.test(
    'topic scope and entity archivedAt (archive & restore) round-trip cleanly through v2 JSONL and reduceOps',
    async () => {
      const ops: BrainOp[] = [
        {
          id: 'ent-sc-1',
          ts: 1781639000000,
          dev: 'mac-a',
          op: 'entity.upsert',
          entityType: 'topic',
          slug: 'home-renovation',
          name: 'Home Renovation',
          scope: 'personal',
        },
        {
          id: 'ent-ar-1',
          ts: 1781639001000,
          dev: 'mac-a',
          op: 'entity.upsert',
          entityType: 'topic',
          slug: 'home-renovation',
          name: 'Home Renovation',
          scope: 'personal',
          archivedAt: 1781639001000,
        },
        {
          id: 'ent-ar-2',
          ts: 1781639002000,
          dev: 'mac-b',
          op: 'entity.upsert',
          entityType: 'topic',
          slug: 'home-renovation',
          name: 'Home Renovation',
          scope: 'work',
          archivedAt: null,
        },
      ]

      const wire = ops.map(serializeOp).join('\n')
      const parsed = parseJsonlOps(wire, 'mac-a')
      t.equal(parsed.length, 3)

      const archivedState = reduceOps(parsed.slice(0, 2))
      const archivedTopic = archivedState.entities.find(
        (e) => e.slug === 'home-renovation',
      )
      t.equal(archivedTopic?.scope, 'personal')
      t.equal(archivedTopic?.archivedAt, 1781639001000)

      const restoredState = reduceOps(parsed)
      const restoredTopic = restoredState.entities.find(
        (e) => e.slug === 'home-renovation',
      )
      t.equal(restoredTopic?.scope, 'work')
      t.equal(restoredTopic?.archivedAt, null)
    },
  )

  const withDevices = async (
    run: (h: {
      dirs: string[]
      as: (dev: string) => void
      write: (dir: string, uuid: string, body: string, ts?: number) => void
      bodies: (dir: string) => Record<string, string>
    }) => Promise<void>,
  ) => {
    const prevDev = process.env.SECOND_BRAIN_DEVICE_ID
    const dirs = ['a', 'b', 'c'].map((n) =>
      mkdtempSync(join(tmpdir(), `sb-sync-${n}-`)),
    )
    const as = (dev: string) => {
      process.env.SECOND_BRAIN_DEVICE_ID = dev
    }
    const readOps = (dir: string) =>
      readdirSync(join(dir, 'events')).flatMap((f) =>
        parseJsonlOps(
          readFileSync(join(dir, 'events', f), 'utf8'),
          deviceIdFromFilename(f),
        ),
      )
    try {
      await run({
        dirs,
        as,
        write: (dir, uuid, body, ts = Date.now()) => {
          appendLocalOps(
            [
              {
                id: uuid,
                ts,
                dev: getDeviceId(dir),
                op: 'snippet.create',
                uuid,
                body,
                kind: 'thought',
                createdAt: ts,
              },
            ],
            dir,
          )
        },
        bodies: (dir) =>
          Object.fromEntries(
            reduceOps(readOps(dir)).snippets.map((s) => [s.uuid, s.body]),
          ),
      })
    } finally {
      if (prevDev === undefined) delete process.env.SECOND_BRAIN_DEVICE_ID
      else process.env.SECOND_BRAIN_DEVICE_ID = prevDev
      for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
    }
  }

  const config = { url: 'https://sync.example.workers.dev', token: 'tok' }

  await t.test('pref.set syncs settings between devices', async () => {
    await withDevices(async ({ dirs, as }) => {
      const { fetchImpl } = makeMockCloudflareD1Fetch('tok')
      as('mac-a')
      const theme = { mode: 'system', lightName: 'Washi Bengara' }
      const saved = await based.call('sync-oplog', {
        action: 'pref-set',
        syncDir: dirs[0],
        prefKey: 'theme',
        prefValue: theme,
      })
      t.deepEqual(saved.prefs?.theme, theme)
      await syncWithCloud({ syncDir: dirs[0]!, config, fetchImpl })
      as('mac-b')
      await syncWithCloud({ syncDir: dirs[1]!, config, fetchImpl })
      const status = await based.call('sync-oplog', {
        action: 'status',
        syncDir: dirs[1],
      })
      t.deepEqual(status.prefs?.theme, theme)
    })
  })

  await t.test(
    'a note pushed by another device between pull and push is picked up on the next sync',
    async () => {
      await withDevices(async ({ dirs, as, write, bodies }) => {
        const mock = makeMockCloudflareD1Fetch('tok')
        as('phone')
        write(dirs[1]!, 'phone-note', 'from phone')
        as('mac')
        write(dirs[0]!, 'mac-note', 'from mac')

        let raced = false
        const racing: typeof fetch = async (input, init) => {
          if (init?.method === 'POST' && !raced) {
            raced = true
            as('phone')
            await syncWithCloud({
              syncDir: dirs[1]!,
              config,
              fetchImpl: mock.fetchImpl,
            })
            as('mac')
          }
          return mock.fetchImpl(input, init)
        }
        await syncWithCloud({ syncDir: dirs[0]!, config, fetchImpl: racing })
        t.equal(raced, true)
        await syncWithCloud({
          syncDir: dirs[0]!,
          config,
          fetchImpl: mock.fetchImpl,
        })
        t.equal(bodies(dirs[0]!)['phone-note'], 'from phone')
      })
    },
  )

  await t.test(
    'syncing never rewrites cloud history, so a late offline edit reaches every device',
    async () => {
      await withDevices(async ({ dirs, as, write, bodies }) => {
        const mock = makeMockCloudflareD1Fetch('tok')
        const [mac, phone, fresh] = dirs as [string, string, string]
        const paths = new Set<string>()
        const fetchImpl: typeof fetch = async (input, init) => {
          paths.add(new URL(String(input)).pathname)
          return mock.fetchImpl(input, init)
        }
        const sync = async (dev: string, dir: string) => {
          as(dev)
          await syncAndApply(based, { syncDir: dir, config, fetchImpl })
        }
        const start = Date.now() - 100_000
        as('mac')
        write(mac, 'shared', 'original', start)
        await sync('mac', mac)
        await sync('phone', phone)

        as('phone')
        appendLocalOps(
          [
            {
              id: 'offline-edit',
              ts: start + 1000,
              dev: 'phone',
              op: 'snippet.setBody',
              uuid: 'shared',
              body: 'edited offline',
            },
          ],
          phone,
        )
        as('mac')
        for (let i = 0; i < 300; i++) {
          appendLocalOps(
            [
              {
                id: `kind-${i}`,
                ts: start + 2000 + i,
                dev: 'mac',
                op: 'snippet.setKind',
                uuid: 'shared',
                kind: i % 2 ? 'thought' : 'decision',
              },
            ],
            mac,
          )
        }
        await sync('mac', mac)
        await sync('mac', mac)
        await sync('phone', phone)
        await sync('mac', mac)
        await sync('fresh', fresh)

        t.deepEqual([...paths], ['/ops'])
        for (const dir of dirs) t.equal(bodies(dir).shared, 'edited offline')
      })
    },
  )

  await t.test(
    'large notes are split into accepted batches and one refused note does not hold back the rest',
    async () => {
      await withDevices(async ({ dirs, as, write }) => {
        const mock = makeMockCloudflareD1Fetch('tok', {
          payloadChars: 64 * 1024,
          postBytes: 256 * 1024,
        })
        as('mac')
        const dir = dirs[0]!
        for (let i = 0; i < 10; i++) write(dir, `big-${i}`, 'x'.repeat(30_000))
        write(dir, 'huge', 'y'.repeat(70_000))
        write(dir, 'after', 'small')
        const sync = () =>
          syncWithCloud({ syncDir: dir, config, fetchImpl: mock.fetchImpl })
        const first = await sync()
        t.equal(first.pushed, 11)
        t.equal(first.tooLarge, 1)
        t.ok(mock.rows.some((r) => r.id === 'after'))
        t.ok(!mock.rows.some((r) => r.id === 'huge'))
        const second = await sync()
        t.equal(second.pushed, 0)
        t.equal(second.tooLarge, 1)
      })
    },
  )

  await t.test(
    'notes pulled before a crash or a failed push still reach the database',
    async () => {
      await withDevices(async ({ dirs, as, write }) => {
        const mock = makeMockCloudflareD1Fetch('tok')
        const [mac, phone] = dirs as [string, string]
        const inDb = async (uuid: string) =>
          Boolean(await based.db.query('snippet', { uuid }).include('id').get())
        const pushFromPhone = async (uuid: string) => {
          as('phone')
          write(phone, uuid, uuid)
          await syncWithCloud({
            syncDir: phone,
            config,
            fetchImpl: mock.fetchImpl,
          })
          as('mac')
        }

        await pushFromPhone('crash-note')
        await syncWithCloud({
          syncDir: mac,
          config,
          fetchImpl: mock.fetchImpl,
        })
        t.equal(await inDb('crash-note'), false)
        await syncAndApply(based, {
          syncDir: mac,
          config,
          fetchImpl: mock.fetchImpl,
        })
        t.equal(await inDb('crash-note'), true)
        t.ok(!existsSync(join(mac, 'pending-apply')))

        await pushFromPhone('failed-push-note')
        write(mac, 'unpushed', 'unpushed')
        let failed = ''
        await syncAndApply(based, {
          syncDir: mac,
          config,
          fetchImpl: async (input, init) =>
            init?.method === 'POST'
              ? new Response('down', { status: 503 })
              : mock.fetchImpl(input, init),
        }).catch((err: Error) => {
          failed = err.message
        })
        t.ok(failed.includes('503'))
        t.equal(await inDb('failed-push-note'), true)
      })
    },
  )

  await t.test(
    'a server that never answers ends in a timeout and releases the lock',
    async () => {
      await withDevices(async ({ dirs }) => {
        const dir = dirs[0]!
        const hang: typeof fetch = (_input, init) =>
          new Promise((_resolve, reject) => {
            init!.signal!.addEventListener('abort', () =>
              reject(init!.signal!.reason),
            )
          })
        let message = ''
        await withSyncLock(dir, () =>
          syncWithCloud({
            syncDir: dir,
            config,
            fetchImpl: hang,
            timeoutMs: 50,
          }),
        ).catch((err: Error) => {
          message = err.message
        })
        t.equal(message, 'Cloud sync timed out')
        t.equal(await withSyncLock(dir, async () => 'free', 0), 'free')
      })
    },
  )

  await t.test(
    'syncs on one folder run one at a time and a dead lock is taken over',
    async () => {
      await withDevices(async ({ dirs }) => {
        const dir = dirs[0]!
        let running = 0
        let peak = 0
        const job = async () => {
          peak = Math.max(peak, ++running)
          await new Promise((r) => setTimeout(r, 20))
          running--
        }
        await Promise.all([1, 2, 3].map(() => withSyncLock(dir, job)))
        t.equal(peak, 1)

        writeFileSync(join(dir, 'sync.lock'), '999999')
        t.equal(await withSyncLock(dir, async () => 'taken', 500), 'taken')
      })
    },
  )
}) satisfies BasedTestFunction
