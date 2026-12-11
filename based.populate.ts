import type { BasedPopulate } from '@based'

export default (async (env, based) => {
  if (env !== 'test') return

  const { count } = await based.db.query('snippet').count().get()
  if (count > 0) return

  const now = Date.now()
  const day = 86_400_000

  const alice = based.db.insert(
    'person',
    { slug: 'alice' },
    { name: 'Alice', slug: 'alice', role: 'Staff Engineer' },
  )
  const gating = based.db.insert(
    'project',
    { slug: 'feature-gating' },
    {
      name: 'Feature Gating',
      slug: 'feature-gating',
      scope: 'work',
      status: 'active',
    },
  )
  const product = based.db.insert(
    'topic',
    { slug: 'product' },
    { name: 'Product', slug: 'product' },
  )

  based.db.create('snippet', {
    body: 'Sample open thread for test environment.',
    kind: 'thread',
    status: 'open',
    unassigned: false,
    people: [alice],
    projects: [gating],
    topics: [product],
    createdAt: now - day,
  })

  await based.db.drain()
}) satisfies BasedPopulate
