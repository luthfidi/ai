import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { expect, test } from '@playwright/test'
import { chat } from '@tanstack/ai'
import { grokBuildText } from '@tanstack/ai-grok-build'
import { defineSandbox, withSandbox } from '@tanstack/ai-sandbox'
import { localProcessSandbox } from '@tanstack/ai-sandbox-local-process'

const sandbox = defineSandbox({
  id: 'grok-build-plan-approval-e2e',
  provider: localProcessSandbox(),
  workspace: { source: { type: 'none' } },
  lifecycle: { reuse: 'none', snapshot: 'none', destroyOnComplete: true },
  fileEvents: false,
})

/**
 * Like `grok agent stdio` 1.0.121, the fake CLI asks the client to approve its
 * plan. With an approval it goes on with the work. With an error it cancels
 * the turn.
 */
const fakeGrok = `#!/usr/bin/env node
const say = (message) => console.log(JSON.stringify({ jsonrpc: '2.0', ...message }))
const results = {
  initialize: { protocolVersion: 1, agentCapabilities: {}, authMethods: [{ id: 'xai.api_key', name: 'API key' }] },
  authenticate: {},
  'session/new': { sessionId: 'session-1' },
}
let promptId
function answer(line) {
  const { id, method, result } = JSON.parse(line)
  if (method === 'session/prompt') {
    promptId = id
    say({ id: 'plan-1', method: '_x.ai/exit_plan_mode', params: { sessionId: 'session-1', toolCallId: 'call-1', planContent: '# Plan' } })
  } else if (id === 'plan-1') {
    const approved = result?.outcome === 'approved'
    if (approved) say({ method: 'session/update', params: { sessionId: 'session-1', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Implemented.' } } } })
    say({ id: promptId, result: { stopReason: approved ? 'end_turn' : 'cancelled' } })
  } else if (id !== undefined) say({ id, result: results[method] })
}
let buffer = ''
process.stdin.on('data', (data) => {
  buffer += data
  const lines = buffer.split('\\n')
  buffer = lines.pop()
  lines.forEach(answer)
})
`

test('Grok Build goes on after it makes a plan', async ({}, testInfo) => {
  test.skip(process.platform === 'win32', 'The fake CLI uses a POSIX shebang')
  const executable = testInfo.outputPath('grok')
  await mkdir(dirname(executable), { recursive: true })
  await writeFile(executable, fakeGrok, { mode: 0o700 })

  const result = await chat({
    adapter: grokBuildText('grok-build', {
      grokExecutable: executable,
      transport: 'stdio',
    }),
    middleware: [withSandbox(sandbox)],
    threadId: 'thread-grok-plan',
    messages: [{ role: 'user', content: 'Refactor the parser.' }],
    stream: false,
  })

  expect(result.text).toBe('Implemented.')
})
