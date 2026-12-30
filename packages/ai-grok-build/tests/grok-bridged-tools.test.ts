import { describe, expect, it } from 'vitest'
import { translateAcpStream } from '@tanstack/ai-acp'
import { unwrapBridgedTool } from '../src/process/grok-bridged-tools'
import type { AcpSessionUpdate, AcpStreamEvent } from '@tanstack/ai-acp'

/** The name, input, and result of the tool calls in a run with these updates. */
async function toolCalls(updates: Array<Record<string, unknown>>) {
  const events: Array<AcpStreamEvent> = []
  for (const raw of updates) {
    const update = unwrapBridgedTool({
      toolCallId: 'call-1',
      ...raw,
    } as AcpSessionUpdate)
    if (update !== undefined) events.push({ kind: 'update', update })
  }
  events.push({ kind: 'done', stopReason: 'end_turn' })

  const seen: Array<unknown> = []
  for await (const chunk of translateAcpStream(
    (async function* () {
      yield* events
    })(),
    {
      model: 'grok-build',
      runId: 'run-1',
      threadId: 'thread-1',
      genId: () => 'id',
      labels: { sessionIdEvent: 'grok-build.session-id' },
      bridgedToolNames: new Set(['lookup_ticket']),
    },
  )) {
    if (chunk.type === 'TOOL_CALL_START') seen.push(chunk.toolCallName)
    if (chunk.type === 'TOOL_CALL_END') seen.push(chunk.input)
    if (chunk.type === 'TOOL_CALL_RESULT') seen.push(chunk.content)
  }
  return seen
}

/** The updates of `grok agent stdio` 1.0.121 for one `use_tool` call. */
const useTool = (toolName: string, output: Record<string, unknown>) => {
  const input = { tool_name: toolName, tool_input: { id: 'T-1' } }
  const [server, name] = toolName.split('__')
  return [
    // From `tool_call_delta_chunk`, before the input is known.
    {
      sessionUpdate: 'tool_call',
      title: 'use_tool',
      kind: 'use_tool',
      status: 'in_progress',
    },
    { sessionUpdate: 'tool_call', title: 'use_tool', rawInput: input },
    {
      sessionUpdate: 'tool_call_update',
      title: toolName,
      kind: 'other',
      rawInput: { variant: 'UseTool', ...input },
    },
    {
      sessionUpdate: 'tool_call_update',
      status: 'completed',
      rawOutput: { type: 'MCP', tool_name: name, server_name: server, output },
    },
  ]
}

describe('unwrapBridgedTool', () => {
  it('gives a chat() tool its own name, input, and result', async () => {
    expect(
      await toolCalls(
        useTool('tanstack__lookup_ticket', { OkayOutput: '{"status":"open"}' }),
      ),
    ).toEqual([
      'lookup_ticket',
      { title: 'lookup_ticket', id: 'T-1' },
      '{"status":"open"}',
    ])
  })

  it('gives the error text of a chat() tool', async () => {
    const calls = await toolCalls(
      useTool('tanstack__lookup_ticket', { Error: 'No such ticket' }),
    )
    expect(calls.at(-1)).toBe('No such ticket')
  })

  it('handles a direct call of the MCP tool', async () => {
    expect(
      await toolCalls([
        {
          sessionUpdate: 'tool_call',
          title: 'tanstack__lookup_ticket',
          rawInput: { id: 'T-1' },
        },
      ]),
    ).toEqual([
      'lookup_ticket',
      { title: 'lookup_ticket', id: 'T-1' },
      '{"status":"interrupted"}',
    ])
  })

  it('keeps a tool of another MCP server as it is', async () => {
    const updates = useTool('linear__get_issue', { OkayOutput: 'open' })
    expect(await toolCalls(updates)).toEqual([
      'use_tool',
      {
        title: 'use_tool',
        tool_name: 'linear__get_issue',
        tool_input: { id: 'T-1' },
      },
      JSON.stringify(updates[3]?.rawOutput),
    ])
  })
})
