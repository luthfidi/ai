import { generateTranscription } from '@tanstack/ai'
import { createElevenLabsTranscription } from '@tanstack/ai-elevenlabs'
import { falTranscription } from '@tanstack/ai-fal'
import { expect, test } from './fixtures'

const audio = btoa('fake-audio')

// aimock does not keep the audio of a request, so `fetch` answers here.
test('ElevenLabs uploads the bytes of a base64 string', async () => {
  let body: unknown
  await generateTranscription({
    adapter: createElevenLabsTranscription('scribe_v2', 'test-key', {
      fetch: async (_url, init) => {
        body = init?.body
        return Response.json({ language_code: 'en', text: 'Hi', words: [] })
      },
    }),
    threadId: 'transcription',
    audio,
  })

  const form = body as FormData
  expect(form.has('cloud_storage_url')).toBe(false)
  expect(await (form.get('file') as File).text()).toBe('fake-audio')
})

test('fal uploads the bytes of a base64 string', async () => {
  const uploads: Array<string> = []
  const inputs: Array<unknown> = []
  const replies = [
    { request_id: 'speech' },
    { status: 'COMPLETED' },
    { text: 'Hi' },
  ]
  await generateTranscription({
    adapter: falTranscription('fal-ai/whisper', {
      apiKey: 'test-key',
      fetch: async (url, init) => {
        const target = String(url)
        if (target.includes('/storage/')) {
          return Response.json({
            upload_url: 'https://upload.example.invalid/audio',
            file_url: 'https://cdn.example.invalid/audio',
          })
        }
        if (target.startsWith('https://upload.')) {
          uploads.push(await new Response(init?.body).text())
          return new Response(null)
        }
        if (init?.body) inputs.push(JSON.parse(String(init.body)))
        return Response.json(replies.shift())
      },
    }),
    threadId: 'transcription',
    audio,
  })

  expect(uploads).toEqual(['fake-audio'])
  expect(inputs).toEqual([{ audio_url: 'https://cdn.example.invalid/audio' }])
})
