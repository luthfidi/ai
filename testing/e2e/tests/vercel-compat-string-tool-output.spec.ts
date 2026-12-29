import { chat, toolDefinition } from '@tanstack/ai'
import { createOpenaiChatCompletions } from '@tanstack/ai-openai'
import {
  chatParamsFromAISDKRequestBody,
  toUIMessageStream,
} from '@tanstack/ai-vercel-compat'
import { readUIMessageStream } from 'ai'
import type { UIMessage } from 'ai'
import { z } from 'zod'
import { expect, test } from './fixtures'

const ORDER_ID = '12345678901234567890'

const createOrder = toolDefinition({
  name: 'createOrder',
  description: 'Create an order and return its id',
  inputSchema: z.object({}),
  outputSchema: z.string(),
}).server(() => ORDER_ID)

/** Calls the tool first, then answers with text, in the OpenAI wire format. */
function openaiFetch(): typeof fetch {
  let calls = 0
  return async () => {
    const delta =
      calls++ === 0
        ? {
            tool_calls: [
              {
                index: 0,
                id: 'call_1',
                type: 'function',
                function: { name: 'createOrder', arguments: '{}' },
              },
            ],
          }
        : { content: 'Your order is ready.' }
    const finish_reason = 'tool_calls' in delta ? 'tool_calls' : 'stop'
    const chunks = [
      { choices: [{ index: 0, delta: { role: 'assistant', ...delta } }] },
      { choices: [{ index: 0, delta: {}, finish_reason }] },
    ]
    return new Response(
      chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join('') +
        'data: [DONE]\n\n',
      { headers: { 'Content-Type': 'text/event-stream' } },
    )
  }
}

test('an AI SDK client gets a long order id unchanged', async () => {
  const params = await chatParamsFromAISDKRequestBody({
    id: 'chat-1',
    messages: [
      { id: 'u-1', role: 'user', parts: [{ type: 'text', text: 'Order it' }] },
    ],
  })
  const stream = chat({
    ...params,
    adapter: createOpenaiChatCompletions('gpt-5.2', 'test-key', {
      fetch: openaiFetch(),
    }),
    tools: [createOrder],
  })

  let message: UIMessage | undefined
  for await (const next of readUIMessageStream({
    stream: toUIMessageStream(stream),
  })) {
    message = next
  }

  expect(message?.parts).toContainEqual(
    expect.objectContaining({ toolCallId: 'call_1', output: ORDER_ID }),
  )
})
