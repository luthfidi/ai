import { test, expect } from '@playwright/test'
import { RealtimeClient } from '@tanstack/ai-client'
import { grokRealtime } from '@tanstack/ai-grok'
import { openaiRealtime } from '@tanstack/ai-openai'
import type { RealtimeAdapter } from '@tanstack/ai'

/**
 * The assistant's text through `RealtimeClient` and the real WebRTC adapters.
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

const adapters: Array<{
  adapter: RealtimeAdapter
  model: string
  response: Record<string, unknown>
}> = [
  {
    adapter: openaiRealtime(),
    model: 'gpt-realtime-2.1',
    response: {
      status: 'completed',
      output: [
        {
          id: 'msg_1',
          type: 'message',
          content: [{ type: 'output_audio', transcript: 'Hello there' }],
        },
      ],
    },
  },
  {
    adapter: grokRealtime(),
    model: 'grok-voice-latest',
    // The xAI reference has no output in this event.
    response: { status: 'completed' },
  },
]

test.describe('realtime assistant text', () => {
  for (const { adapter, model, response } of adapters) {
    test(`${adapter.provider}: the live transcript and the message have the full text`, async () => {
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

        serverEvent('response.created')
        serverEvent('response.output_item.added', {
          item: { id: 'msg_1', type: 'message' },
        })
        serverEvent('response.output_audio_transcript.delta', {
          delta: 'Hello ',
        })
        serverEvent('response.output_audio_transcript.delta', {
          delta: 'there',
        })
        const live = client.pendingAssistantTranscript
        serverEvent('response.output_audio_transcript.done', {
          transcript: 'Hello there',
        })
        serverEvent('response.done', { response })
        const messages = client.messages
        await client.disconnect()

        expect(live).toBe('Hello there')
        expect(messages).toMatchObject([
          {
            id: 'msg_1',
            role: 'assistant',
            parts: [{ type: 'audio', transcript: 'Hello there' }],
          },
        ])
      } finally {
        restore()
      }
    })
  }
})
