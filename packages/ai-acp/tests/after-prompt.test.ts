import { describe, expect, it } from 'vitest'
import { startAcpSession } from '../src/session/acp-client'
import type { AcpJsonRpcStream } from '../src/transport/types'

type Message = { id?: unknown; method?: string; result?: unknown }

/** Open a session with a fake agent that answers each request at once. */
async function openSession(afterPrompt: () => Promise<void>) {
  const toClient = new TransformStream<Message>()
  const toAgent = new TransformStream<Message>()
  const writer = toClient.writable.getWriter()
  const results: Record<string, unknown> = {
    initialize: { protocolVersion: 1, agentCapabilities: {} },
    'session/new': { sessionId: 'session-1' },
    'session/prompt': { stopReason: 'end_turn' },
  }
  void toAgent.readable.pipeTo(
    new WritableStream({
      write: ({ id, method }) =>
        writer.write({
          jsonrpc: '2.0',
          id,
          result: results[method ?? ''],
        } as Message),
    }),
  )
  return startAcpSession({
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
    afterPrompt,
  })
}

describe('startAcpSession with afterPrompt', () => {
  it('ends the prompt after the promise resolves', async () => {
    const order: Array<string> = []
    const session = await openSession(async () => {
      order.push('answer')
      await new Promise((resolve) => setTimeout(resolve, 5))
      order.push('background work')
    })
    const { stopReason } = await session.prompt('go')
    order.push('end')
    expect(stopReason).toBe('end_turn')
    expect(order).toEqual(['answer', 'background work', 'end'])
  })

  it('fails the prompt when the promise rejects', async () => {
    const session = await openSession(() => Promise.reject(new Error('gone')))
    await expect(session.prompt('go')).rejects.toThrow('gone')
  })
})
