import { expect, test } from '@playwright/test'
import { chat, toolDefinition } from '@tanstack/ai'
import { createZAIText } from '@tanstack/ai-zai'
import { z } from 'zod'

const THINKING = 'The user wants the weather. I will call get_weather.'

function sse(deltas: Array<Record<string, unknown>>, finish: string) {
  const chunks = [...deltas, {}].map((delta, index) => ({
    id: 'chatcmpl_1',
    object: 'chat.completion.chunk',
    created: 0,
    model: 'glm-4.7',
    choices: [
      {
        index: 0,
        delta,
        finish_reason: index === deltas.length ? finish : null,
      },
    ],
  }))
  return new Response(
    [...chunks.map((chunk) => JSON.stringify(chunk)), '[DONE]']
      .map((data) => `data: ${data}\n\n`)
      .join(''),
    { headers: { 'content-type': 'text/event-stream' } },
  )
}

/**
 * Z.AI asks for the thinking of the tool call step back with the tool result:
 * https://docs.z.ai/guides/capabilities/thinking-mode
 *
 * aimock has no Z.AI thinking stream, so a custom `fetch` answers the requests.
 */
test('Z.AI gets the thinking back in the step after a tool call', async () => {
  const bodies: Array<{ messages: Array<Record<string, unknown>> }> = []
  const adapter = createZAIText('glm-4.7', 'e2e-test-key', {
    fetch: async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)))
      return bodies.length === 1
        ? sse(
            [
              { role: 'assistant', reasoning_content: THINKING },
              {
                tool_calls: [
                  {
                    index: 0,
                    id: 'call_1',
                    type: 'function',
                    function: {
                      name: 'get_weather',
                      arguments: '{"city":"Paris"}',
                    },
                  },
                ],
              },
            ],
            'tool_calls',
          )
        : sse([{ role: 'assistant', content: 'It is sunny.' }], 'stop')
    },
  })
  const getWeather = toolDefinition({
    name: 'get_weather',
    description: 'Get the weather of a city',
    inputSchema: z.object({ city: z.string() }),
  }).server(() => 'Sunny')

  const result = await chat({
    adapter,
    messages: [{ role: 'user', content: 'What is the weather in Paris?' }],
    tools: [getWeather],
    threadId: 'zai-reasoning-replay',
    modelOptions: { thinking: { type: 'enabled', clear_thinking: false } },
    stream: false,
  })

  expect(result.text).toBe('It is sunny.')
  expect(bodies).toHaveLength(2)
  expect(bodies[1]?.messages[1]).toMatchObject({
    role: 'assistant',
    reasoning_content: THINKING,
    tool_calls: [{ id: 'call_1' }],
  })
})
