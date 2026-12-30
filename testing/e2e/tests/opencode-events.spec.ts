import { expect, test } from '@playwright/test'
import type { APIRequestContext } from '@playwright/test'

/**
 * The OpenCode adapter with a fake `opencode serve` that sends the events of
 * OpenCode 1.19.6.
 *
 * Provider-free: fake OpenCode server and fake sandbox (exempt from aimock).
 */
interface OpencodeEventsResult {
  chunks: Array<string>
  text: string
  reply: string | null
}

async function run(
  request: APIRequestContext,
  mode: 'text' | 'permission' | 'subagent' | 'question',
) {
  const response = await request.post('/api/opencode-events', {
    data: { mode },
  })
  expect(response.ok()).toBe(true)
  return (await response.json()) as OpencodeEventsResult
}

test.describe('opencode 1.x events', () => {
  // The answer streams as message.part.delta events. Its last update and
  // session.idle come after the prompt response.
  test('streams the answer of the agent', async ({ request }) => {
    const result = await run(request, 'text')
    expect(result.chunks).toContain('TEXT(ON)')
    expect(result.text).toBe('ONE')
    expect(result.chunks.at(-1)).toBe('RUN_FINISHED')
  })

  // The agent asks with permission.asked. With no decision, the adapter
  // rejects it and asks the client.
  test('answers a permission.asked request, and the run ends', async ({
    request,
  }) => {
    const result = await run(request, 'permission')
    expect(result.reply).toBe('reject')
    expect(result.chunks).toContain('CUSTOM(approval-requested)')
    expect(result.chunks.at(-1)).toBe('RUN_FINISHED')
  })

  // The request carries the id of the child session of the subagent. OpenCode
  // waits for the reply with no time limit.
  test('answers a permission.asked request of a subagent', async ({
    request,
  }) => {
    const result = await run(request, 'subagent')
    expect(result.reply).toBe('reject')
    expect(result.chunks.at(-1)).toBe('RUN_FINISHED')
  })

  // With the `question` tool, OpenCode waits for a person with no time limit.
  test('gets a question of the agent as text', async ({ request }) => {
    const result = await run(request, 'question')
    expect(result.text).toBe('Red or blue?')
    expect(result.chunks.at(-1)).toBe('RUN_FINISHED')
  })
})
