import { afterEach, describe, expect, it, vi } from 'vitest'
import { openaiRealtime } from '../src/realtime/adapter'
import type { RealtimeToken } from '@tanstack/ai'

const token: RealtimeToken = {
  provider: 'openai',
  token: 'ek_test',
  expiresAt: Date.now() + 60_000,
  config: { model: 'gpt-realtime-2.1' },
}

/** Connects with fake WebRTC globals and records the client events. */
async function connect() {
  const sent: Array<string> = []
  const channel: {
    readyState: string
    close: () => void
    send: (data: string) => void
    onopen?: () => void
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
  return { connection: await pending, sent }
}

describe('openaiRealtime push-to-talk', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sends the turn and asks for a response when capture stops', async () => {
    const { connection, sent } = await connect()
    connection.updateSession({ vadMode: 'manual' })
    await connection.startAudioCapture()
    connection.stopAudioCapture()

    expect(sent).toEqual([
      'session.update',
      'input_audio_buffer.clear',
      'input_audio_buffer.commit',
      'response.create',
    ])
  })

  it('sends one turn when capture stops two times', async () => {
    const { connection, sent } = await connect()
    connection.updateSession({ vadMode: 'manual' })
    await connection.startAudioCapture()
    connection.stopAudioCapture()
    connection.stopAudioCapture()

    expect(sent.filter((type) => type === 'response.create')).toHaveLength(1)
  })

  it('lets the server end the turn with VAD on', async () => {
    const { connection, sent } = await connect()
    connection.updateSession({ vadMode: 'manual' })
    connection.updateSession({ vadMode: 'server' })
    // A change without vadMode keeps the mode.
    connection.updateSession({ instructions: 'Be brief.' })
    await connection.startAudioCapture()
    connection.stopAudioCapture()

    expect(sent).toEqual(['session.update', 'session.update', 'session.update'])
  })
})
