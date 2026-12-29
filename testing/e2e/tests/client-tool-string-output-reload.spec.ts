import { expect, test } from '@playwright/test'
import { chat, chatParamsFromRequestBody, toolDefinition } from '@tanstack/ai'
import { fakeText } from '@tanstack/ai/testing'
import { ChatClient, stream } from '@tanstack/ai-client'
import { z } from 'zod'
import type {
  ChatClientPersistence,
  ChatPersistedState,
} from '@tanstack/ai-client'

const THREAD_ID = 'client-tool-string-output-reload'
const ORDER_ID = '12345678901234567890'

const orderTool = toolDefinition({
  name: 'last_order',
  description: 'Read the id of the last order in this browser',
  outputSchema: z.string(),
})

/**
 * The browser tool returns a string of digits, and the page reloads before the
 * server gets it. The next page must send the same string and finish the turn.
 *
 * Exempt from the aimock policy: `fakeText` answers, never an LLM provider.
 */
test('a string client tool output survives a reload', async () => {
  const store = new Map<string, ChatPersistedState>()
  const persistence: ChatClientPersistence = {
    getItem: (id) => store.get(id) ?? null,
    setItem: (id, value) => void store.set(id, structuredClone(value)),
    removeItem: (id) => void store.delete(id),
  }
  const model = fakeText()
  model.setResponses([
    { toolCalls: [{ id: 'call_1', name: 'last_order', input: {} }] },
    { text: 'Found it.' },
  ])
  const answers: Array<unknown> = []
  const openPage = (losesTheAnswer: boolean) => {
    const client = new ChatClient({
      threadId: THREAD_ID,
      persistence,
      tools: [orderTool.client(() => ORDER_ID)],
      connection: stream(async function* (_messages, _data, signal, input) {
        // `JSON.parse(JSON.stringify(...))` stands in for the HTTP hop.
        const params = await chatParamsFromRequestBody(
          JSON.parse(JSON.stringify(input)),
        )
        if (params.resume) {
          answers.push(params.resume[0]?.payload)
          if (losesTheAnswer) {
            await new Promise((resolve) =>
              signal?.addEventListener('abort', resolve),
            )
            return
          }
        }
        yield* chat({
          adapter: model,
          messages: params.messages,
          tools: [orderTool.client()],
          threadId: params.threadId,
          runId: params.runId,
          ...(params.parentRunId && { parentRunId: params.parentRunId }),
          ...(params.resume && { resume: params.resume }),
        })
      }),
    })
    client.attach()
    return client
  }

  const firstPage = openPage(true)
  void firstPage.sendMessage('Where is my order?').catch(() => {})
  await expect.poll(() => answers).toEqual([ORDER_ID])
  await expect
    .poll(() => JSON.stringify(store.get(THREAD_ID)))
    .toContain('tool-result')
  const stored = structuredClone(store.get(THREAD_ID))
  firstPage.dispose()
  if (stored) store.set(THREAD_ID, stored)

  const secondPage = openPage(false)
  await expect.poll(() => answers).toEqual([ORDER_ID, ORDER_ID])
  await expect
    .poll(() => JSON.stringify(secondPage.getMessages().at(-1)?.parts))
    .toContain('Found it.')
  secondPage.dispose()
})
