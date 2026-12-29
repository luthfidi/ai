import { generateTranscription } from '@tanstack/ai'
import { falTranscription } from '@tanstack/ai-fal'
import { test, expect } from './fixtures'

test('fal Turbo returns the transcript from the completed job', async () => {
  const replies = [
    { request_id: 'speech' },
    { status: 'COMPLETED' },
    { output: 'Good morning', partial: false },
  ]
  const adapter = falTranscription('fal-ai/speech-to-text/turbo', {
    apiKey: 'test-key',
    fetch: async () => Response.json(replies.shift()),
  })

  const result = await generateTranscription({
    adapter,
    threadId: 'transcription',
    audio: 'https://example.invalid/sample.wav',
  })

  expect(result.text).toBe('Good morning')
})

test('fal Scribe gets the language and returns the word times', async () => {
  const bodies: Array<unknown> = []
  const replies = [
    { request_id: 'speech' },
    { status: 'COMPLETED' },
    {
      text: 'Halo',
      language_code: 'ind',
      words: [{ type: 'word', text: 'Halo', start: 0.1, end: 0.5 }],
    },
  ]
  const adapter = falTranscription('fal-ai/elevenlabs/speech-to-text', {
    apiKey: 'test-key',
    fetch: async (_url, init) => {
      if (typeof init?.body === 'string') bodies.push(JSON.parse(init.body))
      return Response.json(replies.shift())
    },
  })

  const result = await generateTranscription({
    adapter,
    threadId: 'transcription',
    audio: 'https://example.invalid/sample.wav',
    language: 'ind',
  })

  expect(bodies).toEqual([
    {
      audio_url: 'https://example.invalid/sample.wav',
      language_code: 'ind',
    },
  ])
  expect(result.language).toBe('ind')
  expect(result.words).toEqual([{ word: 'Halo', start: 0.1, end: 0.5 }])
})
