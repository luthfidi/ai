import { afterEach, describe, expect, it, vi } from 'vitest'
import { grokRealtime } from '../src/realtime/adapter'
import type { RealtimeMessage, RealtimeToken } from '@tanstack/ai'

const token: RealtimeToken = {
  provider: 'grok',
  token: 'ek_test',
  expiresAt: Date.now() + 60_000,
  config: { model: 'grok-voice-latest' },
}

/** Connects with fake WebRTC globals. Records transcripts and messages. */
async function connect() {
  const channel: {
    readyState: string
    close: () => void
    send: () => void
    onopen?: () => void
    onmessage?: (event: { data: string }) => void
  } = { readyState: 'connecting', close: vi.fn(), send: vi.fn() }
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

  const pending = grokRealtime().connect(token)
  await vi.waitFor(() => expect(channel.onopen).toBeTypeOf('function'))
  channel.readyState = 'open'
  channel.onopen?.()
  const connection = await pending
  const transcripts: Array<[string, boolean]> = []
  const messages: Array<RealtimeMessage> = []
  connection.on('transcript', ({ transcript, isFinal }) =>
    transcripts.push([transcript, isFinal]),
  )
  connection.on('message_complete', ({ message }) => messages.push(message))
  const serverEvent = (type: string, fields: Record<string, unknown> = {}) =>
    channel.onmessage?.({ data: JSON.stringify({ type, ...fields }) })
  return { serverEvent, transcripts, messages }
}

describe('grokRealtime assistant text', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each(['response.output_audio_transcript', 'response.output_text'])(
    'reports the text so far for %s',
    async (event) => {
      const { serverEvent, transcripts } = await connect()

      serverEvent('response.created')
      serverEvent(`${event}.delta`, { delta: 'Hello ' })
      serverEvent(`${event}.delta`, { delta: 'there' })
      serverEvent(`${event}.done`, {
        transcript: 'Hello there',
        text: 'Hello there',
      })
      // The next response starts with an empty text.
      serverEvent('response.created')
      serverEvent(`${event}.delta`, { delta: 'Bye' })

      expect(transcripts).toEqual([
        ['Hello ', false],
        ['Hello there', false],
        ['Hello there', true],
        ['Bye', false],
      ])
    },
  )

  // xAI's `response.done` has a status, but no output.
  const done = { response: { id: 'resp_1', status: 'completed' } }

  it('puts the spoken text in the finished message', async () => {
    const { serverEvent, messages } = await connect()

    serverEvent('response.created')
    serverEvent('response.output_item.added', {
      item: { id: 'msg_1', type: 'message' },
    })
    serverEvent('response.output_audio_transcript.delta', { delta: 'Hello ' })
    serverEvent('response.output_audio_transcript.delta', { delta: 'there' })
    // `transcript` is not in the example of the xAI docs.
    serverEvent('response.output_audio_transcript.done')
    serverEvent('response.done', done)

    expect(messages).toMatchObject([
      { id: 'msg_1', parts: [{ type: 'audio', transcript: 'Hello there' }] },
    ])
  })

  it('puts the written text in the finished message', async () => {
    const { serverEvent, messages } = await connect()

    serverEvent('response.created')
    serverEvent('response.output_item.added', {
      item: { id: 'msg_1', type: 'message' },
    })
    serverEvent('response.text.delta', { delta: 'Hello ' })
    serverEvent('response.text.delta', { delta: 'there' })
    serverEvent('response.done', done)

    expect(messages).toMatchObject([
      { id: 'msg_1', parts: [{ type: 'text', content: 'Hello there' }] },
    ])
  })

  it('uses the output of response.done when the server sends it', async () => {
    const { serverEvent, messages } = await connect()

    serverEvent('response.created')
    serverEvent('response.output_item.added', {
      item: { id: 'msg_1', type: 'message' },
    })
    serverEvent('response.output_audio_transcript.delta', { delta: 'Hello' })
    serverEvent('response.done', {
      response: {
        output: [
          {
            type: 'message',
            content: [{ type: 'audio', transcript: 'Hello there' }],
          },
        ],
      },
    })

    expect(messages).toMatchObject([
      { id: 'msg_1', parts: [{ type: 'audio', transcript: 'Hello there' }] },
    ])
  })
})
