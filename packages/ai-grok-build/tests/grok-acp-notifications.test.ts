import { describe, expect, it } from 'vitest'
import { translateAcpStream } from '@tanstack/ai-acp'
import { createGrokAcpNotificationHandler } from '../src/process/grok-acp-notifications'
import type { AcpSessionUpdate, AcpStreamEvent } from '@tanstack/ai-acp'

/** The tool-call chunks of a run that gets these messages of `grok agent`. */
async function toolChunks(
  messages: Array<
    { ext: Record<string, unknown> } | { update: AcpSessionUpdate }
  >,
) {
  const events: Array<AcpStreamEvent> = []
  const push = (update: AcpSessionUpdate) =>
    events.push({ kind: 'update', update })
  const handle = createGrokAcpNotificationHandler(push)
  for (const message of messages) {
    if ('update' in message) push(message.update)
    else handle('_x.ai/session_notification', { update: message.ext })
  }
  events.push({ kind: 'done', stopReason: 'end_turn' })

  let id = 0
  const chunks = []
  for await (const chunk of translateAcpStream(
    (async function* () {
      yield* events
    })(),
    {
      model: 'grok-build',
      runId: 'run-1',
      threadId: 'thread-1',
      genId: () => `id-${++id}`,
      labels: { sessionIdEvent: 'grok-build.session-id' },
    },
  )) {
    if (chunk.type === 'TOOL_CALL_START') chunks.push(chunk.toolCallName)
    if (chunk.type === 'TOOL_CALL_ARGS') chunks.push(chunk.args)
    if (chunk.type === 'TOOL_CALL_RESULT') chunks.push(chunk.content)
  }
  return chunks
}

const input = { command: 'echo hello', description: 'Say hello' }
const json = JSON.stringify(input)

describe('createGrokAcpNotificationHandler', () => {
  // The messages of `grok agent stdio` 1.0.121. Only the first argument chunk
  // has the id and the name. `interaction_resolved` comes before the tool runs.
  it.each([
    ['an empty first chunk', ['', json.slice(0, 12), json.slice(12)]],
    [
      'a part of the input in the first chunk',
      [json.slice(0, 12), json.slice(12)],
    ],
    ['the whole input in one chunk', [json]],
  ])('reports the input and one result with %s', async (_name, parts) => {
    const [first, ...rest] = parts
    const chunks = await toolChunks([
      {
        ext: {
          sessionUpdate: 'tool_call_delta_chunk',
          tool_call_id: 'call-1',
          tool_index: 0,
          name: 'run_terminal_command',
          arguments_delta: first,
        },
      },
      ...rest.map((part) => ({
        ext: {
          sessionUpdate: 'tool_call_delta_chunk',
          tool_index: 0,
          arguments_delta: part,
        },
      })),
      {
        update: {
          sessionUpdate: 'tool_call',
          toolCallId: 'call-1',
          title: 'run_terminal_command',
          rawInput: input,
        },
      },
      {
        update: {
          sessionUpdate: 'tool_call_update',
          toolCallId: 'call-1',
          title: 'Execute `echo hello`',
          kind: 'execute',
          rawInput: { variant: 'Bash', ...input },
        },
      },
      {
        ext: { sessionUpdate: 'interaction_resolved', tool_call_id: 'call-1' },
      },
      {
        update: {
          sessionUpdate: 'tool_call_update',
          toolCallId: 'call-1',
          status: 'completed',
          rawOutput: 'hello',
        },
      },
    ])

    expect(chunks).toEqual([
      'run_terminal_command',
      JSON.stringify({ title: 'run_terminal_command', ...input }),
      'hello',
    ])
  })

  it('opens the tool call as soon as Grok names it', () => {
    const updates: Array<AcpSessionUpdate> = []
    const handle = createGrokAcpNotificationHandler((update) =>
      updates.push(update),
    )
    handle('_x.ai/session_notification', {
      update: {
        sessionUpdate: 'tool_call_delta_chunk',
        tool_call_id: 'call-1',
        tool_index: 0,
        name: 'list_dir',
      },
    })
    expect(updates).toEqual([
      {
        sessionUpdate: 'tool_call',
        toolCallId: 'call-1',
        title: 'list_dir',
        kind: 'list_dir',
        status: 'in_progress',
      },
    ])
  })

  it('ignores unrelated vendor notifications', () => {
    const updates: Array<AcpSessionUpdate> = []
    const handle = createGrokAcpNotificationHandler((update) =>
      updates.push(update),
    )
    handle('_x.ai/mcp/init_progress', { total: 1, connected: 0 })
    expect(updates).toEqual([])
  })
})
