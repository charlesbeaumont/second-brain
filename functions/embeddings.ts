import type { BasedFunctionClient } from '@based'
import { readKeychainSecret } from './keychain.js'

export const EMBEDDING_MODEL = 'openai/text-embedding-3-small'
export const EMBEDDING_DIMS = 1536
const OPENROUTER_EMBEDDINGS_URL = 'https://openrouter.ai/api/v1/embeddings'
const MAX_EMBED_CHARS = 8_000
const EMBED_BATCH_SIZE = 100
export const OPENROUTER_KEYCHAIN_ACCOUNT = 'openrouter-api-key'

export const getOpenRouterApiKey = async (
  based: BasedFunctionClient,
): Promise<string> => {
  const fromKeychain = readKeychainSecret(OPENROUTER_KEYCHAIN_ACCOUNT)
  if (fromKeychain) return fromKeychain
  const key = await based.query('based:secret', 'OPENROUTER_API_KEY').get()
  return typeof key === 'string' ? key.trim() : ''
}

export const hasOpenRouterApiKey = async (
  based: BasedFunctionClient,
): Promise<boolean> => (await getOpenRouterApiKey(based)).length > 0

export const embedTexts = async (
  based: BasedFunctionClient,
  texts: string[],
): Promise<Float32Array[] | null> => {
  if (texts.length === 0) return []
  const apiKey = await getOpenRouterApiKey(based)
  if (!apiKey) return null

  const inputs = texts.map((text) => text.slice(0, MAX_EMBED_CHARS))
  const response = await fetch(OPENROUTER_EMBEDDINGS_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'http://localhost:1234',
      'X-Title': 'Second Brain',
    },
    body: JSON.stringify({
      model: EMBEDDING_MODEL,
      input: inputs,
    }),
  })

  if (!response.ok) {
    throw new Error(
      `OpenRouter embeddings failed (${response.status}): ${await response.text()}`,
    )
  }

  const json = (await response.json()) as {
    data?: Array<{ index: number; embedding: number[] }>
  }

  if (!Array.isArray(json.data) || json.data.length !== inputs.length) {
    throw new Error('OpenRouter embeddings returned an unexpected payload')
  }

  const sorted = [...json.data].sort((a, b) => a.index - b.index)
  return sorted.map((entry) => {
    if (entry.embedding.length !== EMBEDDING_DIMS) {
      throw new Error(
        `Expected ${EMBEDDING_DIMS}-dim embedding, received ${entry.embedding.length}`,
      )
    }
    return new Float32Array(entry.embedding)
  })
}

export const embedSnippetsInBackground = (
  based: BasedFunctionClient,
  snippets: Array<{ id: number; body: string }>,
): void => {
  for (let start = 0; start < snippets.length; start += EMBED_BATCH_SIZE) {
    const chunk = snippets.slice(start, start + EMBED_BATCH_SIZE)
    void embedTexts(
      based,
      chunk.map((s) => s.body),
    )
      .then(async (vectors) => {
        if (!vectors) return
        for (let i = 0; i < chunk.length; i++) {
          based.db.update('snippet', chunk[i]!.id, {
            embedding: vectors[i]!,
            hasEmbedding: true,
          })
        }
        await based.db.drain()
      })
      .catch((err) => {
        console.warn(
          'background embedding skipped:',
          err instanceof Error ? err.message : err,
        )
      })
  }
}
