import { generateTranscription } from '@tanstack/ai'
import { createGrokTranscription } from '@tanstack/ai-grok'
import { expect, test } from './fixtures'

// xAI can ignore a form field that comes after `file`.
test('Grok transcription sends the file after the options', async () => {
  let body = ''
  await generateTranscription({
    adapter: createGrokTranscription('grok-stt', 'test-key'),
    threadId: 'grok-transcription',
    audio: new Blob(['audio'], { type: 'audio/mpeg' }),
    language: 'en',
    modelOptions: { diarize: true },
    wrapFetch: () => async (url, init) => {
      body = await new Request(url, init).text()
      return Response.json({ text: 'Hello', language: 'en', duration: 1 })
    },
  })

  const fields = [...body.matchAll(/ name="(\w+)"/g)].map((match) => match[1])
  expect(fields).toEqual(['language', 'diarize', 'file'])
})
