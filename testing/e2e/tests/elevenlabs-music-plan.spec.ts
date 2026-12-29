import { generateAudio } from '@tanstack/ai'
import { createElevenLabsAudio } from '@tanstack/ai-elevenlabs'
import { expect, test } from './fixtures'

// aimock has no ElevenLabs music route, so `fetch` answers here.
async function sentPlan(model: 'music_v1' | 'music_v2_5') {
  const bodies: Array<{ composition_plan?: unknown }> = []
  await generateAudio({
    adapter: createElevenLabsAudio(model, 'test-key', {
      fetch: async (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)))
        return new Response(new Uint8Array([1]), {
          headers: { 'content-type': 'audio/mpeg' },
        })
      },
    }),
    threadId: 'music',
    prompt: '',
    modelOptions: {
      compositionPlan: {
        positiveGlobalStyles: ['jazz'],
        sections: [{ sectionName: 'Verse', durationMs: 8000, lines: ['Hi'] }],
      },
    },
  })
  expect(bodies).toHaveLength(1)
  return bodies[0]?.composition_plan
}

test('music_v2_5 gets the plan as chunks', async () => {
  expect(await sentPlan('music_v2_5')).toEqual({
    chunks: [
      {
        text: '[Verse]\nHi',
        duration_ms: 8000,
        positive_styles: ['jazz'],
        negative_styles: [],
      },
    ],
  })
})

test('music_v1 keeps the plan as sections', async () => {
  expect(await sentPlan('music_v1')).toMatchObject({
    positive_global_styles: ['jazz'],
    sections: [{ section_name: 'Verse', duration_ms: 8000, lines: ['Hi'] }],
  })
})
