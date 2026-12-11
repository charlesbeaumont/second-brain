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

  console.log(
    `MCP integration test passed: ${tools.length} tools, ui://second-brain/app.html (${Math.round(res.contents[0].text.length / 1024)} KB), bulk upsert/capture/context/search/update verified.`,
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
