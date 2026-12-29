import { generateTranscription } from '@tanstack/ai'
import { createOpenaiTranscription } from '@tanstack/ai-openai'
import { expect, test } from './fixtures'

/**
 * The request is multipart, and aimock does not record multipart fields. So
 * the adapter gets a `fetch` that keeps the form and answers in the shape that
 * OpenAI documents for gpt-transcribe.
 */
function recordingFetch(forms: Array<FormData>): typeof fetch {
  return async (input, init) => {
    forms.push(await new Request(input, init).formData())
    return Response.json({
      text: 'Bonjour tout le monde',
      languages: [{ code: 'fr' }],
    })
  }
}

const audio = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/mpeg' })

test('gpt-transcribe gets the language as languages', async () => {
  const forms: Array<FormData> = []
  await generateTranscription({
    adapter: createOpenaiTranscription('gpt-transcribe', 'test-key', {
      fetch: recordingFetch(forms),
    }),
    audio,
    threadId: 'gpt-transcribe-languages',
    language: 'fr',
  })

  expect(forms).toHaveLength(1)
  expect(forms[0]?.getAll('languages[]')).toEqual(['fr'])
  expect(forms[0]?.has('language')).toBe(false)
})

test('the result has the language that gpt-transcribe detected', async () => {
  const result = await generateTranscription({
    adapter: createOpenaiTranscription('gpt-transcribe', 'test-key', {
      fetch: recordingFetch([]),
    }),
    audio,
    threadId: 'gpt-transcribe-languages',
  })

  expect(result.text).toBe('Bonjour tout le monde')
  expect(result.language).toBe('fr')
})
