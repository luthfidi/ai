import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { expect, test } from '@playwright/test'
import { EventType, chat } from '@tanstack/ai'
import { grokBuildText } from '@tanstack/ai-grok-build'
import { defineSandbox, withSandbox } from '@tanstack/ai-sandbox'
import { localProcessSandbox } from '@tanstack/ai-sandbox-local-process'

const sandbox = defineSandbox({
  id: 'grok-build-tool-call-e2e',
  provider: localProcessSandbox(),
  workspace: { source: { type: 'none' } },
  lifecycle: { reuse: 'none', snapshot: 'none', destroyOnComplete: true },
  fileEvents: false,
})

const input = { command: 'echo hello', description: 'Say hello' }

/**
 * The messages that `grok agent stdio` 1.0.121 writes for one shell command,
 * with a model that streams the arguments in parts.
 */
const turn = [
  [
    '_x.ai/session_notification',
    {
      sessionUpdate: 'tool_call_delta_chunk',
      tool_call_id: 'call-1',
      tool_index: 0,
      name: 'run_terminal_command',
      arguments_delta: '{"command":"',
    },
  ],
  [
    '_x.ai/session_notification',
    {
      sessionUpdate: 'tool_call_delta_chunk',
      tool_index: 0,
      arguments_delta: 'echo hello","description":"Say hello"}',
    },
  ],
  [
    'session/update',
    {
      sessionUpdate: 'tool_call',
      toolCallId: 'call-1',
      title: 'run_terminal_command',
      rawInput: input,
    },
  ],
  // The permission request has an answer. The command did not run yet.
  [
    '_x.ai/session_notification',
    {
      sessionUpdate: 'interaction_resolved',
      tool_call_id: 'call-1',
    },
  ],
  [
    'session/update',
    {
      sessionUpdate: 'tool_call_update',
      toolCallId: 'call-1',
      status: 'completed',
      content: [{ type: 'content', content: { type: 'text', text: 'hello' } }],
    },
  ],
  [
    'session/update',
    {
      sessionUpdate: 'agent_message_chunk',
      content: { type: 'text', text: 'Done.' },
    },
  ],
]

test('a Grok Build tool call has its input and one result', async ({}, testInfo) => {
  test.skip(process.platform === 'win32', 'The fake CLI uses a POSIX shebang')
  const executable = testInfo.outputPath('grok')
  await mkdir(dirname(executable), { recursive: true })
  await writeFile(
    executable,
    `#!/usr/bin/env node
const turn = ${JSON.stringify(turn)}
const say = (message) => console.log(JSON.stringify({ jsonrpc: '2.0', ...message }))
const results = {
  initialize: { protocolVersion: 1, agentCapabilities: {}, authMethods: [{ id: 'xai.api_key', name: 'API key' }] },
  authenticate: {},
  'session/new': { sessionId: 'session-1' },
  'session/prompt': { stopReason: 'end_turn' },
}
let buffer = ''
process.stdin.on('data', (data) => {
  buffer += data
  const lines = buffer.split('\\n')
  buffer = lines.pop()
  lines.forEach(answer)
})
function answer(line) {
  const { id, method } = JSON.parse(line)
  if (method === 'session/prompt') {
    for (const [name, update] of turn) say({ method: name, params: { sessionId: 'session-1', update } })
  }
  if (id !== undefined) say({ id, result: results[method] })
}
`,
    { mode: 0o700 },
  )

  const calls: Array<unknown> = []
  for await (const chunk of chat({
    adapter: grokBuildText('grok-build', {
      grokExecutable: executable,
      transport: 'stdio',
    }),
    middleware: [withSandbox(sandbox)],
    threadId: 'thread-grok-tool-call',
    messages: [{ role: 'user', content: 'Say hello.' }],
  })) {
    if (chunk.type === EventType.RUN_ERROR) throw new Error(chunk.message)
    if (chunk.type === EventType.TOOL_CALL_ARGS) calls.push(chunk.delta)
    if (chunk.type === EventType.TOOL_CALL_RESULT) calls.push(chunk.content)
  }

  expect(calls).toEqual([
    JSON.stringify({ title: 'run_terminal_command', ...input }),
    'hello',
  ])
})
