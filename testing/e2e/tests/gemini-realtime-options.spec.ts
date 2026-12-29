import { test, expect } from '@playwright/test'
import { RealtimeClient } from '@tanstack/ai-client'
import { geminiRealtime } from '@tanstack/ai-gemini'

/**
 * Session options through `RealtimeClient` and the real Gemini adapter.
 *
 * The Gemini adapter has a fixed server URL, so this spec replaces the browser
 * globals with fakes and reads the messages that the client sends.
 */
function fakeBrowser() {
  const sent: Array<Record<string, unknown>> = []
  class FakeWebSocket {
    static OPEN = 1
    readyState = 1
    onopen: (() => void) | null = null
    onmessage: ((event: { data: string }) => void) | null = null
    constructor() {
      queueMicrotask(() => this.onopen?.())
    }
    send(data: string) {
      const message = JSON.parse(data)
      sent.push(message)
      if (message.setup) {
        setTimeout(() => {
          this.onmessage?.({ data: JSON.stringify({ setupComplete: {} }) })
        }, 0)
      }
    }
    close() {}
  }
  const node = () => ({ connect: () => {}, disconnect: () => {} })
  class FakeAudioContext {
    state = 'running'
    destination = {}
    audioWorklet = { addModule: async () => {} }
    createGain() {
      return { ...node(), gain: { value: 1 } }
    }
    createAnalyser() {
      return node()
    }
    createMediaStreamSource() {
      return node()
    }
    async close() {}
    async resume() {}
  }
  class FakeAudioWorkletNode {
    port = { postMessage: () => {}, onmessage: null, close: () => {} }
    connect() {}
    disconnect() {}
  }
  const track = { enabled: true, stop: () => {}, getSettings: () => ({}) }
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] }
  const fakes: Record<string, unknown> = {
    WebSocket: FakeWebSocket,
    AudioContext: FakeAudioContext,
    AudioWorkletNode: FakeAudioWorkletNode,
    navigator: { mediaDevices: { getUserMedia: async () => stream } },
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

test.describe('gemini realtime session options', () => {
  test('temperature 0 and a provider option of false reach the server', async () => {
    const { sent, restore } = fakeBrowser()
    try {
      const client = new RealtimeClient({
        adapter: geminiRealtime(),
        getToken: async () => ({
          provider: 'gemini',
          token: 'tok',
          expiresAt: Date.now() + 3_600_000,
          config: {},
        }),
        temperature: 0,
        providerOptions: { proactiveAudio: true },
      })
      await client.connect()
      client.updateSession({ providerOptions: { proactiveAudio: false } })
      // The adapter reconnects to send the change.
      await expect
        .poll(() => sent.filter((message) => message.setup).length)
        .toBe(2)
      const setups = sent.filter((message) => message.setup)
      await client.disconnect()

      expect(setups).toMatchObject([
        {
          setup: {
            generationConfig: { temperature: 0 },
            proactivity: { proactiveAudio: true },
          },
        },
        {
          setup: {
            generationConfig: { temperature: 0 },
            proactivity: { proactiveAudio: false },
          },
        },
      ])
    } finally {
      restore()
    }
  })
})
