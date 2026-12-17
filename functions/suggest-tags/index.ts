import type { BasedFunction } from '@based'
import type { EntityType } from '../../packages/core/entities.js'
import { getOpenRouterApiKey } from '../embeddings.js'

export const TAG_SUGGESTION_MODEL = 'google/gemini-2.5-flash-lite'
const OPENROUTER_CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions'
const MAX_BODY_CHARS = 2_000
const MAX_SUGGESTIONS = 3

export type SuggestTagsPayload = {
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
}

export const parseSuggestedTagKeys = (
  rawContent: string,
  allowedKeys: ReadonlySet<string>,
  excludeKeys: ReadonlySet<string>,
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

  const out: string[] = []
  const seen = new Set<string>()
  for (const entry of rawList) {
    if (typeof entry !== 'string') continue
    const key = entry.trim().toLowerCase()
    if (!allowedKeys.has(key) || excludeKeys.has(key) || seen.has(key)) continue
    seen.add(key)
    out.push(key)
    if (out.length >= MAX_SUGGESTIONS) break
  }
  return out
}

export default (async (based, payload): Promise<SuggestTagsResult> => {
  const model = payload?.model?.trim() || TAG_SUGGESTION_MODEL
  const body = payload?.body?.trim() ?? ''
  if (body.length < 4) {
    return { suggestions: [], model, enabled: true }
  }

  const apiKey = await getOpenRouterApiKey(based)
  if (!apiKey) {
    return { suggestions: [], model, enabled: false }
  }

  const { people, projects, topics } = await based
    .query({
      people: based.db
        .query('person')
        .include('name', 'slug', 'role', 'archivedAt')
        .range(0, 500),
      projects: based.db
        .query('project')
        .include('name', 'slug', 'scope', 'status', 'archivedAt')
        .range(0, 500),
      topics: based.db
        .query('topic')
        .include('name', 'slug', 'scope', 'archivedAt')
        .range(0, 500),
    })
    .get()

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
    catalogLines.push(`${key} | ${p.name} (${p.scope ?? 'work'})`)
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
    catalogLines.push(`${key} | ${t.name} (${t.scope ?? 'work'})`)
  }

  if (catalogLines.length === 0) {
    return { suggestions: [], model, enabled: true }
  }

  const excludeSet = new Set(
    (payload?.excludeKeys ?? []).map((k) => k.trim().toLowerCase()),
  )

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
      max_tokens: 120,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You classify personal notes (Dutch or English) against an existing taxonomy. Pick 0 to 3 high-confidence tag keys from the provided catalog. Never invent keys. Return strict JSON: {"tags":["type:slug",...]}. Return {"tags":[]} if unsure.',
        },
        {
          role: 'user',
          content: `Catalog:\n${catalogLines.join('\n')}\n\nNote:\n${body.slice(0, MAX_BODY_CHARS)}`,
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

  return { suggestions, model, enabled: true }
}) satisfies BasedFunction<SuggestTagsPayload>
