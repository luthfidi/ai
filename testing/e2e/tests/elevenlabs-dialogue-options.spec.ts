import { generateSpeech } from '@tanstack/ai'
import { createElevenLabsSpeech } from '@tanstack/ai-elevenlabs'
import { expect, test } from './fixtures'

// aimock does not keep the query of a request, so `fetch` answers here.
test('an ElevenLabs dialogue keeps enableLogging and the context options', async () => {
  const requests: Array<{ url: URL; body: unknown }> = []
  await generateSpeech({
    adapter: createElevenLabsSpeech('eleven_v3', 'test-key', {
      fetch: async (url, init) => {
        requests.push({
          url: new URL(String(url)),
          body: JSON.parse(String(init?.body)),
        })
        return new Response(new Uint8Array([1]), {
          headers: { 'content-type': 'audio/mpeg' },
        })
      },
    }),
    threadId: 'dialogue',
    turns: [
      { text: 'Knock knock', voice: 'voice-a' },
      { text: 'Who is there?', voice: 'voice-b' },
    ],
    modelOptions: {
      enableLogging: false,
      previousText: 'before',
      nextText: 'after',
    },
  })

  expect(requests).toHaveLength(1)
  expect(requests[0]?.url.pathname).toBe('/v1/text-to-dialogue')
  expect(requests[0]?.url.searchParams.get('enable_logging')).toBe('false')
  expect(requests[0]?.body).toMatchObject({
    previous_text: 'before',
    future_text: 'after',
  })
})
