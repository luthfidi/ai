import { describe, expect, it } from 'vitest'
import { startAcpSession } from '../src/session/acp-client'
import type { StartAcpSessionOptions } from '../src/session/acp-client'
import type { AcpJsonRpcStream } from '../src/transport/types'

type Message = {
  id?: unknown
  method?: string
  result?: unknown
  error?: { code: number }
}

/**
 * Run one prompt with a fake agent that sends the vendor request
 * `_vendor/ask` in the turn. Resolves with the answer of the client.
 */
async function askInTurn(
  onExtRequest: StartAcpSessionOptions['onExtRequest'],
): Promise<Message> {
  const toClient = new TransformStream<Message>()
  const toAgent = new TransformStream<Message>()
  const writer = toClient.writable.getWriter()
  const send = (message: Message) =>
    writer.write({ jsonrpc: '2.0', ...message } as Message)
  let answer: Message = {}

  void (async () => {
    const reader = toAgent.readable.getReader()
    let promptId: unknown
    for (;;) {
      const { value: message, done } = await reader.read()
      if (done) return
      if (message.method === 'initialize') {
        await send({
          id: message.id,
          result: { protocolVersion: 1, agentCapabilities: {} },
        })
      } else if (message.method === 'session/new') {
        await send({ id: message.id, result: { sessionId: 'session-1' } })
      } else if (message.method === 'session/prompt') {
        promptId = message.id
        await send({
          id: 'ask-1',
          method: '_vendor/ask',
          params: { plan: 'x' },
        } as Message)
      } else if (message.id === 'ask-1') {
        answer = message
        await send({ id: promptId, result: { stopReason: 'end_turn' } })
      }
    }
  })()

  const session = await startAcpSession({
    transport: {
      kind: 'stream',
      stream: {
        readable: toClient.readable,
        writable: toAgent.writable,
      } as unknown as AcpJsonRpcStream,
      dispose: () => Promise.resolve(),
    },
    cwd: '/workspace',
    onUpdate: () => undefined,
    onPermissionRequest: () => ({ outcome: 'cancelled' }),
    ...(onExtRequest !== undefined && { onExtRequest }),
  })
  await session.prompt('go')
  await session.dispose()
  return answer
}

describe('startAcpSession with a vendor request', () => {
  it('sends the result of onExtRequest', async () => {
    const seen: Array<unknown> = []
    const answer = await askInTurn((method, params) => {
      seen.push([method, params])
      return { outcome: 'approved' }
    })
    expect(seen).toEqual([['_vendor/ask', { plan: 'x' }]])
    expect(answer.result).toEqual({ outcome: 'approved' })
  })

  it.each([
    ['without onExtRequest', undefined],
    ['when onExtRequest returns undefined', () => undefined],
  ])('answers "method not found" %s', async (_name, onExtRequest) => {
    const answer = await askInTurn(onExtRequest)
    expect(answer.error?.code).toBe(-32601)
  })
})
