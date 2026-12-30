import { describe, expect, it } from 'vitest'
import { decodeGrokOutput } from '../src/process/grok-tool-output'

const bytes = (text: string) => Array.from(new TextEncoder().encode(text))
const completed = (rawOutput: unknown) => ({
  sessionUpdate: 'tool_call_update' as const,
  toolCallId: 'call-1',
  status: 'completed' as const,
  rawOutput,
})

// The shapes come from `grok agent stdio` 1.0.121.
describe('decodeGrokOutput', () => {
  it('decodes the output of a shell command', () => {
    expect(
      decodeGrokOutput(
        completed({ type: 'Bash', output: bytes('héllo ✓\n'), exit_code: 0 }),
      ),
    ).toEqual(completed({ type: 'Bash', output: 'héllo ✓\n', exit_code: 0 }))
  })

  it('decodes the output of a search', () => {
    expect(
      decodeGrokOutput(
        completed({
          type: 'GrepSearch',
          stdout: bytes('a.txt:1'),
          stderr: [],
          match_count: 1,
        }),
      ),
    ).toEqual(
      completed({
        type: 'GrepSearch',
        stdout: 'a.txt:1',
        stderr: '',
        match_count: 1,
      }),
    )
  })

  it.each([
    ['another output type', { type: 'MCP', output: [1, 2, 3] }],
    ['text output', { type: 'Bash', output: 'hello' }],
    ['a string', 'hello'],
    ['no output', undefined],
  ])('keeps %s', (_name, rawOutput) => {
    expect(decodeGrokOutput(completed(rawOutput))).toEqual(completed(rawOutput))
  })

  it('keeps other updates', () => {
    const update = {
      sessionUpdate: 'agent_message_chunk' as const,
      content: { type: 'text' as const, text: 'hi' },
    }
    expect(decodeGrokOutput(update)).toBe(update)
  })
})
