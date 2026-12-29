import { generateSpeech } from '@tanstack/ai'
import { falSpeech } from '@tanstack/ai-fal'
import { expect, test } from './fixtures'

function setup() {
  const bodies: Array<unknown> = []
  const replies: Array<unknown> = [
    { request_id: 'speech' },
    { status: 'COMPLETED' },
    { audio: { url: 'data:audio/mpeg;base64,QUJD' } },
  ]
  const config = {
    apiKey: 'test-key',
    fetch: async (_url: unknown, init?: RequestInit) => {
      if (typeof init?.body === 'string') bodies.push(JSON.parse(init.body))
      return Response.json(replies.shift())
    },
  }
  return { bodies, config }
}

test('fal Maya gets the voice description in prompt', async () => {
  const { bodies, config } = setup()
  await generateSpeech({
    adapter: falSpeech('fal-ai/maya', config),
    threadId: 'fal-speech',
    text: 'Hello',
    modelOptions: { prompt: 'A calm old man' },
  })
  expect(bodies).toEqual([{ prompt: 'A calm old man', text: 'Hello' }])
})

test('fal MiniMax gets the voice and the speed in voice_setting', async () => {
  const { bodies, config } = setup()
  await generateSpeech({
    adapter: falSpeech('fal-ai/minimax/speech-2.8-hd', config),
    threadId: 'fal-speech',
    text: 'Hello',
    voice: 'Calm_Woman',
    speed: 1.2,
  })
  expect(bodies).toEqual([
    {
      prompt: 'Hello',
      text: 'Hello',
      voice_setting: { voice_id: 'Calm_Woman', speed: 1.2 },
    },
  ])
})
