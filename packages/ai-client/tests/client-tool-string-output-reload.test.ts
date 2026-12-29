import { chat, chatParamsFromRequestBody } from '@tanstack/ai'
import { fakeText } from '@tanstack/ai/testing'
import { toolDefinition } from '@tanstack/ai/client'
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { ChatClient } from '../src/chat-client'
import { stream } from '../src/connection-adapters'
import type { AnyClientTool } from '@tanstack/ai/client'
import type { ChatClientPersistence, ChatPersistedState } from '../src/types'

const definition = {
  name: 'last_order',
  description: 'Read the id of the last order in this browser',
}
const stringTool = toolDefinition({ ...definition, outputSchema: z.string() })
const untypedTool = toolDefinition(definition)

/**
 * The browser tool runs and the tab closes while the request with its output is
 * on its way. The next page load finds the output in the stored
 * transcript and sends it again. Returns what the second page sent.
 */
async function sentAfterReload(tool: AnyClientTool) {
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
  const openPage = (closesOnAnswer: boolean) => {
    const client = new ChatClient({
      threadId: 'thread-1',
      persistence,
      tools: [tool],
      connection: stream(async function* (_messages, _data, signal, input) {
        const params = await chatParamsFromRequestBody(
          JSON.parse(JSON.stringify(input)),
        )
        if (params.resume) {
          answers.push(params.resume[0])
          if (closesOnAnswer) {
            await new Promise((resolve) =>
              signal?.addEventListener('abort', resolve),
            )
            return
          }
        }
        yield* chat({
          adapter: model,
          messages: params.messages,
          // The server knows the tool but cannot run it.
          tools: [{ ...tool, execute: undefined }],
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
  await vi.waitFor(() => expect(answers).toHaveLength(1))
  await new Promise((resolve) => setTimeout(resolve, 300))
  const stored = structuredClone(store.get('thread-1'))
  firstPage.dispose()
  if (stored) store.set('thread-1', stored)

  const secondPage = openPage(false)
  await vi.waitFor(() => expect(answers).toHaveLength(2))
  await vi.waitFor(() => expect(secondPage.getIsLoading()).toBe(false))
  const errors = secondPage.getInterruptState().interruptErrors
  secondPage.dispose()
  return { first: answers[0], second: answers[1], errors }
}

describe('a client tool output that is sent again after a reload', () => {
  it.each(['12345678901234567890', 'true', '{"id":1}', 'A-17'])(
    'sends the string %s as the same string',
    async (output) => {
      const { first, second, errors } = await sentAfterReload(
        stringTool.client(() => output),
      )
      expect(first).toMatchObject({ status: 'resolved', payload: output })
      expect(second).toEqual(first)
      expect(errors).toEqual([])
    },
  )

  it.each([['12345678901234567890'], [42], [{ id: '7' }]])(
    'sends %j unchanged for a tool without an output schema',
    async (output) => {
      const { first, second } = await sentAfterReload(
        untypedTool.client(() => output),
      )
      expect(first).toMatchObject({ status: 'resolved', payload: output })
      expect(second).toEqual(first)
    },
  )
})
