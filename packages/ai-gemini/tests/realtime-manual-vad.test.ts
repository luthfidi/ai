import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { geminiRealtime } from '../src/realtime/adapter'
import type { LiveClientMessage } from '@google/genai'
import type { RealtimeSessionConfig, RealtimeToken } from '@tanstack/ai'

const token: RealtimeToken = {
  provider: 'gemini',
  token: 'tok',
  expiresAt: Date.now() + 60_000,
  config: {},
}

let sent: Array<LiveClientMessage>
let socket: FakeWebSocket

class FakeWebSocket {
  static OPEN = 1
  readyState = 1
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  constructor() {
    // oxlint-disable-next-line typescript/no-this-alias -- the test drives the last socket
    socket = this
    queueMicrotask(() => this.onopen?.())
  }
  send(data: string) {
    sent.push(JSON.parse(data))
  }
  close() {}
}

/** Fake socket and browser audio, so the real client and streamer run. */
function stubBrowser() {
  sent = []
  const track = { enabled: true, stop: vi.fn(), getSettings: () => ({}) }
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] }
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn() })
  vi.stubGlobal('WebSocket', FakeWebSocket)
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

/** Connects like `RealtimeClient`: session config, capture, then setup. */
async function connect(config: Partial<RealtimeSessionConfig>) {
  const connection = await geminiRealtime().connect(token)
  connection.updateSession(config)
  await connection.startAudioCapture()
  const setupComplete = async () => {
    const isReady = new Promise<void>((resolve) => {
      connection.on('status_change', ({ status }) => {
        if (status === 'connected') resolve()
      })
    })
    socket.onmessage?.({ data: JSON.stringify({ setupComplete: {} }) })
    await isReady
  }
  await setupComplete()
  const setup = sent.at(-1)?.setup
  sent = []
  return { connection, setup, setupComplete }
}

describe('geminiRealtime turn detection', () => {
  beforeEach(stubBrowser)
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('marks the turn itself with vadMode manual', async () => {
    const { connection, setup } = await connect({ vadMode: 'manual' })
    expect(
      setup?.realtimeInputConfig?.automaticActivityDetection?.disabled,
    ).toBe(true)

    await connection.startAudioCapture()
    connection.stopAudioCapture()
    connection.stopAudioCapture()

    expect(sent).toEqual([
      { realtimeInput: { activityStart: {} } },
      { realtimeInput: { activityEnd: {} } },
    ])
  })

  it('tells the server that the audio stream ends with server VAD', async () => {
    const { connection, setup } = await connect({ vadMode: 'server' })
    expect(
      setup?.realtimeInputConfig?.automaticActivityDetection?.disabled,
    ).toBe(false)

    connection.stopAudioCapture()
    await connection.startAudioCapture()

    expect(sent).toEqual([{ realtimeInput: { audioStreamEnd: true } }])
  })

  it('starts a new turn after a session change in an open turn', async () => {
    const { connection, setupComplete } = await connect({ vadMode: 'manual' })
    await connection.startAudioCapture()

    connection.updateSession({ instructions: 'Be brief.' })
    await vi.waitFor(() => expect(sent.at(-1)?.setup).toBeDefined())
    expect(
      sent.at(-1)?.setup?.realtimeInputConfig?.automaticActivityDetection
        ?.disabled,
    ).toBe(true)
    await setupComplete()
    sent = []
    await connection.startAudioCapture()

    expect(sent).toEqual([{ realtimeInput: { activityStart: {} } }])
  })
})
