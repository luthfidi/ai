import { afterEach, describe, expect, it, vi } from 'vitest'
import { openaiRealtime } from '../src/realtime/adapter'
import type { RealtimeMode, RealtimeToken } from '@tanstack/ai'

const token: RealtimeToken = {
  provider: 'openai',
  token: 'ek_test',
  expiresAt: Date.now() + 60_000,
  config: { model: 'gpt-realtime-2.1' },
}

/** Connects with fake WebRTC globals. Records client events and modes. */
async function connect() {
  const sent: Array<string> = []
  const modes: Array<RealtimeMode> = []
  const channel: {
    readyState: string
    close: () => void
    send: (data: string) => void
    onopen?: () => void
    onmessage?: (event: { data: string }) => void
  } = {
    readyState: 'connecting',
    close: vi.fn(),
    send: (data) => sent.push(JSON.parse(data).type),
  }
  const pc = {
    createDataChannel: () => channel,
    addTrack: vi.fn(),
    createOffer: async () => ({ type: 'offer', sdp: 'v=0' }),
    setLocalDescription: async () => {},
    setRemoteDescription: async () => {},
    close: vi.fn(),
  }
  vi.stubGlobal(
    'RTCPeerConnection',
    vi.fn(function RTCPeerConnection() {
      return pc
    }),
  )
  vi.stubGlobal(
    'AudioContext',
    vi.fn(function AudioContext() {
      return {
        state: 'running',
        createAnalyser: () => ({ connect: vi.fn() }),
        createMediaStreamSource: () => ({ connect: vi.fn() }),
        close: vi.fn(async () => {}),
      }
    }),
  )
  vi.stubGlobal('fetch', async () => new Response('v=0', { status: 200 }))
  const track = { kind: 'audio', enabled: true, stop: vi.fn() }
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] }
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: async () => stream },
  })

  const pending = openaiRealtime().connect(token)
  await vi.waitFor(() => expect(channel.onopen).toBeTypeOf('function'))
  channel.readyState = 'open'
  channel.onopen?.()
  const connection = await pending
  connection.on('mode_change', ({ mode }) => modes.push(mode))
  const serverEvent = (type: string) =>
    channel.onmessage?.({ data: JSON.stringify({ type, response: {} }) })
  return { connection, serverEvent, sent, modes }
}

describe('openaiRealtime playback', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('cuts off the audio that is left when the app interrupts', async () => {
    const { connection, sent } = await connect()

    connection.interrupt()
    expect(sent).toEqual(['response.cancel', 'output_audio_buffer.clear'])
  })

  it('reports speaking until the audio has played', async () => {
    const { serverEvent, modes } = await connect()

    serverEvent('response.created')
    serverEvent('output_audio_buffer.started')
    // The server sends the audio faster than it plays.
    serverEvent('response.done')
    expect(modes).toEqual(['thinking', 'speaking'])

    serverEvent('output_audio_buffer.stopped')
    expect(modes).toEqual(['thinking', 'speaking', 'listening'])
  })

  it('reports listening one time when the user interrupts', async () => {
    const { serverEvent, modes } = await connect()

    serverEvent('output_audio_buffer.started')
    serverEvent('input_audio_buffer.speech_started')
    serverEvent('output_audio_buffer.cleared')
    expect(modes).toEqual(['speaking', 'listening'])
  })

  it('reports listening after a response without audio', async () => {
    const { serverEvent, modes } = await connect()

    serverEvent('response.created')
    serverEvent('response.done')
    expect(modes).toEqual(['thinking', 'listening'])
  })
})
