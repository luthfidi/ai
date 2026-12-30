import { BRIDGED_MCP_SERVER_NAME } from '../stream/translate'
import type { AcpSessionUpdate } from '@tanstack/ai-acp'

/** The tool of Grok that calls an MCP tool. */
const USE_TOOL = 'use_tool'
const PREFIX = `${BRIDGED_MCP_SERVER_NAME}__`

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {}
}

/**
 * Give a call of a `chat()` tool its own name, input, and result. Grok calls it
 * with `use_tool({ tool_name: 'tanstack__<name>', tool_input })`, and wraps the
 * result in `{ type: 'MCP', output: { OkayOutput } }`.
 *
 * Returns `undefined` for the update that opens a `use_tool` call early. Its
 * input is not known yet, so the name of the tool is not known either.
 */
export function unwrapBridgedTool(
  update: AcpSessionUpdate,
): AcpSessionUpdate | undefined {
  if (
    update.sessionUpdate !== 'tool_call' &&
    update.sessionUpdate !== 'tool_call_update'
  ) {
    return update
  }
  if (update.kind === USE_TOOL) return undefined

  const input = asRecord(update.rawInput)
  const name = input.tool_name ?? update.title
  if (typeof name === 'string' && name.startsWith(PREFIX)) {
    return {
      ...update,
      title: name.slice(PREFIX.length),
      rawInput: input.tool_input ?? update.rawInput,
    }
  }

  const output = asRecord(update.rawOutput)
  if (output.type === 'MCP' && output.server_name === BRIDGED_MCP_SERVER_NAME) {
    const { OkayOutput, Error: error } = asRecord(output.output)
    return { ...update, rawOutput: OkayOutput ?? error ?? update.rawOutput }
  }

  return update.title === USE_TOOL ? { ...update, kind: USE_TOOL } : update
}
