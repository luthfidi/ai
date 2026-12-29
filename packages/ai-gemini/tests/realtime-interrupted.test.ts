import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { geminiRealtime } from '../src/realtime/adapter'
import type { LiveResponse } from '../src/realtime/client'
import type { RealtimeMessage, RealtimeToken } from '@tanstack/ai'

// Fake socket client. The test drives it with server responses.
const clients: Array<{ onReceiveResponse?: (r: LiveResponse) => void }> = []
vi.mock('../src/realtime/client', () => ({
  GeminiLiveClient: class {
    isSetupComplete = true
    onReceiveResponse?: (r: LiveResponse) => void
    constructor() {
      clients.push(this)
    }
    async connect() {}
    disconnect() {}
    sendAudioMessage() {}
  },
}))

const token: RealtimeToken = {
  provider: 'gemini',
  token: 'tok',
  expiresAt: Date.now() + 60_000,
  config: {},
}

/** Fake browser audio globals, so the real AudioStreamer and AudioPlayer run. */
function stubBrowserAudio() {
  const track = { enabled: true, stop: vi.fn(), getSettings: () => ({}) }
  const stream = {
    getAudioTracks: () => [track],
    getTracks: () => [track],
  }
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn() })
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: async () => stream },
  })
  vi.stubGlobal(
    'AudioContext',
    vi.fn(function AudioContext() {
      return {
        state: 'running',
        destination: {},
        audioWorklet: { addModule: async () => {} },
        createGain: () => ({ ...node(), gain: { value: 1 } }),
        createAnalyser: node,
        createMediaStreamSource: node,
        close: async () => {},
        resume: vi.fn(async () => {}),
      }
    }),
  )
  vi.stubGlobal(
    'AudioWorkletNode',
    vi.fn(function AudioWorkletNode() {
      const port = { postMessage: vi.fn(), onmessage: null, close() {} }
      return { ...node(), port }
    }),
  )
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:worklet')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
}

async function connect() {
  const connection = await geminiRealtime().connect(token)
  const client = clients.at(-1)!
  const messages: Array<RealtimeMessage> = []
  const interruptedIds: Array<string | undefined> = []
  connection.on('message_complete', ({ message }) => messages.push(message))
  connection.on('interrupted', ({ messageId }) =>
    interruptedIds.push(messageId),
  )
  const respond = (response: LiveResponse) =>
    client.onReceiveResponse?.(response)
  return {
    connection,
    messages,
    interruptedIds,
    speak: () =>
      respond({
        type: 'audio',
        data: { audioData: 'AAA=', transcript: '' },
      } as LiveResponse),
    // Google sends both events for an interrupted turn, in this order.
    interrupted: () =>
      respond({ type: 'interrupted', data: '' } as LiveResponse),
    turnComplete: () =>
      respond({ type: 'turn_complete', data: '' } as LiveResponse),
  }
}

describe('geminiRealtime interrupted messages', () => {
  beforeEach(stubBrowserAudio)
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('marks the message that the user interrupts, not the one before', async () => {
    const s = await connect()

    s.speak()
    s.turnComplete()
    s.speak()
    s.interrupted()
    s.turnComplete()

    expect(s.messages.map((m) => m.interrupted)).toEqual([undefined, true])
    expect(s.interruptedIds).toEqual([s.messages[1]!.id])
  })

  it('reports the last message when interrupt() stops audio that still plays', async () => {
    const s = await connect()

    s.speak()
    s.turnComplete()
    s.connection.interrupt()

    expect(s.interruptedIds).toEqual([s.messages[0]!.id])
  })
})
