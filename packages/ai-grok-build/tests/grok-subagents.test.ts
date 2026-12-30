import { afterEach, describe, expect, it, vi } from 'vitest'
import { trackGrokSubagents } from '../src/process/grok-subagents'

const wakeId = (id: string) => `subagent-completed-${id}`

function setup() {
  let turns = 0
  let idle = false
  const subagents = trackGrokSubagents(() => (turns += 1))
  const session = (update: Record<string, unknown>) =>
    subagents.onNotification('_x.ai/session_notification', { update })
  return {
    spawned: (id: string) =>
      session({ sessionUpdate: 'subagent_spawned', subagent_id: id }),
    finished: (id: string, willWake: boolean) =>
      session({
        sessionUpdate: 'subagent_finished',
        subagent_id: id,
        will_wake: willWake,
      }),
    running: (promptId?: string) =>
      subagents.onNotification('_x.ai/queue/changed', {
        entries: [],
        ...(promptId !== undefined && { runningPromptId: promptId }),
      }),
    completed: (promptId: string) =>
      session({ sessionUpdate: 'turn_completed', prompt_id: promptId }),
    promptEnds: (signal?: AbortSignal) =>
      void subagents.idle(signal).then(() => (idle = true)),
    isIdle: async () => {
      await Promise.resolve()
      await Promise.resolve()
      return idle
    },
    turns: () => turns,
  }
}

afterEach(() => vi.useRealTimers())

// The order of the notifications is the order that `grok agent stdio` 1.0.121
// writes them.
describe('trackGrokSubagents', () => {
  it('does not wait when no subagent runs', async () => {
    const grok = setup()
    grok.running('prompt-1')
    grok.running()
    grok.completed('prompt-1')
    grok.promptEnds()
    expect(await grok.isIdle()).toBe(true)
    expect(grok.turns()).toBe(1)
  })

  it('does not wait for a subagent whose result is in the prompt', async () => {
    const grok = setup()
    grok.running('prompt-1')
    grok.spawned('a')
    grok.finished('a', false)
    grok.completed('prompt-1')
    grok.promptEnds()
    expect(await grok.isIdle()).toBe(true)
  })

  it('waits for the subagent and for the turn with its result', async () => {
    const grok = setup()
    grok.running('prompt-1')
    grok.spawned('a')
    grok.running()
    grok.completed('prompt-1')
    grok.promptEnds()
    expect(await grok.isIdle()).toBe(false)
    grok.finished('a', true)
    grok.running()
    expect(await grok.isIdle()).toBe(false)
    grok.running(wakeId('a'))
    expect(await grok.isIdle()).toBe(false)
    grok.completed(wakeId('a'))
    expect(await grok.isIdle()).toBe(true)
    expect(grok.turns()).toBe(2)
  })

  it('waits for the next turn when more subagents finish in a turn', async () => {
    const grok = setup()
    for (const id of ['a', 'b', 'c']) grok.spawned(id)
    grok.completed('prompt-1')
    grok.promptEnds()
    grok.finished('a', true)
    grok.running(wakeId('a'))
    grok.finished('b', true)
    grok.running(wakeId('a'))
    grok.finished('c', true)
    grok.running(wakeId('a'))
    grok.completed(wakeId('a'))
    expect(await grok.isIdle()).toBe(false)
    // One turn has the results of `b` and `c`.
    grok.running(wakeId('b'))
    grok.completed(wakeId('b'))
    expect(await grok.isIdle()).toBe(true)
  })

  it('waits for a subagent that finishes before the prompt ends', async () => {
    const grok = setup()
    grok.running('prompt-1')
    grok.spawned('a')
    grok.finished('a', true)
    grok.running('prompt-1')
    grok.running()
    grok.completed('prompt-1')
    grok.running(wakeId('a'))
    grok.promptEnds()
    expect(await grok.isIdle()).toBe(false)
    grok.completed(wakeId('a'))
    expect(await grok.isIdle()).toBe(true)
  })

  it('stops the wait on abort', async () => {
    const controller = new AbortController()
    const grok = setup()
    grok.spawned('a')
    grok.completed('prompt-1')
    grok.promptEnds(controller.signal)
    expect(await grok.isIdle()).toBe(false)
    controller.abort()
    expect(await grok.isIdle()).toBe(true)
  })

  it('ends when Grok cancels the subagent', async () => {
    const grok = setup()
    grok.spawned('a')
    grok.completed('prompt-1')
    grok.promptEnds()
    grok.finished('a', false)
    expect(await grok.isIdle()).toBe(true)
  })

  it('stops the wait after 10 minutes', async () => {
    vi.useFakeTimers()
    const grok = setup()
    grok.spawned('a')
    grok.completed('prompt-1')
    grok.promptEnds()
    await vi.advanceTimersByTimeAsync(599_000)
    expect(await grok.isIdle()).toBe(false)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(await grok.isIdle()).toBe(true)
  })
})
