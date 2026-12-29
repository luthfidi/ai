import { generateSpeech } from '@tanstack/ai'
import { createCloudflareTTS } from '@tanstack/ai-cloudflare'
import { expect, test } from './fixtures'

// Deepgram puts linear16 audio in a WAV file when the request has no container.
for (const [format, container] of [
  ['pcm', 'none'],
  ['wav', 'wav'],
] as const) {
  test(`Cloudflare speech asks for ${format} in the right container`, async () => {
    let body: unknown
    await generateSpeech({
      adapter: createCloudflareTTS('@cf/deepgram/aura-2-en', {
        accountId: 'account',
        apiKey: 'test-key',
        fetch: async (url, init) => {
          body = await new Request(url, init).json()
          return new Response(new Uint8Array([1, 2, 3, 4]))
        },
      }),
      threadId: 'cloudflare-tts',
      text: 'Hello',
      format,
    })

    expect(body).toEqual({ text: 'Hello', encoding: 'linear16', container })
  })
}
