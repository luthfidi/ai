import { expect, test } from '@playwright/test'
import { chat } from '@tanstack/ai'
import { fakeText } from '@tanstack/ai/testing'

const SNIPPETS_DIST = new URL(
  '../../../packages/ai-code-mode-snippets/dist/esm/index.js',
  import.meta.url,
).href

test('the model sees the values that a snippet input allows', async () => {
  const { createSnippetsSystemPrompt } = await import(SNIPPETS_DIST)
  const systemPrompt = createSnippetsSystemPrompt({
    selectedSnippets: [
      {
        id: 'top_products',
        name: 'top_products',
        description: 'Get the top products',
        code: 'return external_getProducts(input)',
        inputSchema: {
          type: 'object',
          properties: {
            sort: {
              type: 'string',
              enum: ['price', 'rating'],
              description: 'Best first',
            },
          },
          required: ['sort'],
        },
        outputSchema: { type: 'array', items: { type: 'string' } },
        usageHints: [],
        dependsOn: [],
        trustLevel: 'trusted',
        stats: { executions: 0, successRate: 0 },
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    totalSnippetCount: 1,
    snippetsAsTools: false,
  })
  const adapter = fakeText()
  adapter.setResponses([
    ({ request }) => ({ text: JSON.stringify(request.systemPrompts) }),
  ])

  const { text } = await chat({
    adapter,
    threadId: 'snippet-type-stubs',
    systemPrompts: [systemPrompt],
    messages: [{ role: 'user', content: 'What are the top products?' }],
    stream: false,
  })

  expect(text).toContain(String.raw`sort: \"price\" | \"rating\";`)
  expect(text).toContain('/** Best first */')
})
