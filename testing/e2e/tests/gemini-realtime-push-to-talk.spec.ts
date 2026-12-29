import { test, expect } from '@playwright/test'
import { RealtimeClient } from '@tanstack/ai-client'
import { geminiRealtime } from '@tanstack/ai-gemini'

/**
 * Push-to-talk through `RealtimeClient` and the real Gemini adapter.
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

test.describe('gemini realtime push-to-talk', () => {
  test('startListening and stopListening mark the turn with vadMode manual', async () => {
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
        vadMode: 'manual',
      })
      await client.connect()
      // The server confirms the setup after connect() returns.
      await new Promise((resolve) => setTimeout(resolve, 20))
      const setup = sent.find((message) => message.setup)
      sent.length = 0

      // Press and release the button.
      client.startListening()
      client.stopListening()
      const turn = [...sent]
      await client.disconnect()

      expect(setup).toMatchObject({
        setup: {
          realtimeInputConfig: {
            automaticActivityDetection: { disabled: true },
          },
        },
      })
      expect(turn).toEqual([
        { realtimeInput: { activityStart: {} } },
        { realtimeInput: { activityEnd: {} } },
      ])
    } finally {
      restore()
    }
  })
})
