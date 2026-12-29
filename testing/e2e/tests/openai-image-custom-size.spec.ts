import { generateImage } from '@tanstack/ai'
import { createOpenaiImage } from '@tanstack/ai-openai'
import { expect, test } from './fixtures'

/**
 * OpenAI accepts `WIDTHxHEIGHT` sizes such as 4K for every gpt-image model.
 * The adapter gets a `fetch` that keeps the request, so the test reads the
 * size that goes to OpenAI.
 */
for (const model of [
  'gpt-image-2.6-flare',
  'gpt-image-2.6-sunburst',
  'gpt-image-2.5-flare',
  'gpt-image-2.5-sunburst',
  'gpt-image-2',
] as const) {
  test(`${model} sends a 4K size`, async () => {
    const bodies: Array<unknown> = []
    const result = await generateImage({
      adapter: createOpenaiImage(model, 'test-key', {
        fetch: async (input, init) => {
          bodies.push(await new Request(input, init).json())
          return Response.json({ created: 0, data: [{ b64_json: 'aW1n' }] })
        },
      }),
      prompt: 'a guitar in a music store',
      size: '3840x2160',
      threadId: 'openai-image-custom-size',
    })

    expect(bodies).toEqual([
      expect.objectContaining({ model, size: '3840x2160' }),
    ])
    expect(result.images).toHaveLength(1)
  })
}
