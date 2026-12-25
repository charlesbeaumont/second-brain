import type { BasedFunctionClient } from '@based'
import { slugify, type EntityType } from '../packages/core/entities.js'

export type EntityRefInput =
  | number
  | string
  | { id?: number; slug?: string; name?: string }

export type DestinationInput = {
  type: EntityType
  id?: number
  slug?: string
  name?: string
}

export const findEntityId = async (
  based: BasedFunctionClient,
  type: EntityType,
  ref: EntityRefInput,
): Promise<number | null> => {
  if (typeof ref === 'number') return ref
  if (typeof ref !== 'string' && ref.id !== undefined) return ref.id
  const raw = typeof ref === 'string' ? ref : (ref.slug ?? ref.name ?? '')
  const slug = slugify(raw.trim())
  if (!slug) throw new Error(`${type} reference requires id, slug, or name`)
  const existing = await based.db.query(type, { slug }).include('id').get()
  return existing ? existing.id : null
}

export const resolveEntityId = async (
  based: BasedFunctionClient,
  type: EntityType,
  ref: EntityRefInput,
): Promise<number> => {
  if (typeof ref === 'number') {
    if (!Number.isInteger(ref) || ref <= 0) {
      throw new Error(`Invalid ${type} id: ${ref}`)
    }
    return ref
  }

  if (typeof ref === 'string') {
    const trimmed = ref.trim()
    if (!trimmed) throw new Error(`Empty ${type} reference`)
    const slug = slugify(trimmed)
    const id = based.db.insert(type, { slug }, { name: trimmed, slug })
    await based.db.drain()
    return await id
  }

  if (ref.id !== undefined) {
    if (!Number.isInteger(ref.id) || ref.id <= 0) {
      throw new Error(`Invalid ${type} id: ${ref.id}`)
    }
    return ref.id
  }

  const rawName = ref.name?.trim()
  const slug = ref.slug ? slugify(ref.slug) : rawName ? slugify(rawName) : ''
  if (!slug) throw new Error(`${type} reference requires id, slug, or name`)

  const existing = await based.db.query(type, { slug }).include('id').get()
  if (existing) return existing.id

  const name = rawName || slug
  const id = based.db.insert(type, { slug }, { name, slug })
  await based.db.drain()
  return await id
}

export const resolveEntityList = async (
  based: BasedFunctionClient,
  type: EntityType,
  refs?: EntityRefInput[],
): Promise<number[]> => {
  if (!refs || refs.length === 0) return []
  const ids = await Promise.all(
    refs.map((ref) => resolveEntityId(based, type, ref)),
  )
  return [...new Set(ids)]
}
