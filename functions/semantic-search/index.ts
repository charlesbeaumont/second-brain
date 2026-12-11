import type { BasedFunction } from '@based'
import { EMBEDDING_DIMS, embedTexts } from '../embeddings.js'

export type SemanticSearchPayload = {
  q?: string
  vector?: number[]
  threshold?: number
  limit?: number
}

export default (async (based, payload) => {
  const limit =
    payload?.limit && payload.limit > 0 ? Math.min(payload.limit, 100) : 25
  const threshold =
    typeof payload?.threshold === 'number' &&
    payload.threshold >= -1 &&
    payload.threshold <= 1
      ? payload.threshold
      : 0.25

  let queryVector: Float32Array | null = null

  if (Array.isArray(payload?.vector)) {
    if (payload.vector.length !== EMBEDDING_DIMS) {
      throw new Error(
        `Expected ${EMBEDDING_DIMS}-dim vector, received ${payload.vector.length}`,
      )
    }
    queryVector = new Float32Array(payload.vector)
  } else {
    const query = payload?.q?.trim()
    if (!query || query.length < 2) {
      return {
        results: [] as Array<{ id: number; score: number }>,
        available: true,
      }
    }
    const vectors = await embedTexts(based, [query])
    if (!vectors || !vectors[0]) {
      return {
        results: [] as Array<{ id: number; score: number }>,
        available: false,
      }
    }
    queryVector = vectors[0]
  }

  const hits = await based.db
    .query('snippet')
    .filter('hasEmbedding', '=', true)
    .include('id')
    .search(queryVector, 'embedding', {
      fn: 'cosineSimilarity',
      threshold,
      score: true,
    })
    .range(0, limit)
    .get()

  const results: Array<{ id: number; score: number }> = []
  for (let i = 0; i < hits.data.length; i++) {
    const row = hits.data[i]
    const score = hits.score[i]
    if (row && typeof score === 'number') {
      results.push({ id: row.id, score })
    }
  }

  return { results, available: true }
}) satisfies BasedFunction<SemanticSearchPayload>
