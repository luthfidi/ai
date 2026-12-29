import { generateImage } from '@tanstack/ai'
import { falImage } from '@tanstack/ai-fal'
import { expect, test } from './fixtures'

test('fal Nano Banana Pro gets the resolution of an auto size', async () => {
  const bodies: Array<unknown> = []
  const replies: Array<unknown> = [
    { request_id: 'image' },
    { status: 'COMPLETED' },
    { images: [{ url: 'https://example.invalid/image.png' }] },
  ]

  await generateImage({
    adapter: falImage('fal-ai/nano-banana-pro', {
      apiKey: 'test-key',
      fetch: async (_url, init) => {
        if (typeof init?.body === 'string') bodies.push(JSON.parse(init.body))
        return Response.json(replies.shift())
      },
    }),
    threadId: 'fal-image',
    prompt: 'a cat',
    size: 'auto_4K',
  })

  expect(bodies).toEqual([
    { prompt: 'a cat', aspect_ratio: 'auto', resolution: '4K' },
  ])
})
