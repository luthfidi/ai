import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { expect, test } from '@playwright/test'
import { EventType, chat, toolDefinition } from '@tanstack/ai'
import { grokBuildText } from '@tanstack/ai-grok-build'
import { defineSandbox, withSandbox } from '@tanstack/ai-sandbox'
import { localProcessSandbox } from '@tanstack/ai-sandbox-local-process'
import { z } from 'zod'

const sandbox = defineSandbox({
  id: 'grok-build-bridged-tool-e2e',
  provider: localProcessSandbox(),
  workspace: { source: { type: 'none' } },
  lifecycle: { reuse: 'none', snapshot: 'none', destroyOnComplete: true },
  fileEvents: false,
})

/**
 * The fake CLI calls the tool over the MCP bridge. It writes the messages of
 * `grok agent stdio` 1.0.121 for a `use_tool` call.
 */
const fakeGrok = `#!/usr/bin/env node
const say = (message) => console.log(JSON.stringify({ jsonrpc: '2.0', ...message }))
const results = {
  initialize: { protocolVersion: 1, agentCapabilities: { mcpCapabilities: { http: true } }, authMethods: [{ id: 'xai.api_key', name: 'API key' }] },
  authenticate: {},
  'session/new': { sessionId: 'session-1' },
  'session/prompt': { stopReason: 'end_turn' },
}
const input = { tool_name: 'tanstack__lookup_ticket', tool_input: { ticketId: 'T-1' } }
const update = (method, update) => say({ method, params: { sessionId: 'session-1', update } })
let mcp
async function callTool() {
  const response = await fetch(mcp.url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...Object.fromEntries(mcp.headers.map(({ name, value }) => [name, value])) },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'lookup_ticket', arguments: input.tool_input } }),
  })
  const body = await response.text()
  return JSON.parse(body.slice(body.indexOf('{'))).result.content[0].text
}
async function answer(line) {
  const { id, method, params } = JSON.parse(line)
  if (method === 'session/new') mcp = params.mcpServers[0]
  if (method === 'session/prompt') {
    update('_x.ai/session_notification', { sessionUpdate: 'tool_call_delta_chunk', tool_call_id: 'call-1', tool_index: 0, name: 'use_tool', arguments_delta: JSON.stringify(input) })
    update('session/update', { sessionUpdate: 'tool_call', toolCallId: 'call-1', title: 'use_tool', rawInput: input })
    update('session/update', { sessionUpdate: 'tool_call_update', toolCallId: 'call-1', title: input.tool_name, kind: 'other', rawInput: { variant: 'UseTool', ...input } })
    update('_x.ai/session_notification', { sessionUpdate: 'interaction_resolved', tool_call_id: 'call-1' })
    const output = { OkayOutput: await callTool() }
    update('session/update', { sessionUpdate: 'tool_call_update', toolCallId: 'call-1', status: 'completed', rawOutput: { type: 'MCP', tool_name: 'lookup_ticket', server_name: 'tanstack', output } })
  }
  if (id !== undefined) say({ id, result: results[method] })
}
let buffer = ''
process.stdin.on('data', (data) => {
  buffer += data
  const lines = buffer.split('\\n')
  buffer = lines.pop()
  lines.forEach(answer)
})
`

test('Grok Build calls a chat() tool by its own name', async ({}, testInfo) => {
  test.skip(process.platform === 'win32', 'The fake CLI uses a POSIX shebang')
  const executable = testInfo.outputPath('grok')
  await mkdir(dirname(executable), { recursive: true })
  await writeFile(executable, fakeGrok, { mode: 0o700 })

  const lookupTicket = toolDefinition({
    name: 'lookup_ticket',
    description: 'Look up an issue ticket by id',
    inputSchema: z.object({ ticketId: z.string() }),
  }).server(({ ticketId }) => ({ ticketId, status: 'open' }))

  const seen: Array<unknown> = []
  for await (const chunk of chat({
    adapter: grokBuildText('grok-build', {
      grokExecutable: executable,
      transport: 'stdio',
    }),
    tools: [lookupTicket],
    middleware: [withSandbox(sandbox)],
    threadId: 'thread-grok-bridged-tool',
    messages: [{ role: 'user', content: 'What is the status of T-1?' }],
  })) {
    if (chunk.type === EventType.RUN_ERROR) throw new Error(chunk.message)
    if (chunk.type === EventType.TOOL_CALL_START) seen.push(chunk.toolCallName)
    if (chunk.type === EventType.TOOL_CALL_ARGS) seen.push(chunk.delta)
    if (chunk.type === EventType.TOOL_CALL_RESULT) seen.push(chunk.content)
  }

  expect(seen).toEqual([
    'lookup_ticket',
    JSON.stringify({ title: 'lookup_ticket', ticketId: 'T-1' }),
    JSON.stringify({ ticketId: 'T-1', status: 'open' }),
  ])
})
