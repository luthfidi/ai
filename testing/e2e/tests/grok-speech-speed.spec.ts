import { createServer } from 'node:http'
import { json } from 'node:stream/consumers'
import { generateSpeech } from '@tanstack/ai'
import { createGrokSpeech } from '@tanstack/ai-grok'
import { expect, test } from './fixtures'
import type { AddressInfo } from 'node:net'

test('Grok speech sends the speed', async () => {
  let body: unknown
  const server = createServer(async (request, response) => {
    body = await json(request)
    response.end('audio')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

  try {
    const { port } = server.address() as AddressInfo
    await generateSpeech({
      adapter: createGrokSpeech('grok-tts', 'test-key', {
        baseURL: `http://127.0.0.1:${port}`,
      }),
      threadId: 'grok-speech',
      text: 'Hello',
      speed: 1.2,
    })
  } finally {
    server.close()
  }

  expect(body).toMatchObject({ text: 'Hello', speed: 1.2 })
})
