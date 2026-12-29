import { test, expect } from '@playwright/test'
import { RealtimeClient } from '@tanstack/ai-client'
import { geminiRealtime } from '@tanstack/ai-gemini'

/**
 * The transcript of a spoken turn, through `RealtimeClient` and the real Gemini
 * adapter.
 *
 * The Gemini adapter has a fixed server URL, so this spec replaces the browser
 * globals with fakes. The fake server sends the text only when the setup message
 * asks for it, as the Live API does.
 */
function fakeBrowser() {
  class FakeWebSocket {
    static OPEN = 1
    readyState = 1
    onopen: (() => void) | null = null
    onmessage: ((event: { data: string }) => void) | null = null
    constructor() {
      queueMicrotask(() => this.onopen?.())
    }
    send(data: string) {
      const { setup } = JSON.parse(data)
      if (setup) setTimeout(() => this.answer(setup), 0)
    }
    answer(setup: Record<string, unknown>) {
      const receive = (message: Record<string, unknown>) =>
        this.onmessage?.({ data: JSON.stringify(message) })
      receive({ setupComplete: {} })
      if (setup.inputAudioTranscription) {
        receive({
          serverContent: { inputTranscription: { text: 'What time' } },
        })
        receive({ serverContent: { inputTranscription: { text: ' is it?' } } })
      }
      receive({
        serverContent: {
          modelTurn: { parts: [{ inlineData: { data: 'AAA=' } }] },
        },
      })
      if (setup.outputAudioTranscription) {
        receive({ serverContent: { outputTranscription: { text: 'Noon.' } } })
      }
      receive({ serverContent: { turnComplete: true } })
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
  return restore
}

test.describe('gemini realtime transcript', () => {
  test('messages has the words of the user and of the model', async () => {
    const restore = fakeBrowser()
    try {
      const client = new RealtimeClient({
        adapter: geminiRealtime(),
        getToken: async () => ({
          provider: 'gemini',
          token: 'tok',
          expiresAt: Date.now() + 3_600_000,
          config: {},
        }),
      })
      await client.connect()
      await expect
        .poll(() => client.messages.some((m) => m.role === 'assistant'))
        .toBe(true)
      const words = client.messages.map((message) => [
        message.role,
        message.parts
          .map((part) =>
            part.type === 'text'
              ? part.content
              : part.type === 'audio'
                ? part.transcript
                : '',
          )
          .join(''),
      ])
      const pending = client.pendingAssistantTranscript
      await client.disconnect()

      expect(words).toEqual([
        ['user', 'What time is it?'],
        ['assistant', 'Noon.'],
      ])
      expect(pending).toBeNull()
    } finally {
      restore()
    }
  })
})
