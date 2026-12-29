import { test, expect } from '@playwright/test'
import { RealtimeClient } from '@tanstack/ai-client'
import { grokRealtime } from '@tanstack/ai-grok'
import { openaiRealtime } from '@tanstack/ai-openai'
import type { RealtimeAdapter } from '@tanstack/ai'

/**
 * Push-to-talk through `RealtimeClient` and the real WebRTC adapters.
 *
 * aimock has no WebRTC, so this spec replaces the browser globals with fakes
 * and reads the events that the client sends on the data channel.
 */
function fakeBrowser() {
  const sent: Array<string> = []
  const channel: {
    readyState: string
    close: () => void
    send: (data: string) => void
    onopen?: () => void
  } = {
    readyState: 'connecting',
    close: () => {},
    send: (data) => sent.push(JSON.parse(data).type),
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
  return { sent, restore }
}

const adapters: Array<{ adapter: RealtimeAdapter; model: string }> = [
  { adapter: openaiRealtime(), model: 'gpt-realtime-2.1' },
  { adapter: grokRealtime(), model: 'grok-voice-latest' },
]

test.describe('realtime push-to-talk', () => {
  for (const { adapter, model } of adapters) {
    test(`${adapter.provider}: stopListening sends the turn and asks for a response`, async () => {
      const { sent, restore } = fakeBrowser()
      try {
        const client = new RealtimeClient({
          adapter,
          getToken: async () => ({
            provider: adapter.provider,
            token: 'ek_test',
            expiresAt: Date.now() + 3_600_000,
            config: { model },
          }),
          vadMode: 'manual',
        })
        await client.connect()

        // Press and release the button.
        sent.length = 0
        client.startListening()
        await expect.poll(() => client.mode).toBe('listening')
        client.stopListening()
        const turn = [...sent]
        await client.disconnect()

        expect(turn).toEqual([
          'input_audio_buffer.clear',
          'input_audio_buffer.commit',
          'response.create',
        ])
      } finally {
        restore()
      }
    })
  }
})
