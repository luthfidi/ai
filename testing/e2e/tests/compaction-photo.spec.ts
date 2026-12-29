import { EventType, chat } from '@tanstack/ai'
import { evictOldest, withCompaction } from '@tanstack/ai-compaction'
import { fakeText } from '@tanstack/ai/testing'
import { expect, test } from './fixtures'
import type { ModelMessage } from '@tanstack/ai'

// The fake adapter records the request. No provider call is made.
test('a base64 photo does not push the earlier messages out', async () => {
  const sent: Array<ReadonlyArray<ModelMessage>> = []
  const adapter = fakeText({ input: ['text', 'image'] })
  adapter.setResponses([
    ({ request }) => {
      sent.push(request.messages)
      return { text: 'A cat.' }
    },
  ])

  const events: Array<string> = []
  for await (const chunk of chat({
    adapter,
    threadId: 'compaction-photo',
    messages: [
      { role: 'user', content: 'My name is Ada.' },
      { role: 'assistant', content: 'Hello Ada.' },
      {
        role: 'user',
        content: [
          { type: 'text', content: 'What is in this photo?' },
          {
            type: 'image',
            source: {
              type: 'data',
              value: 'A'.repeat(500_000),
              mimeType: 'image/png',
            },
          },
        ],
      },
    ],
    middleware: [
      withCompaction({ maxTokens: 100_000, strategy: evictOldest() }),
    ],
  })) {
    events.push(chunk.type)
  }

  expect(events).toContain(EventType.RUN_FINISHED)
  expect(sent[0]?.map((message) => message.role)).toEqual([
    'user',
    'assistant',
    'user',
  ])
  expect(sent[0]?.[0]?.content).toBe('My name is Ada.')
})
