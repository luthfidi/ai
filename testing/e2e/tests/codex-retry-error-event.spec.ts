import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { expect, test } from '@playwright/test'
import { chat } from '@tanstack/ai'
import { codexText } from '@tanstack/ai-codex'
import { defineSandbox, withSandbox } from '@tanstack/ai-sandbox'
import { localProcessSandbox } from '@tanstack/ai-sandbox-local-process'

const sandbox = defineSandbox({
  id: 'codex-retry-e2e',
  provider: localProcessSandbox(),
  workspace: { source: { type: 'none' } },
  lifecycle: { reuse: 'none', snapshot: 'none', destroyOnComplete: true },
  fileEvents: false,
})

/**
 * The fake CLI writes the lines of `codex exec --experimental-json` for a turn
 * that loses its connection two times. Codex reports each retry as an `error`
 * event, waits, and goes on.
 */
test('codex finishes the run after it reconnects', async ({}, testInfo) => {
  test.skip(process.platform === 'win32', 'The fake CLI uses a POSIX shebang')
  const executable = testInfo.outputPath('codex')
  await mkdir(dirname(executable), { recursive: true })
  await writeFile(
    executable,
    [
      '#!/usr/bin/env node',
      'const say = (event) => console.log(JSON.stringify(event))',
      'process.stdin.resume()',
      'process.stdin.on("end", () => {',
      '  say({ type: "thread.started", thread_id: "thread-1" })',
      '  say({ type: "turn.started" })',
      '  say({ type: "error", message: "Reconnecting... 2/5 (stream disconnected)" })',
      '  say({ type: "error", message: "Reconnecting... 3/5 (stream disconnected)" })',
      '  setTimeout(() => {',
      '    say({ type: "item.completed", item: { id: "item_0", type: "agent_message", text: "All tests pass." } })',
      '    say({ type: "turn.completed", usage: { input_tokens: 1, output_tokens: 1 } })',
      '  }, 200)',
      '})',
    ].join('\n') + '\n',
    { mode: 0o700 },
  )

  const result = await chat({
    adapter: codexText('gpt-5.1-codex', { codexExecutable: executable }),
    middleware: [withSandbox(sandbox)],
    threadId: 'thread-codex-retry',
    messages: [{ role: 'user', content: 'Fix the failing test.' }],
    stream: false,
  })

  expect(result.text).toBe('All tests pass.')
})
