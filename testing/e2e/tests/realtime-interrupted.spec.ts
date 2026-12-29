import { test, expect } from '@playwright/test'
import { RealtimeClient } from '@tanstack/ai-client'
import { grokRealtime } from '@tanstack/ai-grok'
import { openaiRealtime } from '@tanstack/ai-openai'
import type { RealtimeAdapter } from '@tanstack/ai'

/**
 * `interrupted: true` on a message, through `RealtimeClient` and the real WebRTC
 * adapters.
 *
 * aimock has no WebRTC, so this spec replaces the browser globals with fakes
 * and sends the server events on the data channel.
 */
function fakeBrowser() {
  const channel: {
    readyState: string
    close: () => void
    send: () => void
    onopen?: () => void
    onmessage?: (event: { data: string }) => void
  } = {
    readyState: 'connecting',
    close: () => {},
    send: () => {},
  }
  class FakePeerConnection {
    createDataChannel() {
      return channel
    }
    addTrack() {}
    async createOffer() {
      return { type: 'offer', sdp: 'v=0' }
    }
    async setLocalDescription() {}
    async setRemoteDescription() {
      // The channel opens after the adapter has the answer.
      setTimeout(() => {
        channel.readyState = 'open'
        channel.onopen?.()
      }, 0)
    }
    close() {}
  }
  class FakeAudioContext {
    state = 'running'
    createAnalyser() {
      return { connect: () => {} }
    }
    createMediaStreamSource() {
      return { connect: () => {} }
    }
    async close() {}
  }
  const track = { kind: 'audio', enabled: true, stop: () => {} }
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] }
  const fakes: Record<string, unknown> = {
    RTCPeerConnection: FakePeerConnection,
    AudioContext: FakeAudioContext,
    navigator: { mediaDevices: { getUserMedia: async () => stream } },
    fetch: async () => new Response('v=0', { status: 200 }),
  }
  const originals = Object.keys(fakes).map(
    (name) =>
      [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
  )
  for (const [name, value] of Object.entries(fakes)) {
    Object.defineProperty(globalThis, name, {
      value,
      configurable: true,
      writable: true,
    })
  }
  const restore = () => {
    for (const [name, original] of originals) {
      if (original) Object.defineProperty(globalThis, name, original)
      else Reflect.deleteProperty(globalThis, name)
    }
  }
  const serverEvent = (type: string, fields: Record<string, unknown> = {}) =>
    channel.onmessage?.({ data: JSON.stringify({ type, ...fields }) })
  return { serverEvent, restore }
}

const adapters: Array<{ adapter: RealtimeAdapter; model: string }> = [
  { adapter: openaiRealtime(), model: 'gpt-realtime-2.1' },
  { adapter: grokRealtime(), model: 'grok-voice-latest' },
]

test.describe('realtime interrupted messages', () => {
  for (const { adapter, model } of adapters) {
    test(`${adapter.provider}: marks a cancelled answer and an answer that is cut later`, async () => {
      const { serverEvent, restore } = fakeBrowser()
      try {
        const client = new RealtimeClient({
          adapter,
          getToken: async () => ({
            provider: adapter.provider,
            token: 'ek_test',
            expiresAt: Date.now() + 3_600_000,
            config: { model },
          }),
        })
        await client.connect()

        const answer = (id: string, status: string) => {
          serverEvent('response.created')
          serverEvent('response.output_item.added', {
            item: { id, type: 'message' },
          })
          serverEvent('response.done', { response: { status, output: [] } })
        }
        answer('msg_1', 'completed')
        answer('msg_2', 'cancelled')
        answer('msg_3', 'completed')
        // The user talks while the audio of msg_3 still plays.
        serverEvent('conversation.item.truncated', { item_id: 'msg_3' })
        const flags = client.messages.map((m) => [m.id, m.interrupted ?? false])
        await client.disconnect()

        expect(flags).toEqual([
          ['msg_1', false],
          ['msg_2', true],
          ['msg_3', true],
        ])
      } finally {
        restore()
      }
    })
  }
})
