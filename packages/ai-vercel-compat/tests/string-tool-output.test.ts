import { describe, expect, it } from 'vitest'
import { EventType, StreamProcessor } from '@tanstack/ai'
import { readUIMessageStream } from 'ai'
import {
  fromAISDKMessages,
  fromUIMessageStream,
  toAISDKMessages,
  toUIMessageStream,
} from '../src'
import type { StreamChunk } from '@tanstack/ai'
import type { UIMessage, UIMessageChunk } from 'ai'

// Strings that are also JSON. The number does not even survive a parse:
// JSON.parse('12345678901234567890') is 12345678901234567000.
const OUTPUTS = ['12345678901234567890', '42', 'true', '{"a":1}']

/** What `chat()` streams for a tool that returned the string `output`. */
async function* chatEvents(output: string): AsyncGenerator<StreamChunk> {
  yield { type: EventType.RUN_STARTED, runId: 'r', threadId: 't' }
  yield {
    type: EventType.TOOL_CALL_START,
    toolCallId: 'c-1',
    toolCallName: 'createOrder',
    parentMessageId: 'm',
  }
  yield { type: EventType.TOOL_CALL_END, toolCallId: 'c-1' }
  yield {
    type: EventType.TOOL_CALL_RESULT,
    messageId: 'tool-1',
    toolCallId: 'c-1',
    content: output,
    role: 'tool',
    metadata: { tanstack: { toolResultKind: 'text' } },
  }
  yield { type: EventType.RUN_FINISHED, runId: 'r', threadId: 't' }
}

function aiSDKChunks(output: string): ReadableStream<UIMessageChunk> {
  return new ReadableStream({
    start(controller) {
      controller.enqueue({ type: 'start', messageId: 'm' })
      controller.enqueue({
        type: 'tool-input-available',
        toolCallId: 'c-1',
        toolName: 'createOrder',
        input: {},
      })
      controller.enqueue({
        type: 'tool-output-available',
        toolCallId: 'c-1',
        output,
      })
      controller.enqueue({ type: 'finish', finishReason: 'stop' })
      controller.close()
    },
  })
}

function aiSDKHistory(output: string): Array<UIMessage> {
  return [
    {
      id: 'a-1',
      role: 'assistant',
      parts: [
        {
          type: 'dynamic-tool',
          toolName: 'createOrder',
          toolCallId: 'c-1',
          input: {},
          state: 'output-available',
          output,
        },
      ],
    },
  ]
}

describe.each(OUTPUTS)('a tool that returns the string %s', (output) => {
  it('gives an AI SDK client the string', async () => {
    let message: UIMessage | undefined
    const stream = toUIMessageStream(chatEvents(output))
    for await (const next of readUIMessageStream({ stream })) message = next
    expect(message?.parts).toContainEqual(
      expect.objectContaining({ state: 'output-available', output }),
    )
  })

  it('gives a TanStack client the string, and sends it back', async () => {
    const processor = new StreamProcessor()
    const events = fromUIMessageStream(aiSDKChunks(output), {
      threadId: 't',
      runId: 'r',
    })
    for await (const event of events) processor.processChunk(event)
    const messages = processor.getMessages()
    expect(messages[0]?.parts).toContainEqual(
      expect.objectContaining({ type: 'tool-call', output }),
    )
    expect(toAISDKMessages(messages)[0]?.parts).toContainEqual(
      expect.objectContaining({ state: 'output-available', output }),
    )
  })

  it('keeps the string in a history that goes both ways', () => {
    const history = fromAISDKMessages(aiSDKHistory(output))
    expect(toAISDKMessages(history)[0]?.parts).toContainEqual(
      expect.objectContaining({ state: 'output-available', output }),
    )
  })
})
