import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { geminiRealtime } from '../src/realtime/adapter'
import type { LiveClientMessage, LiveServerContent } from '@google/genai'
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

async function connect(config: Partial<RealtimeSessionConfig> = {}) {
  const connection = await geminiRealtime().connect(token)
  connection.updateSession(config)
  const events: Array<string> = []
  connection.on('transcript', ({ role, transcript, isFinal }) =>
    events.push(`${role}${isFinal ? ' final' : ''}: ${transcript}`),
  )
  connection.on('message_complete', () => events.push('message_complete'))
  const receive = (serverContent: LiveServerContent) =>
    socket.onmessage?.({ data: JSON.stringify({ serverContent }) })
  return { connection, events, receive }
}

const speech = {
  modelTurn: { parts: [{ inlineData: { data: 'AAA=' } }] },
}

describe('geminiRealtime transcript', () => {
  beforeEach(stubBrowser)
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('finishes the user text when the model answers', async () => {
    const { events, receive } = await connect()

    // Google sends the text in pieces, without `finished`.
    receive({ inputTranscription: { text: 'What time' } })
    receive({ inputTranscription: { text: ' is it?' } })
    receive(speech)
    receive({ outputTranscription: { text: 'It is' } })
    receive({ outputTranscription: { text: ' noon.' } })
    receive({ turnComplete: true })

    expect(events).toEqual([
      'user: What time',
      'user: What time is it?',
      'user final: What time is it?',
      'assistant: It is',
      'assistant: It is noon.',
      'assistant final: It is noon.',
      'message_complete',
    ])
  })

  it('finishes the user text one time when the server sends finished', async () => {
    const { events, receive } = await connect()

    receive({ inputTranscription: { text: 'Hello', finished: true } })
    receive(speech)
    receive({ inputTranscription: { text: 'Bye' } })

    expect(events).toEqual(['user final: Hello', 'user: Bye'])
  })

  it('asks for transcripts unless outputModalities has no text', async () => {
    const { connection } = await connect()
    expect(sent.at(-1)?.setup).toMatchObject({
      inputAudioTranscription: {},
      outputAudioTranscription: {},
    })

    connection.updateSession({ outputModalities: ['audio'] })
    await vi.waitFor(() => expect(sent).toHaveLength(2))
    expect(sent.at(-1)?.setup).not.toHaveProperty('inputAudioTranscription')
    expect(sent.at(-1)?.setup).not.toHaveProperty('outputAudioTranscription')
  })
})
