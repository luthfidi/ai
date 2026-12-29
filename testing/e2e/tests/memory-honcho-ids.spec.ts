import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { honcho } from '@tanstack/ai-memory/honcho'
import { expect, test } from './fixtures'

/**
 * The routes of a Honcho server that `save` and `recall` use. The real
 * `@honcho-ai/sdk` sits in front of it, and that SDK checks the ids.
 */
const messages: Array<{ peer_id: string; content: string }> = []
const server = createServer(async (req, res) => {
  const chunks: Array<Buffer> = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  const body = JSON.parse(Buffer.concat(chunks).toString() || '{}')
  res.setHeader('Content-Type', 'application/json')
  if (req.url?.endsWith('/messages')) {
    messages.push(...body.messages)
    res.end(JSON.stringify(body.messages))
  } else if (req.url?.endsWith('/chat')) {
    res.end(JSON.stringify({ content: 'The user lives in Berlin.' }))
  } else {
    res.end(JSON.stringify({ id: body.id, metadata: {}, configuration: {} }))
  }
})

test.beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
})

test.afterAll(() => {
  server.close()
})

test('honcho() saves and recalls for a user id that is an email', async () => {
  const { port } = server.address() as AddressInfo
  const memory = honcho({ baseURL: `http://127.0.0.1:${port}` })
  const scope = { threadId: 'chat:1', userId: 'alice@example.com' }

  const receipts = await memory.save(scope, {
    user: 'I live in Berlin',
    assistant: 'Noted.',
  })
  expect(receipts.map(({ ok, error }) => ({ ok, error }))).toEqual([
    { ok: true, error: undefined },
  ])
  expect(messages.map((message) => message.peer_id)).toEqual([
    'alice_40_example_2e_com',
    'assistant',
  ])

  const recalled = await memory.recall(scope, 'Where do I live?')
  expect(recalled.systemPrompt).toBe('The user lives in Berlin.')
})
