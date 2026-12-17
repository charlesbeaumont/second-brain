import type { BasedFunction } from '@based'
import type { EntityType } from '../../packages/core/entities.js'
import { embedTexts, getOpenRouterApiKey } from '../embeddings.js'

export const TAG_SUGGESTION_MODEL = 'openai/gpt-4.1-mini'
export const MIN_TAG_CONFIDENCE = 0.72
const OPENROUTER_CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions'
const MAX_BODY_CHARS = 2_000
const MAX_NEIGHBOR_CHARS = 220
const MAX_NEIGHBORS = 8
const MAX_SUGGESTIONS = 3

export type SuggestTagsPayload = {
  snippetId?: number
  body: string
  excludeKeys?: string[]
  model?: string
}

export type SuggestedTag = {
  type: EntityType
  id: number
  name: string
  slug: string
}

export type SuggestTagsResult = {
  suggestions: SuggestedTag[]
  model: string
  enabled: boolean
  neighborCount: number
}

export const parseSuggestedTagKeys = (
  rawContent: string,
  allowedKeys: ReadonlySet<string>,
  excludeKeys: ReadonlySet<string>,
  minConfidence = MIN_TAG_CONFIDENCE,
): string[] => {
  const cleaned = rawContent
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()

  let parsed: unknown
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    const start = cleaned.indexOf('{')
    const end = cleaned.lastIndexOf('}')
    if (start === -1 || end <= start) return []
    try {
      parsed = JSON.parse(cleaned.slice(start, end + 1))
    } catch {
      return []
    }
  }

  const rawList = Array.isArray(parsed)
    ? parsed
    : parsed &&
        typeof parsed === 'object' &&
        Array.isArray((parsed as { tags?: unknown }).tags)
      ? (parsed as { tags: unknown[] }).tags
      : []

  const scored: Array<{ key: string; confidence: number }> = []
  const seen = new Set<string>()
  for (const entry of rawList) {
    let key = ''
    let confidence = 0.85
    if (typeof entry === 'string') {
      key = entry.trim().toLowerCase()
    } else if (entry && typeof entry === 'object') {
      const obj = entry as { key?: unknown; confidence?: unknown }
      if (typeof obj.key === 'string') key = obj.key.trim().toLowerCase()
      if (
        typeof obj.confidence === 'number' &&
        Number.isFinite(obj.confidence)
      ) {
        confidence = obj.confidence
      }
    }
    if (
      !key ||
      confidence < minConfidence ||
      !allowedKeys.has(key) ||
      excludeKeys.has(key) ||
      seen.has(key)
    ) {
      continue
    }
    seen.add(key)
    scored.push({ key, confidence })
  }

  scored.sort((a, b) => b.confidence - a.confidence)
  return scored.slice(0, MAX_SUGGESTIONS).map((s) => s.key)
}

const compactLine = (text: string, maxChars: number): string => {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length <= maxChars ? flat : `${flat.slice(0, maxChars - 1)}…`
}

export default (async (based, payload): Promise<SuggestTagsResult> => {
  const model = payload?.model?.trim() || TAG_SUGGESTION_MODEL
  const body = payload?.body?.trim() ?? ''
  if (body.length < 4) {
    return { suggestions: [], model, enabled: true, neighborCount: 0 }
  }

  const apiKey = await getOpenRouterApiKey(based)
  if (!apiKey) {
    return { suggestions: [], model, enabled: false, neighborCount: 0 }
  }

  const [{ people, projects, topics }, storedSnippet] = await Promise.all([
    based
      .query({
        people: based.db
          .query('person')
          .include('name', 'slug', 'role', 'archivedAt')
          .range(0, 500),
        projects: based.db
          .query('project')
          .include(
            'name',
            'slug',
            'scope',
            'status',
            'description',
            'archivedAt',
          )
          .range(0, 500),
        topics: based.db
          .query('topic')
          .include('name', 'slug', 'scope', 'description', 'archivedAt')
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

  const catalogByKey = new Map<string, SuggestedTag>()
  const catalogLines: string[] = []

  for (const p of people) {
    if (p.archivedAt) continue
    const key = `person:${p.slug}`
    catalogByKey.set(key, {
      type: 'person',
      id: p.id,
      name: p.name,
      slug: p.slug,
    })
    catalogLines.push(
      p.role ? `${key} | ${p.name} (${p.role})` : `${key} | ${p.name}`,
    )
  }
  for (const p of projects) {
    if (p.archivedAt || p.status === 'done') continue
    const key = `project:${p.slug}`
    catalogByKey.set(key, {
      type: 'project',
      id: p.id,
      name: p.name,
      slug: p.slug,
    })
    const desc = p.description?.trim() ? ` — ${p.description.trim()}` : ''
    catalogLines.push(`${key} | ${p.name} (${p.scope ?? 'work'})${desc}`)
  }
  for (const t of topics) {
    if (t.archivedAt) continue
    const key = `topic:${t.slug}`
    catalogByKey.set(key, {
      type: 'topic',
      id: t.id,
      name: t.name,
      slug: t.slug,
    })
    const desc = t.description?.trim() ? ` — ${t.description.trim()}` : ''
    catalogLines.push(`${key} | ${t.name} (${t.scope ?? 'work'})${desc}`)
  }

  if (catalogLines.length === 0) {
    return { suggestions: [], model, enabled: true, neighborCount: 0 }
  }

  // Reuse stored snippet vector (0ms, zero extra API calls), falling back to OpenRouter embed only if needed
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

  // Fetch nearest already-tagged snippets as few-shot examples of the user's personal tagging style
  const neighborLines: string[] = []
  if (queryVector) {
    const rawNeighbors = await based.db
      .query('snippet')
      .filter('hasEmbedding', '=', true)
      .filter('unassigned', '=', false)
      .include(
        'id',
        'body',
        'archivedAt',
        'people.slug',
        'projects.slug',
        'topics.slug',
      )
      .search(queryVector, 'embedding', {
        fn: 'cosineSimilarity',
        threshold: 0.35,
        score: true,
      })
      .range(0, MAX_NEIGHBORS + 4)
      .get()

    for (let i = 0; i < rawNeighbors.data.length; i++) {
      const row = rawNeighbors.data[i]!
      if (row.id === payload?.snippetId || row.archivedAt) continue
      const rowKeys: string[] = []
      for (const p of row.people) {
        const k = `person:${p.slug}`
        if (catalogByKey.has(k)) rowKeys.push(k)
      }
      for (const p of row.projects) {
        const k = `project:${p.slug}`
        if (catalogByKey.has(k)) rowKeys.push(k)
      }
      for (const t of row.topics) {
        const k = `topic:${t.slug}`
        if (catalogByKey.has(k)) rowKeys.push(k)
      }
      if (rowKeys.length === 0) continue
      const score = rawNeighbors.score[i] ?? 0
      neighborLines.push(
        `- (${score.toFixed(2)}) "${compactLine(row.body, MAX_NEIGHBOR_CHARS)}" -> ${rowKeys.join(', ')}`,
      )
      if (neighborLines.length >= MAX_NEIGHBORS) break
    }
  }

  const excludeSet = new Set(
    (payload?.excludeKeys ?? []).map((k) => k.trim().toLowerCase()),
  )

  const examplesSection =
    neighborLines.length > 0
      ? `\n\nSimilar notes the user already tagged (use these to match their personal conventions):\n${neighborLines.join('\n')}`
      : ''

  const response = await fetch(OPENROUTER_CHAT_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'http://localhost:1234',
      'X-Title': 'Second Brain',
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      max_tokens: 180,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You classify personal notes (Dutch or English) against the user\'s taxonomy. Use the similar previously tagged notes to match the user\'s exact labeling habits. Pick 0 to 3 high-confidence tag keys from the catalog. Never invent keys. Prefer returning fewer or zero tags over guessing. Return strict JSON: {"tags":[{"key":"type:slug","confidence":0.0..1.0}]}.',
        },
        {
          role: 'user',
          content: `Catalog:\n${catalogLines.join('\n')}${examplesSection}\n\nNote to tag:\n${body.slice(0, MAX_BODY_CHARS)}`,
        },
      ],
    }),
  })

  if (!response.ok) {
    throw new Error(
      `OpenRouter suggest-tags failed (${response.status}): ${await response.text()}`,
    )
  }

  const json = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const content = json.choices?.[0]?.message?.content ?? ''
  const keys = parseSuggestedTagKeys(
    content,
    new Set(catalogByKey.keys()),
    excludeSet,
  )

  const suggestions: SuggestedTag[] = []
  for (const key of keys) {
    const match = catalogByKey.get(key)
    if (match) suggestions.push(match)
  }

  return {
    suggestions,
    model,
    enabled: true,
    neighborCount: neighborLines.length,
  }
}) satisfies BasedFunction<SuggestTagsPayload>
