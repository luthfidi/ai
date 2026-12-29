import { afterEach, describe, expect, it, vi } from 'vitest'
import { openaiRealtime } from '../src/realtime/adapter'
import type { RealtimeMessage, RealtimeToken } from '@tanstack/ai'

const token: RealtimeToken = {
  provider: 'openai',
  token: 'ek_test',
  expiresAt: Date.now() + 60_000,
  config: { model: 'gpt-realtime-2.1' },
}

/** Connects with fake WebRTC globals. Records messages and interruptions. */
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

  const pending = openaiRealtime().connect(token)
  await vi.waitFor(() => expect(channel.onopen).toBeTypeOf('function'))
  channel.readyState = 'open'
  channel.onopen?.()
  const connection = await pending
  const interruptedIds: Array<string | undefined> = []
  const messages: Array<RealtimeMessage> = []
  connection.on('interrupted', ({ messageId }) =>
    interruptedIds.push(messageId),
  )
  connection.on('message_complete', ({ message }) => messages.push(message))
  const serverEvent = (type: string, fields: Record<string, unknown> = {}) =>
    channel.onmessage?.({ data: JSON.stringify({ type, ...fields }) })
  return { serverEvent, interruptedIds, messages }
}

describe('openaiRealtime interrupted messages', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('marks the message of a cancelled response', async () => {
    const { serverEvent, messages } = await connect()

    for (const [id, status] of [
      ['msg_1', 'completed'],
      ['msg_2', 'cancelled'],
    ]) {
      serverEvent('response.created')
      serverEvent('response.output_item.added', {
        item: { id, type: 'message' },
      })
      serverEvent('response.done', { response: { status, output: [] } })
    }

    expect(messages.map((m) => [m.id, m.interrupted])).toEqual([
      ['msg_1', undefined],
      ['msg_2', true],
    ])
  })

  it('reports the id of a message that is cut after response.done', async () => {
    const { serverEvent, interruptedIds } = await connect()

    serverEvent('response.created')
    serverEvent('response.output_item.added', {
      item: { id: 'msg_1', type: 'message' },
    })
    serverEvent('response.done', { response: { status: 'completed' } })
    serverEvent('conversation.item.truncated', { item_id: 'msg_1' })

    expect(interruptedIds).toEqual(['msg_1'])
  })
})
