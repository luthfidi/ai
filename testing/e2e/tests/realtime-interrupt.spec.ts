import { test, expect } from '@playwright/test'
import { RealtimeClient } from '@tanstack/ai-client'
import { openaiRealtime } from '@tanstack/ai-openai'

/**
 * The stop button from `docs/media/realtime-chat.md`, through `RealtimeClient`
 * and the real OpenAI WebRTC adapter.
 *
 * aimock has no WebRTC, so this spec replaces the browser globals with fakes.
 * It sends the server events, and reads the client events, on the data channel.
 */
function fakeBrowser() {
  const sent: Array<string> = []
  const channel: {
    readyState: string
    close: () => void
    send: (data: string) => void
    onopen?: () => void
    onmessage?: (event: { data: string }) => void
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
  const serverEvent = (type: string) =>
    channel.onmessage?.({ data: JSON.stringify({ type, response: {} }) })
  return { sent, serverEvent, restore }
}

test.describe('realtime interrupt', () => {
  test('openai: interrupt() stops the audio that plays after response.done', async () => {
    const { sent, serverEvent, restore } = fakeBrowser()
    try {
      const client = new RealtimeClient({
        adapter: openaiRealtime(),
        getToken: async () => ({
          provider: 'openai',
          token: 'ek_test',
          expiresAt: Date.now() + 3_600_000,
          config: { model: 'gpt-realtime-2.1' },
        }),
      })
      await client.connect()
      sent.length = 0

      serverEvent('response.created')
      serverEvent('output_audio_buffer.started')
      serverEvent('response.done')
      const modeDuringPlayback = client.mode
      client.interrupt()
      serverEvent('output_audio_buffer.cleared')
      const modeAfterInterrupt = client.mode
      const events = [...sent]
      await client.disconnect()

      expect(modeDuringPlayback).toBe('speaking')
      expect(events).toEqual(['response.cancel', 'output_audio_buffer.clear'])
      expect(modeAfterInterrupt).toBe('listening')
    } finally {
      restore()
    }
  })
})
