import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mem0 } from '@tanstack/ai-memory/mem0'
import { expect, test } from './fixtures'

const API_KEY = 'mem0-admin-key'

/**
 * A secured mem0 server. Like `verify_auth` in mem0's `server/auth.py`, it
 * takes a bearer token for a login JWT, and reads an API key from `X-API-Key`.
 */
const server = createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json')
  if (req.headers.authorization || req.headers['x-api-key'] !== API_KEY) {
    res.statusCode = 401
    res.end(JSON.stringify({ detail: 'Invalid or expired token.' }))
    return
  }
  res.end(
    JSON.stringify({
      results:
        req.url === '/search' ? [{ id: 'm1', memory: 'Lives in Berlin' }] : [],
    }),
  )
})

test.beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
})

test.afterAll(() => {
  server.close()
})

test('mem0() recalls and saves on a server with an API key', async () => {
  const { port } = server.address() as AddressInfo
  const memory = mem0({ baseUrl: `http://127.0.0.1:${port}`, apiKey: API_KEY })
  const scope = { threadId: 'thread-1', userId: 'alice' }

  const recalled = await memory.recall(scope, 'Where do I live?')
  expect(recalled.systemPrompt).toContain('Lives in Berlin')

  const receipts = await memory.save(scope, {
    user: 'I live in Berlin',
    assistant: 'Noted.',
  })
  expect(receipts.map((receipt) => receipt.ok)).toEqual([true])
})
