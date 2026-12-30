import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { expect, test } from '@playwright/test'
import { EventType, chat } from '@tanstack/ai'
import { grokBuildText } from '@tanstack/ai-grok-build'
import { defineSandbox, withSandbox } from '@tanstack/ai-sandbox'
import { localProcessSandbox } from '@tanstack/ai-sandbox-local-process'

const sandbox = defineSandbox({
  id: 'grok-build-command-output-e2e',
  provider: localProcessSandbox(),
  workspace: { source: { type: 'none' } },
  lifecycle: { reuse: 'none', snapshot: 'none', destroyOnComplete: true },
  fileEvents: false,
})

const output = 'héllo ✓\n'

/** The messages of `grok agent stdio` 1.0.121 for one shell command. */
const turn = [
  {
    sessionUpdate: 'tool_call',
    toolCallId: 'call-1',
    title: 'run_terminal_command',
    rawInput: { command: 'echo héllo ✓' },
  },
  {
    sessionUpdate: 'tool_call_update',
    toolCallId: 'call-1',
    status: 'completed',
    rawOutput: {
      type: 'Bash',
      output: Array.from(new TextEncoder().encode(output)),
      exit_code: 0,
    },
  },
]

test('a Grok Build shell command has its output as text', async ({}, testInfo) => {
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
    for (const update of turn) say({ method: 'session/update', params: { sessionId: 'session-1', update } })
  }
  if (id !== undefined) say({ id, result: results[method] })
}
`,
    { mode: 0o700 },
  )

  const results: Array<unknown> = []
  for await (const chunk of chat({
    adapter: grokBuildText('grok-build', {
      grokExecutable: executable,
      transport: 'stdio',
    }),
    middleware: [withSandbox(sandbox)],
    threadId: 'thread-grok-output',
    messages: [{ role: 'user', content: 'Say hello.' }],
  })) {
    if (chunk.type === EventType.RUN_ERROR) throw new Error(chunk.message)
    if (chunk.type === EventType.TOOL_CALL_RESULT) results.push(chunk.content)
  }

  expect(results).toEqual([
    JSON.stringify({ type: 'Bash', output, exit_code: 0 }),
  ])
})
