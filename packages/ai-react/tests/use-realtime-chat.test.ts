import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useRealtimeChat } from '../src/use-realtime-chat'
import type { RealtimeRelayAdapter } from '@tanstack/ai'

const failingToken = () => Promise.reject(new Error('no token'))
const adapter = { provider: 'test', connect: vi.fn() }

describe('useRealtimeChat', () => {
  it('calls the latest onStatusChange', async () => {
    const first = vi.fn()
    const latest = vi.fn()
    const options = { adapter, getToken: failingToken }
    const { result, rerender } = renderHook(useRealtimeChat, {
      initialProps: { ...options, onStatusChange: first },
    })
    rerender({ ...options, onStatusChange: latest })

    await act(() => result.current.connect().catch(() => undefined))

    expect(latest.mock.calls).toEqual([['connecting'], ['error']])
    expect(first).not.toHaveBeenCalled()
  })

  it('gets the token with the latest getToken', async () => {
    const first = vi.fn(failingToken)
    const latest = vi.fn(failingToken)
    const { result, rerender } = renderHook(useRealtimeChat, {
      initialProps: { adapter, getToken: first },
    })
    rerender({ adapter, getToken: latest })

    await act(() => result.current.connect().catch(() => undefined))

    expect(latest).toHaveBeenCalledTimes(1)
    expect(first).not.toHaveBeenCalled()
  })

  it('opens the session with the latest createSession', async () => {
    const relay: RealtimeRelayAdapter = {
      provider: 'test',
      kind: 'relay',
      connect: async (createSession) => {
        await createSession({ sdp: 'offer' })
        throw new Error('not used')
      },
    }
    const first = vi.fn(failingToken)
    const latest = vi.fn(failingToken)
    const { result, rerender } = renderHook(useRealtimeChat, {
      initialProps: { adapter: relay, createSession: first },
    })
    rerender({ adapter: relay, createSession: latest })

    await act(() => result.current.connect().catch(() => undefined))

    expect(latest).toHaveBeenCalledTimes(1)
    expect(first).not.toHaveBeenCalled()
  })
})
