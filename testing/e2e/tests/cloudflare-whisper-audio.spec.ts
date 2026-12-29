import { generateTranscription } from '@tanstack/ai'
import { createCloudflareTranscription } from '@tanstack/ai-cloudflare'
import { expect, test } from './fixtures'

// The two Whisper models of Workers AI take the audio in different shapes.
for (const [model, audio] of [
  ['@cf/openai/whisper', [65, 66, 67]],
  ['@cf/openai/whisper-large-v3-turbo', 'QUJD'],
] as const) {
  test(`${model} gets the audio in the shape of its schema`, async () => {
    let body: unknown
    const result = await generateTranscription({
      adapter: createCloudflareTranscription(model, {
        accountId: 'account',
        apiKey: 'test-key',
        fetch: async (url, init) => {
          body = await new Request(url, init).json()
          return Response.json({ success: true, result: { text: 'Hello' } })
        },
      }),
      threadId: 'cloudflare-whisper',
      audio: new Uint8Array([65, 66, 67]).buffer,
    })

    expect(body).toEqual({ audio })
    expect(result.text).toBe('Hello')
  })
}
