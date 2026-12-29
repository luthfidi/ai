import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { hindsight } from '@tanstack/ai-memory/hindsight'
import { expect, test } from './fixtures'

/**
 * A Hindsight server as it is now: the memory list works, and the bank profile
 * answers 410, because Hindsight removed that endpoint.
 */
const server = createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json')
  if (req.url?.includes('/memories/list')) {
    res.end(JSON.stringify({ items: [{ id: 'm1', text: 'Lives in Berlin' }] }))
    return
  }
  res.statusCode = 410
  res.end(JSON.stringify({ detail: 'Removed.' }))
})

test.beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
})

test.afterAll(() => {
  server.close()
})

test('hindsight() gives its memories to DevTools', async () => {
  const { port } = server.address() as AddressInfo
  const memory = hindsight({ baseUrl: `http://127.0.0.1:${port}` })

  const snapshot = await memory.inspect?.({
    threadId: 'thread-1',
    userId: 'alice',
  })

  expect(snapshot?.data).toEqual({
    memories: { items: [{ id: 'm1', text: 'Lives in Berlin' }] },
  })
})
