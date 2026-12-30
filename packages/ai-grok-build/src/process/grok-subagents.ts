/** `grok -p` waits this long too (`--background-wait-timeout`). */
const MAX_WAIT_MS = 600_000

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {}
}

/**
 * Follow the subagents of a Grok Build session. Grok runs a subagent in the
 * background by default: the prompt ends, the subagent works on, and then Grok
 * starts a new turn by itself, with the result of the subagent.
 *
 * @param onTurnEnd Called at the end of each turn.
 */
export function trackGrokSubagents(onTurnEnd: () => void) {
  const running = new Set<string>()
  // A subagent finished, and Grok did not start the turn for its result yet.
  // One turn can have the results of many subagents.
  let turnIsDue = false
  let turnId: string | undefined
  let wake: (() => void) | undefined

  const isIdle = () => running.size === 0 && !turnIsDue && turnId === undefined

  return {
    onNotification(method: string, params: Record<string, unknown>): void {
      if (method === '_x.ai/queue/changed') {
        const id = params.runningPromptId
        if (typeof id === 'string' && id.startsWith('subagent-completed-')) {
          if (id !== turnId) turnIsDue = false
          turnId = id
        }
        return
      }
      if (method !== '_x.ai/session_notification') return

      const update = asRecord(params.update)
      if (update.sessionUpdate === 'subagent_spawned') {
        running.add(String(update.subagent_id))
      } else if (update.sessionUpdate === 'subagent_finished') {
        running.delete(String(update.subagent_id))
        // False when the result is already in the turn that runs now.
        if (update.will_wake === true) turnIsDue = true
      } else if (update.sessionUpdate === 'turn_completed') {
        if (update.prompt_id === turnId) turnId = undefined
        onTurnEnd()
      }
      if (isIdle()) wake?.()
    },

    /** Resolves when no subagent runs and each result had its turn, or on abort. */
    async idle(signal?: AbortSignal): Promise<void> {
      if (isIdle() || signal?.aborted) return
      let timer: ReturnType<typeof setTimeout> | undefined
      await new Promise<void>((resolve) => {
        wake = resolve
        timer = setTimeout(resolve, MAX_WAIT_MS)
        signal?.addEventListener('abort', () => resolve(), { once: true })
      })
      clearTimeout(timer)
    },
  }
}
