import type { BasedFunction } from '@based'
import { captureSnippets, type CaptureItem } from '../capture.js'
import type { DestinationInput } from '../resolve-entities.js'

export type CaptureSnippetPayload = CaptureItem & {
  destinations?: DestinationInput[]
}

export default (async (based, payload) => {
  if (!payload || typeof payload.body !== 'string') {
    throw new Error('capture-snippet requires a non-empty body')
  }
  const { destinations, ...item } = payload
  const people = [...(item.people ?? [])]
  const projects = [...(item.projects ?? [])]
  const topics = [...(item.topics ?? [])]
  for (const dest of destinations ?? []) {
    if (dest.type === 'person') people.push(dest)
    else if (dest.type === 'project') projects.push(dest)
    else if (dest.type === 'topic') topics.push(dest)
    else throw new Error(`Invalid destination type: ${String(dest.type)}`)
  }
  const [result] = await captureSnippets(
    based,
    [{ ...item, people, projects, topics }],
    true,
  )
  const { id, uuid, duplicate, unassigned } = result!
  return duplicate ? { id, duplicate } : { id, uuid, duplicate, unassigned }
}) satisfies BasedFunction<CaptureSnippetPayload>
