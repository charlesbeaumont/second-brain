import type { BasedTestFunction } from '@based'
import { BasedClient } from '@based/sdk/client'
import { networkInterfaces, tmpdir } from 'node:os'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { localClientOpts } from '../../apps/web/connection.js'
import authorize from '../../functions/authorize/index.js'
import { backupOplogOncePerDay } from '../../functions/backup.js'
import { isThisMac } from '../../functions/this-mac.js'
import { scoreSuggestedTags } from '../../functions/suggest-tags/index.js'

export default (async (based, t) => {
  const run = `r${Date.now()}`

  await t.test(
    'captures verbatim Dutch/English and unbounded long text',
    async () => {
      const longText = `${run} Dust.tt opnieuw bekijken — ${'lange notitie '.repeat(900)}`
      t.ok(longText.length > 10_000)

      const res = await based.call('capture-snippet', { body: longText })
      t.equal(res.duplicate, false)
      t.equal(res.unassigned, true)

      const saved = await t.until(based.db.query('snippet', res.id))
      t.equal(saved.body.normalize('NFC'), longText.normalize('NFC'))
      t.equal(saved.kind, 'thought')
      t.equal(saved.unassigned, true)
    },
  )

  await t.test(
    'idempotency: repeated requestId returns existing snippet',
    async () => {
      const requestId = `req-${run}`
      const backdated = Date.parse('2026-07-23T10:45:00Z')
      const first = await based.call('capture-snippet', {
        body: `${run} idempotent capture`,
        requestId,
        capturedAt: backdated,
      })
      const second = await based.call('capture-snippet', {
        body: `${run} idempotent capture`,
        requestId,
        capturedAt: backdated,
      })

      t.equal(first.duplicate, false)
      t.equal(second.duplicate, true)
      t.equal(second.id, first.id)

      const saved = await t.until(
        based.db.query('snippet', first.id).include('createdAt'),
      )
      t.equal(saved.createdAt, backdated)
    },
  )

  await t.test(
    'multi-label capture links person, project, and topic without overwriting existing entities',
    async () => {
      const person = await based.call('upsert-entity', {
        type: 'person',
        name: `Eva ${run}`,
        role: 'Staff Engineer',
      })

      const captured = await based.call('capture-snippet', {
        body: `${run} Pricing tiers need a decision before retreat.`,
        kind: 'decision',
        people: [person.slug],
        projects: [`Gating ${run}`],
        topics: [`Product ${run}`],
      })

      t.equal(captured.unassigned, false)

      const list = await t.until(
        based.query('snippets', { personId: person.id }),
        (rows) => rows.some((r) => r.id === captured.id),
      )
      const row = list.find((r) => r.id === captured.id)
      t.ok(row)
      t.equal(row!.kind, 'decision')
      t.equal(row!.people[0]?.name, `Eva ${run}`)
      t.equal(row!.projects.length, 1)
      t.equal(row!.topics.length, 1)

      const existingPerson = await based.db
        .query('person', person.id)
        .include('name', 'role')
        .get()
      t.equal(existingPerson?.name, `Eva ${run}`)
      t.equal(existingPerson?.role, 'Staff Engineer')
    },
  )

  await t.test(
    'radar threads carry open/resolved state; switching to thought clears thread state',
    async () => {
      const created = await based.call('capture-snippet', {
        body: `${run} Bring up Q1 headcount with Bram`,
        kind: 'thread',
        people: [`Bram ${run}`],
      })

      const openNode = await t.until(based.db.query('snippet', created.id))
      t.equal(openNode.kind, 'thread')
      t.equal(openNode.status, 'open')

      await based.call('update-snippet', { id: created.id, status: 'resolved' })
      const resolvedNode = await t.until(
        based.db.query('snippet', created.id),
        (n) => n?.status === 'resolved',
      )
      t.ok(
        typeof resolvedNode.resolvedAt === 'number' &&
          resolvedNode.resolvedAt > 0,
      )

      await based.call('update-snippet', { id: created.id, status: 'open' })
      const reopened = await t.until(
        based.db.query('snippet', created.id),
        (n) => n?.status === 'open',
      )
      t.ok(!reopened.resolvedAt)

      await based.call('update-snippet', { id: created.id, kind: 'thought' })
      const demoted = await t.until(
        based.db.query('snippet', created.id),
        (n) => n?.kind === 'thought',
      )
      t.ok(!demoted.resolvedAt)
    },
  )

  await t.test(
    'chip move, add, remove, and entity deletion keep unassigned accurate',
    async () => {
      const p1 = await based.call('upsert-entity', {
        type: 'project',
        name: `Alpha ${run}`,
        scope: 'work',
      })
      const p2 = await based.call('upsert-entity', {
        type: 'project',
        name: `Beta ${run}`,
        scope: 'personal',
      })
      const t1 = await based.call('upsert-entity', {
        type: 'topic',
        name: `Infra ${run}`,
      })

      const created = await based.call('capture-snippet', {
        body: `${run} Reorg chip test`,
        projects: [p1.id],
      })

      await based.call('update-snippet', {
        id: created.id,
        move: {
          from: { type: 'project', id: p1.id },
          to: { type: 'project', id: p2.id },
        },
      })

      const moved = await t.until(
        based.db
          .query('snippet', created.id)
          .include('unassigned', 'projects.id', 'topics.id'),
        (n) => n?.projects.length === 1 && n.projects[0]?.id === p2.id,
      )
      t.equal(moved.unassigned, false)

      await based.call('update-snippet', {
        id: created.id,
        add: { type: 'topic', id: t1.id },
      })
      await based.call('update-snippet', {
        id: created.id,
        remove: { type: 'project', id: p2.id },
      })

      const afterRemove = await t.until(
        based.db
          .query('snippet', created.id)
          .include('unassigned', 'projects.id', 'topics.id'),
        (n) => n?.projects.length === 0 && n.topics.length === 1,
      )
      t.equal(afterRemove.unassigned, false)

      await based.call('delete-entity', { type: 'topic', id: t1.id })

      const backInInbox = await t.until(
        based.db
          .query('snippet', created.id)
          .include('unassigned', 'topics.id'),
        (n) => n?.unassigned === true,
      )
      t.equal(backInInbox.topics.length, 0)

      await based.call('delete-snippet', { id: created.id })
      const gone = await based.db.query('snippet', created.id).get()
      t.equal(gone, null)

      // archive-exclusive deletes the entity, archives exclusive snippets, and keeps shared snippets active
      const doomedTopic = await based.call('upsert-entity', {
        type: 'topic',
        name: `DoomedTopic ${run}`,
      })
      const keepTopic = await based.call('upsert-entity', {
        type: 'topic',
        name: `KeepTopic ${run}`,
      })
      const exclusiveSnippet = await based.call('capture-snippet', {
        body: `${run} Only tagged with DoomedTopic`,
        topics: [doomedTopic.id],
      })
      const sharedSnippet = await based.call('capture-snippet', {
        body: `${run} Tagged with DoomedTopic and KeepTopic`,
        topics: [doomedTopic.id, keepTopic.id],
      })

      const delRes = await based.call('delete-entity', {
        type: 'topic',
        id: doomedTopic.id,
        mode: 'archive-exclusive',
      })
      t.equal(delRes.archivedCount, 1)

      const exclAfter = await t.until(
        based.db
          .query('snippet', exclusiveSnippet.id)
          .include('archivedAt', 'unassigned'),
        (n) => typeof n?.archivedAt === 'number' && n.archivedAt > 0,
      )
      t.equal(exclAfter.unassigned, true)

      const sharedAfter = await based.db
        .query('snippet', sharedSnippet.id)
        .include('archivedAt', 'unassigned', 'topics.id')
        .get()
      t.equal(Boolean(sharedAfter?.archivedAt), false)
      t.equal(sharedAfter?.unassigned, false)
      t.equal(sharedAfter?.topics.length, 1)
    },
  )

  await t.test(
    'Capture Launcher HTTP endpoints: /destinations and /capture-snippet',
    async () => {
      const activeProj = await based.call('upsert-entity', {
        type: 'project',
        name: `LiveProj ${run}`,
        scope: 'work',
        status: 'active',
      })
      const personalProj = await based.call('upsert-entity', {
        type: 'project',
        name: `PersonalProj ${run}`,
        scope: 'personal',
        status: 'active',
      })
      const doneProj = await based.call('upsert-entity', {
        type: 'project',
        name: `DoneProj ${run}`,
        status: 'done',
      })

      const baseUrl = `http://127.0.0.1:${based.server.port}`
      const destRes = await fetch(`${baseUrl}/destinations`)
      t.equal(destRes.status, 200)
      const destBody = (await destRes.json()) as {
        destinations: Array<{
          id: number
          type: string
          scope?: string
          slug: string
          name: string
        }>
      }
      t.ok(
        destBody.destinations.some(
          (d) =>
            d.type === 'project' &&
            d.id === activeProj.id &&
            d.scope === 'work',
        ),
      )
      t.ok(
        destBody.destinations.some(
          (d) =>
            d.type === 'project' &&
            d.id === personalProj.id &&
            d.scope === 'personal',
        ),
      )
      t.ok(
        !destBody.destinations.some(
          (d) => d.type === 'project' && d.id === doneProj.id,
        ),
      )

      const reqId = `http-${run}`
      const postRes = await fetch(`${baseUrl}/capture-snippet`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          body: `${run} Captured from launcher HTTP`,
          kind: 'thread',
          destinations: [{ type: 'project', id: activeProj.id }],
          requestId: reqId,
        }),
      })
      t.equal(postRes.status, 200)
      const created = (await postRes.json()) as {
        id: number
        duplicate: boolean
        unassigned: boolean
      }
      t.equal(created.duplicate, false)
      t.equal(created.unassigned, false)

      const hits = await t.until(
        based.query('snippets', { q: 'launcher' }),
        (rows) => rows.some((r) => r.id === created.id),
      )
      t.ok(hits.some((r) => r.id === created.id))

      // External browser Origin must be rejected by authorize (CSRF / DNS-rebinding lock)
      const evilRes = await fetch(`${baseUrl}/destinations`, {
        headers: { Origin: 'https://evil.example' },
      })
      t.equal(evilRes.status, 403)
    },
  )

  await t.test(
    'entities query returns live counts and authorize gate fails closed',
    async () => {
      const entities = await based.query('entities').get()
      t.ok(Array.isArray(entities.people))
      t.ok(Array.isArray(entities.projects))
      t.ok(Array.isArray(entities.topics))

      const client = new BasedClient({
        url: `ws://127.0.0.1:${based.server.port}`,
      })
      try {
        const snippets = await client.query('snippets').get()
        t.ok(Array.isArray(snippets))
        await t.throws(
          () => client.query('based:db-query', { type: 'snippet' }).get(),
          'fn/authorize-rejected',
        )
      } finally {
        await client.destroy()
      }
    },
  )

  await t.test(
    'semantic-search ranks matching Based vector embeddings by cosine similarity',
    async () => {
      const vecA = new Float32Array(1536)
      vecA[0] = 1
      vecA[1] = 0.2
      const vecB = new Float32Array(1536)
      vecB[10] = 1

      const idA = await based.db.create('snippet', {
        body: `${run} semantic pricing tier strategy`,
        kind: 'thought',
        unassigned: true,
        embedding: vecA,
        hasEmbedding: true,
      })
      const idB = await based.db.create('snippet', {
        body: `${run} semantic unrelated office plants`,
        kind: 'thought',
        unassigned: true,
        embedding: vecB,
        hasEmbedding: true,
      })
      await based.db.drain()

      const res = await based.call('semantic-search', {
        vector: Array.from(vecA),
        threshold: 0.7,
        limit: 10,
      })

      t.equal(res.available, true)
      t.ok(res.results.some((r) => r.id === idA && r.score > 0.9))
      t.ok(!res.results.some((r) => r.id === idB))
    },
  )

  await t.test(
    'batch capture links existing entities and leaves unknown names unresolved in the Inbox',
    async () => {
      const person = await based.call('upsert-entity', {
        type: 'person',
        name: `Batch Ada ${run}`,
      })
      const unknownName = `Batch Nobody ${run}`

      const { results } = await based.call('capture-snippets', {
        items: [
          { body: `${run} batch one`, kind: 'decision', people: [person.slug] },
          { body: `${run} batch two`, people: [unknownName] },
          { body: `${run} batch three` },
        ],
      })

      t.equal(results.length, 3)
      t.equal(results[0]!.unassigned, false)
      t.equal(results[0]!.unresolved.length, 0)
      t.equal(results[1]!.unassigned, true)
      t.equal(results[1]!.unresolved[0]!.ref, unknownName)
      t.equal(results[1]!.unresolved[0]!.type, 'person')
      t.equal(results[2]!.unassigned, true)

      const created = await t.until(
        based.db.query('snippet', results[0]!.id).include('kind', 'people.id'),
      )
      t.equal(created.kind, 'decision')
      t.equal(created.people[0]?.id, person.id)

      const ghost = await based.db
        .query('person', { slug: `batch-nobody-${run}` })
        .include('id')
        .get()
      t.equal(ghost, null)
    },
  )

  await t.test(
    'batch capture creates a missing entity only when createMissing is set',
    async () => {
      const name = `Batch Project ${run}`
      const { results } = await based.call('capture-snippets', {
        items: [{ body: `${run} batch create`, projects: [name] }],
        createMissing: true,
      })

      t.equal(results[0]!.unassigned, false)
      t.equal(results[0]!.unresolved.length, 0)
      const project = await t.until(
        based.db
          .query('project', { slug: `batch-project-${run}` })
          .include('name'),
      )
      t.equal(project.name, name)
    },
  )

  await t.test(
    'batch capture retries return the same ids as duplicates',
    async () => {
      const items = [
        { body: `${run} retry a`, requestId: `retry-a-${run}` },
        { body: `${run} retry b`, requestId: `retry-b-${run}` },
        { body: `${run} retry a again`, requestId: `retry-a-${run}` },
      ]
      const first = await based.call('capture-snippets', { items })
      t.equal(first.results[0]!.duplicate, false)
      t.equal(first.results[1]!.duplicate, false)
      t.equal(first.results[2]!.duplicate, true)
      t.equal(first.results[2]!.id, first.results[0]!.id)

      const retry = await based.call('capture-snippets', { items })
      for (let i = 0; i < items.length; i++) {
        t.equal(retry.results[i]!.duplicate, true)
        t.equal(retry.results[i]!.id, first.results[i]!.id)
      }
    },
  )

  await t.test(
    'a retried capture still reports labels that remain unplaced',
    async () => {
      const unknownName = `Retry Nobody ${run}`
      const items = [
        {
          body: `${run} retry unplaced`,
          people: [unknownName],
          requestId: `retry-unplaced-${run}`,
        },
      ]
      const first = await based.call('capture-snippets', { items })
      t.equal(first.results[0]!.unresolved[0]!.ref, unknownName)

      const retry = await based.call('capture-snippets', { items })
      t.equal(retry.results[0]!.duplicate, true)
      t.equal(retry.results[0]!.unassigned, true)
      t.equal(retry.results[0]!.unresolved[0]!.ref, unknownName)
      t.equal(retry.results[0]!.unresolved[0]!.type, 'person')
    },
  )

  await t.test(
    'Batch 6: local semantic decision model scores k-NN vector neighbors and direct mentions without any chat LLM',
    async () => {
      const entities = [
        {
          key: 'person:nora',
          type: 'person' as const,
          id: 1,
          name: 'Nora de Vries',
          slug: 'nora',
        },
        {
          key: 'project:atlas',
          type: 'project' as const,
          id: 2,
          name: 'Atlas',
          slug: 'atlas',
        },
        {
          key: 'topic:pricing',
          type: 'topic' as const,
          id: 3,
          name: 'Pricing',
          slug: 'pricing',
        },
      ]

      const scored = scoreSuggestedTags({
        body: 'Sync with Nora on quarterly renewal numbers',
        entities,
        neighbors: [
          { similarity: 0.84, tagKeys: ['project:atlas', 'topic:pricing'] },
          { similarity: 0.78, tagKeys: ['project:atlas'] },
          { similarity: 0.31, tagKeys: ['topic:pricing'] },
        ],
        excludeKeys: new Set<string>(),
      })
      t.deepEqual(
        scored.map((s) => `${s.type}:${s.slug}`),
        ['project:atlas', 'topic:pricing', 'person:nora'],
      )

      const excluded = scoreSuggestedTags({
        body: 'Sync with Nora on Atlas',
        entities,
        neighbors: [{ similarity: 0.85, tagKeys: ['project:atlas'] }],
        excludeKeys: new Set(['project:atlas']),
      })
      t.deepEqual(
        excluded.map((s) => `${s.type}:${s.slug}`),
        ['person:nora'],
      )

      const shortRes = await based.call('suggest-tags', { body: 'hi' })
      t.deepEqual(shortRes.suggestions, [])
      t.equal(shortRes.neighborCount, 0)
    },
  )

  await t.test(
    'the client connects to the host that served the page, not the address baked at boot',
    async () => {
      const page = { protocol: 'http:', host: '127.0.0.1:1234' }
      t.equal(
        localClientOpts({ url: 'ws://192.168.2.35:1234' }, page).url,
        'ws://127.0.0.1:1234',
      )
      const deployed = { org: 'o', project: 'p', env: 'main' }
      t.deepEqual(localClientOpts(deployed, page), deployed)
    },
  )

  await t.test(
    'only this Mac gets through authorize, even with a based token',
    async () => {
      const own = Object.values(networkInterfaces())
        .flatMap((a) => a ?? [])
        .map((a) => a.address)
      for (const ip of [
        '127.0.0.1',
        '::1',
        '0000:0000:0000:0000:0000:ffff:7f00:0001',
        ...own,
      ]) {
        t.equal(isThisMac(ip), true)
      }
      for (const ip of [
        '203.0.113.7',
        '2001:db8::7',
        '::ffff:203.0.113.7',
        '',
      ]) {
        t.equal(isThisMac(ip), false)
      }

      const from = (ip: string, type?: string) =>
        authorize(
          based as never,
          { session: { ip, authState: { type } } } as never,
          'snippets',
          undefined,
        )
      t.equal(await from('127.0.0.1'), true)
      t.equal(await from('203.0.113.7'), false)
      t.equal(await from('203.0.113.7', 'based'), false)
    },
  )

  await t.test(
    'daily backup copies the log once per day and keeps 14 days',
    async () => {
      const root = mkdtempSync(join(tmpdir(), 'sb backup '))
      try {
        const sync = join(root, 'sync')
        const backups = join(root, 'Application Support', 'backups')
        mkdirSync(join(sync, 'events'), { recursive: true })
        writeFileSync(join(sync, 'events', 'mac.jsonl'), 'line')
        mkdirSync(join(backups, 'pre-upgrade-1'), { recursive: true })

        for (let day = 1; day <= 20; day++) {
          const now = new Date(2026, 0, day, 12)
          t.equal(backupOplogOncePerDay(sync, backups, now), true)
          t.equal(backupOplogOncePerDay(sync, backups, now), false)
        }
        const daily = readdirSync(backups).filter((n) => n.startsWith('daily-'))
        t.equal(daily.length, 14)
        t.ok(!existsSync(join(backups, 'daily-2026-01-06')))
        t.ok(existsSync(join(backups, 'pre-upgrade-1')))
        t.equal(
          readFileSync(
            join(backups, 'daily-2026-01-20', 'events', 'mac.jsonl'),
            'utf8',
          ),
          'line',
        )
      } finally {
        rmSync(root, { recursive: true, force: true })
      }
    },
  )
}) satisfies BasedTestFunction
