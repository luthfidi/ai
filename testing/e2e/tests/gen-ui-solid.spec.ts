import { createRoot } from 'solid-js'
import { EventType } from '@tanstack/ai'
import { useChat } from '@tanstack/ai-solid'
import { expect, test } from './fixtures'

// `genUi` is one option of the shared chat client. This spec covers a
// framework other than React, which `gen-ui.spec.ts` covers.
test('Solid useChat sends the activity messages of a GenUI adapter', async () => {
  let sent: Array<string | undefined> = []

  await createRoot(async (dispose) => {
    const chat = useChat({
      threadId: 'gen-ui-solid',
      connection: {
        async *connect(messages) {
          sent = messages.map((m) => ('id' in m ? m.id : undefined))
          yield {
            type: EventType.RUN_FINISHED,
            runId: 'run-1',
            threadId: 'gen-ui-solid',
            timestamp: Date.now(),
          }
        },
      },
      initialMessages: ['surface-ui', 'other-ui'].map((activityType) => ({
        id: activityType,
        role: 'activity',
        parts: [{ type: 'activity', activityType, content: {} }],
      })),
      genUi: [
        {
          name: 'surface-adapter',
          client: {
            sendActivityTypes: ['surface-ui'],
            extractSurfaces: () => [],
          },
        },
      ],
    })
    await chat.sendMessage('Change the form')
    dispose()
  })

  expect(sent).toContain('surface-ui')
  expect(sent).not.toContain('other-ui')
})
