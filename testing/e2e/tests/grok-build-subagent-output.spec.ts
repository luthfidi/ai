import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { expect, test } from '@playwright/test'
import { EventType, chat } from '@tanstack/ai'
import { grokBuildText } from '@tanstack/ai-grok-build'
import { defineSandbox, withSandbox } from '@tanstack/ai-sandbox'
import { localProcessSandbox } from '@tanstack/ai-sandbox-local-process'

const sandbox = defineSandbox({
  id: 'grok-build-subagent-e2e',
  provider: localProcessSandbox(),
  workspace: { source: { type: 'none' } },
  lifecycle: { reuse: 'none', snapshot: 'none', destroyOnComplete: true },
  fileEvents: false,
})

const text = (value: string) => ({
  sessionUpdate: 'agent_message_chunk',
  content: { type: 'text', text: value },
})

/**
 * The messages that `grok agent stdio` 1.0.121 writes when the agent starts a
 * subagent and waits for it. The subagent has its own session.
 */
const turn = [
  [
    '_x.ai/session_notification',
    'main',
    {
      sessionUpdate: 'tool_call_delta_chunk',
      tool_call_id: 'call-1',
      tool_index: 0,
      name: 'spawn_subagent',
      arguments_delta: '{"description":"Read a file","background":false}',
    },
  ],
  [
    'session/update',
    'main',
    {
      sessionUpdate: 'tool_call',
      toolCallId: 'call-1',
      title: 'spawn_subagent',
      rawInput: { description: 'Read a file', background: false },
    },
  ],
  [
    '_x.ai/session_notification',
    'child',
    {
      sessionUpdate: 'tool_call_delta_chunk',
      tool_call_id: 'child-call-1',
      tool_index: 0,
      name: 'read_file',
      arguments_delta: '{"target_file":"a.txt"}',
    },
  ],
  [
    'session/update',
    'child',
    {
      sessionUpdate: 'tool_call',
      toolCallId: 'child-call-1',
      title: 'read_file',
      rawInput: { target_file: 'a.txt' },
    },
  ],
  [
    'session/update',
    'child',
    {
      sessionUpdate: 'tool_call_update',
      toolCallId: 'child-call-1',
      status: 'completed',
      content: [{ type: 'content', content: { type: 'text', text: 'alpha' } }],
    },
  ],
  ['session/update', 'child', text('Report of the subagent.')],
  [
    'session/update',
    'main',
    {
      sessionUpdate: 'tool_call_update',
      toolCallId: 'call-1',
      status: 'completed',
      content: [
        {
          type: 'content',
          content: { type: 'text', text: 'Report of the subagent.' },
        },
      ],
    },
  ],
  ['session/update', 'main', text('Answer of the agent.')],
]

test('the output of a Grok Build subagent stays out of the answer', async ({}, testInfo) => {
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
  'session/new': { sessionId: 'main' },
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
    for (const [name, sessionId, update] of turn) say({ method: name, params: { sessionId, update } })
  }
  if (id !== undefined) say({ id, result: results[method] })
}
`,
    { mode: 0o700 },
  )

  const tools: Array<string> = []
  let answer = ''
  for await (const chunk of chat({
    adapter: grokBuildText('grok-build', {
      grokExecutable: executable,
      transport: 'stdio',
    }),
    middleware: [withSandbox(sandbox)],
    threadId: 'thread-grok-subagent',
    messages: [{ role: 'user', content: 'Read a.txt with a subagent.' }],
  })) {
    if (chunk.type === EventType.RUN_ERROR) throw new Error(chunk.message)
    if (chunk.type === EventType.TOOL_CALL_START) tools.push(chunk.toolCallName)
    if (chunk.type === EventType.TEXT_MESSAGE_CONTENT) answer += chunk.delta
  }

  expect(answer).toBe('Answer of the agent.')
  expect(tools).toEqual(['spawn_subagent'])
})
