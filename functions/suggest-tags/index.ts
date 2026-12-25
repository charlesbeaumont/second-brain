import type { BasedFunction } from '@based'
import type { EntityType } from '../../packages/core/entities.js'
import { embedTexts } from '../embeddings.js'

const MAX_NEIGHBORS = 18
const MIN_NEIGHBOR_SIMILARITY = 0.36
const MIN_SUGGESTION_SCORE = 0.22
const MAX_SUGGESTIONS = 3

export type SuggestTagsPayload = {
  snippetId?: number
  body: string
  excludeKeys?: string[]
}

export type SuggestedTag = {
  type: EntityType
  id: number
  name: string
  slug: string
  score: number
}

export type SuggestTagsResult = {
  suggestions: SuggestedTag[]
  enabled: boolean
  neighborCount: number
}

export type CandidateEntity = {
  key: string
  type: EntityType
  id: number
  name: string
  slug: string
}

export type ScoredNeighbor = {
  similarity: number
  tagKeys: string[]
}

const escapeRegex = (s: string): string =>
  s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const containsWholePhrase = (
  haystackLower: string,
  phrase: string,
): boolean => {
  const clean = phrase.trim().toLowerCase()
  if (clean.length < 3) return false
  return new RegExp(
    `(?:^|[^\\p{L}\\p{N}])${escapeRegex(clean)}(?:$|[^\\p{L}\\p{N}])`,
    'u',
  ).test(haystackLower)
}

/**
 * Pure local decision model: combines weighted cosine k-NN votes from semantically
 * similar tagged snippets with direct entity-name mentions in the note text.
 */
export const scoreSuggestedTags = (input: {
  body: string
  entities: CandidateEntity[]
  neighbors: ScoredNeighbor[]
  excludeKeys: ReadonlySet<string>
}): SuggestedTag[] => {
  const byKey = new Map<string, CandidateEntity>()
  const firstNameCounts = new Map<string, number>()

  for (const entity of input.entities) {
    byKey.set(entity.key, entity)
    if (entity.type === 'person') {
      const first = entity.name.trim().split(/\s+/)[0]?.toLowerCase() ?? ''
      if (first.length >= 4) {
        firstNameCounts.set(first, (firstNameCounts.get(first) ?? 0) + 1)
      }
    }
  }

  const scores = new Map<string, number>()

  // 1. Weighted k-NN voting from nearest semantically similar already-tagged snippets
  for (const neighbor of input.neighbors) {
    if (neighbor.similarity < MIN_NEIGHBOR_SIMILARITY) continue
    const validKeys = neighbor.tagKeys.filter(
      (k) => byKey.has(k) && !input.excludeKeys.has(k),
    )
    if (validKeys.length === 0) continue
    const excess = Math.max(0, neighbor.similarity - 0.3)
    const vote = (excess * excess * 4.0) / Math.sqrt(validKeys.length)
    for (const key of validKeys) {
      scores.set(key, (scores.get(key) ?? 0) + vote)
    }
  }

  // 2. Direct mention boost for active entities explicitly named in the note
  const bodyLower = input.body.toLowerCase()
  for (const entity of input.entities) {
    if (input.excludeKeys.has(entity.key)) continue
    let directBoost = 0
    if (containsWholePhrase(bodyLower, entity.name)) {
      directBoost = 0.65
    } else if (entity.type === 'person') {
      const first = entity.name.trim().split(/\s+/)[0]?.toLowerCase() ?? ''
      if (
        first.length >= 4 &&
        firstNameCounts.get(first) === 1 &&
        containsWholePhrase(bodyLower, first)
      ) {
        directBoost = 0.55
      }
    }
    if (directBoost > 0) {
      scores.set(entity.key, (scores.get(entity.key) ?? 0) + directBoost)
    }
  }

  const ranked: SuggestedTag[] = []
  for (const [key, rawScore] of scores.entries()) {
    if (rawScore < MIN_SUGGESTION_SCORE) continue
    const entity = byKey.get(key)
    if (!entity) continue
    ranked.push({
      type: entity.type,
      id: entity.id,
      name: entity.name,
      slug: entity.slug,
      score: Math.round(Math.min(1, rawScore) * 100) / 100,
    })
  }

  ranked.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
  return ranked.slice(0, MAX_SUGGESTIONS)
}

export default (async (based, payload): Promise<SuggestTagsResult> => {
  const body = payload?.body?.trim() ?? ''
  if (body.length < 3) {
    return { suggestions: [], enabled: true, neighborCount: 0 }
  }

  const [{ people, projects, topics }, storedSnippet] = await Promise.all([
    based
      .query({
        people: based.db
          .query('person')
          .include('name', 'slug', 'archivedAt')
          .range(0, 500),
        projects: based.db
          .query('project')
          .include('name', 'slug', 'status', 'archivedAt')
          .range(0, 500),
        topics: based.db
          .query('topic')
          .include('name', 'slug', 'archivedAt')
          .range(0, 500),
      })
      .get(),
    payload?.snippetId && Number.isInteger(payload.snippetId)
      ? based.db
          .query('snippet', payload.snippetId)
          .include('embedding', 'hasEmbedding')
          .get()
      : Promise.resolve(null),
  ])

  const entities: CandidateEntity[] = []
  const allowedKeys = new Set<string>()

  for (const p of people) {
    if (p.archivedAt) continue
    const key = `person:${p.slug}`
    allowedKeys.add(key)
    entities.push({ key, type: 'person', id: p.id, name: p.name, slug: p.slug })
  }
  for (const p of projects) {
    if (p.archivedAt || p.status === 'done') continue
    const key = `project:${p.slug}`
    allowedKeys.add(key)
    entities.push({
      key,
      type: 'project',
      id: p.id,
      name: p.name,
      slug: p.slug,
    })
  }
  for (const t of topics) {
    if (t.archivedAt) continue
    const key = `topic:${t.slug}`
    allowedKeys.add(key)
    entities.push({ key, type: 'topic', id: t.id, name: t.name, slug: t.slug })
  }

  if (entities.length === 0) {
    return { suggestions: [], enabled: true, neighborCount: 0 }
  }

  // Reuse stored snippet vector (0ms local), falling back to embedTexts only for brand-new unembedded notes
  let queryVector: Float32Array | null = null
  if (
    storedSnippet?.hasEmbedding &&
    storedSnippet.embedding instanceof Float32Array
  ) {
    queryVector = storedSnippet.embedding
  } else {
    try {
      const vectors = await embedTexts(based, [body])
      queryVector = vectors?.[0] ?? null
    } catch {
      queryVector = null
    }
  }

  const neighbors: ScoredNeighbor[] = []
  if (queryVector) {
    const rawNeighbors = await based.db
      .query('snippet')
      .filter('hasEmbedding', '=', true)
      .filter('unassigned', '=', false)
      .include(
        'id',
        'archivedAt',
        'people.slug',
        'projects.slug',
        'topics.slug',
      )
      .search(queryVector, 'embedding', {
        fn: 'cosineSimilarity',
        threshold: MIN_NEIGHBOR_SIMILARITY,
        score: true,
      })
      .range(0, MAX_NEIGHBORS + 4)
      .get()

    for (let i = 0; i < rawNeighbors.data.length; i++) {
      const row = rawNeighbors.data[i]!
      if (row.id === payload?.snippetId || row.archivedAt) continue
      const tagKeys: string[] = []
      for (const p of row.people) {
        const k = `person:${p.slug}`
        if (allowedKeys.has(k)) tagKeys.push(k)
      }
      for (const p of row.projects) {
        const k = `project:${p.slug}`
        if (allowedKeys.has(k)) tagKeys.push(k)
      }
      for (const t of row.topics) {
        const k = `topic:${t.slug}`
        if (allowedKeys.has(k)) tagKeys.push(k)
      }
      if (tagKeys.length === 0) continue
      neighbors.push({
        similarity: rawNeighbors.score[i] ?? 0,
        tagKeys,
      })
      if (neighbors.length >= MAX_NEIGHBORS) break
    }
  }

  const excludeKeys = new Set(
    (payload?.excludeKeys ?? []).map((k) => k.trim().toLowerCase()),
  )
  const suggestions = scoreSuggestedTags({
    body,
    entities,
    neighbors,
    excludeKeys,
  })

  return {
    suggestions,
    enabled: true,
    neighborCount: neighbors.length,
  }
}) satisfies BasedFunction<SuggestTagsPayload>
