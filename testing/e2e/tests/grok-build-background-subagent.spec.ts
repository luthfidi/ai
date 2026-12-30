import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { expect, test } from '@playwright/test'
import { EventType, chat } from '@tanstack/ai'
import { grokBuildText } from '@tanstack/ai-grok-build'
import { defineSandbox, withSandbox } from '@tanstack/ai-sandbox'
import { localProcessSandbox } from '@tanstack/ai-sandbox-local-process'

const sandbox = defineSandbox({
  id: 'grok-build-background-subagent-e2e',
  provider: localProcessSandbox(),
  workspace: { source: { type: 'none' } },
  lifecycle: { reuse: 'none', snapshot: 'none', destroyOnComplete: true },
  fileEvents: false,
})

test('a run waits for a Grok Build subagent in the background', async ({}, testInfo) => {
  test.skip(process.platform === 'win32', 'The fake CLI uses a POSIX shebang')
  const executable = testInfo.outputPath('grok')
  await mkdir(dirname(executable), { recursive: true })
  // The order of the messages is the order of `grok agent stdio` 1.0.121.
  await writeFile(
    executable,
    `#!/usr/bin/env node
const say = (message) => console.log(JSON.stringify({ jsonrpc: '2.0', ...message }))
const grok = (method, params) => say({ method: '_x.ai/' + method, params: { sessionId: 'main', ...params } })
const notify = (sessionUpdate, fields) => grok('session_notification', { update: { sessionUpdate, ...fields } })
const text = (value) => say({
  method: 'session/update',
  params: { sessionId: 'main', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: value } } },
})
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
    notify('subagent_spawned', { subagent_id: 'a' })
    text('I started a subagent.')
    notify('turn_completed', { prompt_id: 'prompt-1' })
    setTimeout(report, 500)
  }
  if (id !== undefined) say({ id, result: results[method] })
}
function report() {
  notify('subagent_finished', { subagent_id: 'a', will_wake: true })
  grok('queue/changed', { entries: [], runningPromptId: 'subagent-completed-a' })
  text('The subagent found 3 bugs.')
  notify('turn_completed', { prompt_id: 'subagent-completed-a' })
}
`,
    { mode: 0o700 },
  )

  const messages = new Map<string, string>()
  let finished = 0
  for await (const chunk of chat({
    adapter: grokBuildText('grok-build', {
      grokExecutable: executable,
      transport: 'stdio',
    }),
    middleware: [withSandbox(sandbox)],
    threadId: 'thread-grok-background-subagent',
    messages: [{ role: 'user', content: 'Find bugs with a subagent.' }],
  })) {
    if (chunk.type === EventType.RUN_ERROR) throw new Error(chunk.message)
    if (chunk.type === EventType.RUN_FINISHED) finished += 1
    if (chunk.type === EventType.TEXT_MESSAGE_CONTENT) {
      const before = messages.get(chunk.messageId) ?? ''
      messages.set(chunk.messageId, before + chunk.delta)
    }
  }

  expect([...messages.values()]).toEqual([
    'I started a subagent.',
    'The subagent found 3 bugs.',
  ])
  expect(finished).toBe(1)
})
