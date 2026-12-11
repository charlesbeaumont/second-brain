import type { BasedFunction } from '@based'
import { embedTexts } from '../embeddings.js'

const BATCH_SIZE = 64

export default (async (based) => {
  const missing = await based.db
    .query('snippet')
    .filter('hasEmbedding', '=', false)
    .include('body')
    .range(0, 1000)
    .get()

  if (missing.length === 0) {
    const total = (await based.db.query('snippet').count().get()).count
    return { embedded: 0, total, remaining: 0, available: true }
  }

  let embedded = 0

  for (let offset = 0; offset < missing.length; offset += BATCH_SIZE) {
    const batch = missing.slice(offset, offset + BATCH_SIZE)
    const vectors = await embedTexts(
      based,
      batch.map((item) => item.body),
    )
    if (!vectors) {
      return {
        embedded,
        total: (await based.db.query('snippet').count().get()).count,
        remaining: missing.length - embedded,
        available: false,
      }
    }
    for (let i = 0; i < batch.length; i++) {
      const item = batch[i]
      const vec = vectors[i]
      if (item && vec) {
        based.db.update('snippet', item.id, {
          embedding: vec,
          hasEmbedding: true,
        })
        embedded++
      }
    }
    await based.db.drain()
  }

  const [totalRes, remainingRes] = await Promise.all([
    based.db.query('snippet').count().get(),
    based.db.query('snippet').filter('hasEmbedding', '=', false).count().get(),
  ])

  return {
    embedded,
    total: totalRes.count,
    remaining: remainingRes.count,
    available: true,
  }
}) satisfies BasedFunction
