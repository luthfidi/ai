import type { AcpSessionUpdate } from '@tanstack/ai-acp'

/** The fields that Grok writes as a list of byte values, by output type. */
const BYTE_FIELDS = new Map([
  ['Bash', ['output']],
  ['GrepSearch', ['stdout', 'stderr']],
])

/**
 * Decode the output of a command or a search to text. Grok writes it as a list
 * of byte values: `"output":[104,105]`.
 */
export function decodeGrokOutput(update: AcpSessionUpdate): AcpSessionUpdate {
  if (update.sessionUpdate !== 'tool_call_update') return update
  if (update.rawOutput === null || typeof update.rawOutput !== 'object') {
    return update
  }
  const rawOutput: Record<string, unknown> = { ...update.rawOutput }
  for (const field of BYTE_FIELDS.get(String(rawOutput.type)) ?? []) {
    const bytes = rawOutput[field]
    if (Array.isArray(bytes)) {
      rawOutput[field] = new TextDecoder().decode(Uint8Array.from(bytes))
    }
  }
  return { ...update, rawOutput }
}
