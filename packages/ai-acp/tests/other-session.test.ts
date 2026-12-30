import { describe, expect, it } from 'vitest'
import { startAcpSession } from '../src/session/acp-client'
import type { AcpJsonRpcStream } from '../src/transport/types'

type Message = {
  id?: unknown
  method?: string
  params?: Record<string, unknown>
  result?: unknown
}

const text = (sessionId: string, value: string): Message => ({
  method: 'session/update',
  params: {
    sessionId,
    update: {
      sessionUpdate: 'agent_message_chunk',
      content: { type: 'text', text: value },
    },
  },
})

const childPermission: Message = {
  id: 'ask-1',
  method: 'session/request_permission',
  params: {
    sessionId: 'child',
    toolCall: { toolCallId: 'child-call' },
    options: [{ optionId: 'yes', name: 'Yes', kind: 'allow_once' }],
  },
}

/** Run one prompt with a fake agent that has the sessions `main` and `child`. */
async function runTurn(turn: Array<Message>, resumeSessionId?: string) {
  const toClient = new TransformStream<Message>()
  const toAgent = new TransformStream<Message>()
  const writer = toClient.writable.getWriter()
  const send = (message: Message) =>
    writer.write({ jsonrpc: '2.0', ...message } as Message)
  const results: Record<string, unknown> = {
    initialize: {
      protocolVersion: 1,
      agentCapabilities: { loadSession: true },
    },
    'session/new': { sessionId: 'main' },
    'session/load': {},
    'session/prompt': { stopReason: 'end_turn' },
  }
  const texts: Array<unknown> = []
  const vendor: Array<unknown> = []
  const answers: Array<unknown> = []

  void (async () => {
    const reader = toAgent.readable.getReader()
    for (;;) {
      const { value: message, done } = await reader.read()
      if (done) return
      if (message.method === undefined) {
        answers.push(message.result)
        continue
      }
      if (message.method === 'session/prompt') {
        for (const item of turn) await send(item)
      }
      await send({ id: message.id, result: results[message.method] })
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
    ...(resumeSessionId !== undefined && { resumeSessionId }),
    onUpdate: (update) => {
      if (update.sessionUpdate === 'agent_message_chunk') {
        texts.push(update.content)
      }
    },
    onExtNotification: (_method, params) => vendor.push(params.note),
    onPermissionRequest: () => ({ outcome: 'selected', optionId: 'yes' }),
  })
  await session.prompt('go')
  // The answer to a permission request can come after the end of the prompt.
  await new Promise((resolve) => setTimeout(resolve, 0))
  await session.dispose()
  return { texts, vendor, answers }
}

describe('startAcpSession with a second session on the connection', () => {
  it.each([
    ['a new session', undefined],
    ['a resumed session', 'main'],
  ])('gives only the updates of %s', async (_name, resumeSessionId) => {
    const { texts } = await runTurn(
      [text('child', 'from the subagent'), text('main', 'from the agent')],
      resumeSessionId,
    )
    expect(texts).toEqual([{ type: 'text', text: 'from the agent' }])
  })

  it('gives vendor notifications of this session and of no session', async () => {
    const note = (value: string, sessionId?: string): Message => ({
      method: '_vendor/note',
      params: { note: value, ...(sessionId !== undefined && { sessionId }) },
    })
    const { vendor } = await runTurn([
      note('child', 'child'),
      note('main', 'main'),
      note('no session'),
    ])
    expect(vendor).toEqual(['main', 'no session'])
  })

  it('still answers a permission request of the other session', async () => {
    const { answers } = await runTurn([childPermission])
    expect(answers).toEqual([
      { outcome: { outcome: 'selected', optionId: 'yes' } },
    ])
  })
})
