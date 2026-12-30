/**
 * The answers to the requests that `grok` sends to a person. `grok -p` gives
 * the same answers. Without the first one, Grok cancels the turn when the
 * agent has made a plan.
 */
export function answerGrokRequest(method: string): unknown {
  if (method === '_x.ai/exit_plan_mode') return { outcome: 'approved' }
  if (method === '_x.ai/ask_user_question') return { outcome: 'cancelled' }
  return undefined
}
