import { expect, test } from '@playwright/test'
import { chat, toolDefinition } from '@tanstack/ai'
import { createCodeMode } from '@tanstack/ai-code-mode'
import { createQuickJSIsolateDriver } from '@tanstack/ai-isolate-quickjs'
import { fakeText } from '@tanstack/ai/testing'
import { z } from 'zod'

const Money = z
  .object({ amount: z.number(), currency: z.string() })
  .meta({ id: 'Money' })

const getPrices = toolDefinition({
  name: 'getPrices',
  description: 'Get the price of each product',
  inputSchema: z.object({ range: z.tuple([z.number(), z.number()]) }),
  outputSchema: z.object({ prices: z.record(z.string(), Money) }),
}).server(() => Promise.resolve({ prices: {} }))

test('the model sees the types of a record, a tuple and a shared schema', async () => {
  const { tool, systemPrompt } = createCodeMode({
    driver: createQuickJSIsolateDriver(),
    tools: [getPrices],
  })
  const adapter = fakeText()
  adapter.setResponses([
    ({ request }) => ({ text: JSON.stringify(request.systemPrompts) }),
  ])

  const { text } = await chat({
    adapter,
    threadId: 'code-mode-type-stubs',
    systemPrompts: [systemPrompt],
    messages: [{ role: 'user', content: 'What do the products cost?' }],
    tools: [tool],
    stream: false,
  })

  expect(text).toContain('range: [number, number];')
  expect(text).toMatch(/prices: Record<string, \w+_Money>;/)
  expect(text).toMatch(/type \w+_Money = \{\\n {2}amount: number;/)
})
