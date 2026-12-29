import { generateAudio } from '@tanstack/ai'
import { falAudio, falVideo } from '@tanstack/ai-fal'
import { expect, test } from './fixtures'

/** A fal queue that finishes at once and answers with `output`. */
function falQueue(output: unknown) {
  const replies = [{ request_id: 'job-1' }, { status: 'COMPLETED' }, output]
  return {
    apiKey: 'test-key',
    fetch: async () => Response.json(replies.shift()),
  }
}

const audioShapes = {
  'fal-ai/stable-audio': { audio_file: { url: 'https://fal.invalid/a.wav' } },
  'mirelo-ai/sfx-v1.5/video-to-audio': {
    audio: [{ url: 'https://fal.invalid/a.wav' }],
  },
}

for (const [model, output] of Object.entries(audioShapes)) {
  test(`${model} returns its audio file`, async () => {
    const result = await generateAudio({
      adapter: falAudio(model, falQueue(output)),
      threadId: 'fal-audio-shape',
      prompt: 'Rain on a roof',
    })

    expect(result.audio.url).toBe('https://fal.invalid/a.wav')
  })
}

test('a fal video model that returns a list gives its first video', async () => {
  const adapter = falVideo('veed/video-background-removal', {
    apiKey: 'test-key',
    fetch: async () =>
      Response.json({ video: [{ url: 'https://fal.invalid/v.webm' }] }),
  })

  expect((await adapter.getVideo('job-1')).url).toBe(
    'https://fal.invalid/v.webm',
  )
})
