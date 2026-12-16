import assert from 'node:assert/strict'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'

const run = `mcptest${Date.now()}`
const serverPath = join(process.cwd(), 'clients', 'mcp', 'dist', 'server.mjs')
const baseUrl = process.env.SECOND_BRAIN_URL || 'ws://127.0.0.1:1234'

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [serverPath],
  env: { ...process.env, SECOND_BRAIN_URL: baseUrl },
})

const client = new Client({ name: 'second-brain-mcp-test', version: '0.1.0' })
const createdSnippetIds = []
const createdEntities = []

try {
  await client.connect(transport)

  const { tools } = await client.listTools()
  const names = tools.map((t) => t.name).sort()
  assert.deepEqual(names, [
    'capture_snippets',
    'delete_snippet',
    'get_context',
    'list_entities',
    'search_brain',
    'update_snippet',
    'update_snippets',
    'upsert_entities',
  ])

  for (const tool of tools) {
    const uiMeta = tool._meta?.ui
    assert.equal(
      uiMeta?.resourceUri,
      'ui://second-brain/app.html',
      `${tool.name} missing _meta.ui.resourceUri`,
    )
  }

  const readOnlyNames = new Set([
    'search_brain',
    'get_context',
    'list_entities',
  ])
  for (const tool of tools) {
    assert.equal(
      Boolean(tool.annotations?.readOnlyHint),
      readOnlyNames.has(tool.name),
      `${tool.name} readOnlyHint mismatch`,
    )
  }

  const res = await client.readResource({ uri: 'ui://second-brain/app.html' })
  assert.equal(res.contents.length, 1)
  assert.equal(res.contents[0].mimeType, 'text/html;profile=mcp-app')
  assert.ok(res.contents[0].text.includes('<!doctype html>'))
  assert.ok(res.contents[0].text.includes('<script>'))

  const personName = `McpPerson ${run}`
  const projectName = `McpProject ${run}`
  const upserted = await client.callTool({
    name: 'upsert_entities',
    arguments: {
      entities: [
        { type: 'person', name: personName, role: 'Architect' },
        { type: 'project', name: projectName, scope: 'work', status: 'active' },
      ],
    },
  })
  assert.ok(upserted.content[0].text.includes(personName))
  const entitiesStruct = upserted.structuredContent
  for (const e of entitiesStruct.entities) {
    if (e.name === personName || e.name === projectName) {
      createdEntities.push({ type: e.type, id: e.id })
    }
  }
  assert.equal(createdEntities.length, 2)

  const captured = await client.callTool({
    name: 'capture_snippets',
    arguments: {
      items: [
        {
          body: `${run} Verbatim Dutch gedachte over MCP apps`,
          kind: 'thought',
          projects: [projectName],
        },
        {
          body: `${run} Follow up with ${personName} on rollout`,
          kind: 'thread',
          people: [personName],
          projects: [projectName],
        },
      ],
    },
  })
  assert.equal(captured.structuredContent.snippets.length, 2)
  for (const s of captured.structuredContent.snippets)
    createdSnippetIds.push(s.id)

  const ctxRes = await client.callTool({
    name: 'get_context',
    arguments: { entity: personName, type: 'person' },
  })
  assert.equal(ctxRes.structuredContent.focusEntity.name, personName)
  assert.equal(ctxRes.structuredContent.snippets.length, 1)
  assert.equal(ctxRes.structuredContent.snippets[0].kind, 'thread')

  const searchRes = await client.callTool({
    name: 'search_brain',
    arguments: { query: `${run} Verbatim Dutch`, includeSemantic: false },
  })
  assert.equal(searchRes.structuredContent.snippets.length, 1)

  const threadId = ctxRes.structuredContent.snippets[0].id
  const updated = await client.callTool({
    name: 'update_snippet',
    arguments: { id: threadId, status: 'resolved' },
  })
  assert.equal(updated.structuredContent.snippets[0].status, 'resolved')

  const unknownPerson = `Nobody ${run}`
  const unplacedItems = [
    { body: `${run} unplaced capture`, people: [unknownPerson] },
  ]
  const unplaced = await client.callTool({
    name: 'capture_snippets',
    arguments: { items: unplacedItems },
  })
  assert.equal(unplaced.structuredContent.view, 'assign')
  const unplacedSnippet = unplaced.structuredContent.snippets[0]
  createdSnippetIds.push(unplacedSnippet.id)
  assert.equal(unplacedSnippet.unassigned, true)
  assert.ok(unplaced.content[0].text.includes(unknownPerson))
  assert.ok(
    !unplaced.structuredContent.entities.some((e) => e.name === unknownPerson),
  )

  const retried = await client.callTool({
    name: 'capture_snippets',
    arguments: { items: unplacedItems, format: 'text' },
  })
  assert.equal(retried.structuredContent, undefined)
  assert.ok(retried.content[0].text.includes(`#${unplacedSnippet.id}`))
  assert.ok(!retried.content[0].text.includes('Note for assistant'))
  assert.ok(retried.content[0].text.includes('Already captured 1 snippet'))
  assert.ok(
    retried.content[0].text.includes(
      `Already existed, nothing new saved: #${unplacedSnippet.id}`,
    ),
  )
  assert.ok(retried.content[0].text.includes('Labels not found'))
  assert.ok(retried.content[0].text.includes(unknownPerson))

  const rejected = await client.callTool({
    name: 'update_snippets',
    arguments: {
      updates: [
        {
          id: unplacedSnippet.id,
          add: [{ type: 'person', name: unknownPerson }],
        },
      ],
    },
  })
  assert.ok(rejected.content[0].text.includes('Skipped'))

  const placed = await client.callTool({
    name: 'update_snippets',
    arguments: {
      updates: [
        {
          id: unplacedSnippet.id,
          add: [{ type: 'person', name: personName }],
          archived: true,
        },
      ],
    },
  })
  assert.equal(placed.structuredContent.snippets[0].unassigned, false)

  const sinceToday = new Date().toISOString().slice(0, 10)
  const visible = await client.callTool({
    name: 'search_brain',
    arguments: {
      query: `${run} unplaced`,
      includeSemantic: false,
      since: sinceToday,
    },
  })
  assert.equal(visible.structuredContent.snippets.length, 0)
  const withArchived = await client.callTool({
    name: 'search_brain',
    arguments: {
      query: `${run} unplaced`,
      includeSemantic: false,
      since: sinceToday,
      includeArchived: true,
    },
  })
  assert.equal(withArchived.structuredContent.snippets.length, 1)

  const doomed = await client.callTool({
    name: 'capture_snippets',
    arguments: { items: [{ body: `${run} delete me` }] },
  })
  const doomedId = doomed.structuredContent.snippets[0].id
  const deleted = await client.callTool({
    name: 'delete_snippet',
    arguments: { id: doomedId },
  })
  assert.equal(deleted.content[0].text, `Deleted snippet #${doomedId}.`)
  const afterDelete = await client.callTool({
    name: 'search_brain',
    arguments: { query: `${run} delete me`, includeSemantic: false },
  })
  assert.equal(afterDelete.structuredContent.snippets.length, 0)

  console.log(
    `MCP integration test passed: ${tools.length} tools, ui://second-brain/app.html (${Math.round(res.contents[0].text.length / 1024)} KB), bulk upsert/capture/context/search/update, unresolved names, retries, text format and bulk updates verified.`,
  )
} finally {
  for (const id of createdSnippetIds) {
    await client
      .callTool({ name: 'delete_snippet', arguments: { id } })
      .catch(() => {})
  }
  // Remove temporary test entities directly via HTTP so real Bear brain stays spotless
  const httpBase = baseUrl.replace(/^ws/, 'http')
  for (const e of createdEntities) {
    await fetch(`${httpBase}/delete-entity`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(e),
    }).catch(() => {})
  }
  await client.close()
}
