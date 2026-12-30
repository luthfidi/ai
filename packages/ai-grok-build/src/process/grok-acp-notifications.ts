import type { AcpSessionUpdate } from '@tanstack/ai-acp'

const GROK_SESSION_NOTIFICATION = '_x.ai/session_notification'

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : undefined
}

/**
 * Bridge Grok Build's proprietary `_x.ai/session_notification` updates into the
 * shared ACP {@link AcpSessionUpdate} shape consumed by {@link translateAcpStream}.
 *
 * `tool_call_delta_chunk` only opens the tool call early. Its `arguments_delta`
 * is a fragment of JSON, and Grok sends the full input next, in the `tool_call`
 * update of ACP. The result also comes from ACP: `interaction_resolved` means
 * that a permission request has an answer, before the tool runs.
 */
export function createGrokAcpNotificationHandler(
  onUpdate: (update: AcpSessionUpdate) => void,
): (method: string, params: Record<string, unknown>) => void {
  return (method, params) => {
    if (method !== GROK_SESSION_NOTIFICATION) return

    const update = asRecord(params.update)
    if (update === undefined) return

    const kind = update.sessionUpdate
    if (kind === 'tool_call_delta_chunk') {
      // Only the first chunk of a call has the id and the name.
      const { tool_call_id: toolCallId, name } = update
      if (typeof toolCallId !== 'string' || toolCallId === '') return
      if (typeof name !== 'string' || name === '') return
      onUpdate({
        sessionUpdate: 'tool_call',
        toolCallId,
        title: name,
        kind: name,
        status: 'in_progress',
      })
      return
    }

    if (kind === 'agent_message_chunk' || kind === 'agent_thought_chunk') {
      const content = asRecord(update.content)
      const text = typeof content?.text === 'string' ? content.text : ''
      if (text === '') return
      onUpdate({
        sessionUpdate: kind,
        content: { type: 'text', text },
      })
    }
  }
}
