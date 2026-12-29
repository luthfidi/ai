import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GeminiLiveClient } from '../src/realtime/client'
import type { LiveClientMessage } from '@google/genai'

let sent: Array<LiveClientMessage>

/** Fake socket that records the messages of the client. */
class FakeWebSocket {
  static OPEN = 1
  readyState = 1
  onopen: (() => void) | null = null
  constructor() {
    queueMicrotask(() => this.onopen?.())
  }
  send(data: string) {
    sent.push(JSON.parse(data))
  }
  close() {}
}

describe('GeminiLiveClient session options', () => {
  beforeEach(() => {
    sent = []
    vi.stubGlobal('WebSocket', FakeWebSocket)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('sends temperature 0', async () => {
    const client = new GeminiLiveClient('tok', 'gemini-3.8-live')
    await client.connect()
    await client.updateSession({ temperature: 0 })

    expect(sent.at(-1)?.setup?.generationConfig?.temperature).toBe(0)
  })

  it('turns provider options off again', async () => {
    const client = new GeminiLiveClient('tok', 'gemini-3.8-live')
    await client.connect()
    await client.updateSession({
      providerOptions: {
        googleGrounding: true,
        proactiveAudio: true,
        enableAffectiveDialog: true,
      },
    })
    await client.updateSession({
      providerOptions: {
        googleGrounding: false,
        proactiveAudio: false,
        enableAffectiveDialog: false,
      },
    })

    const setup = sent.at(-1)?.setup
    expect(setup?.tools).toEqual([{ functionDeclarations: [] }])
    expect(setup?.proactivity).toEqual({ proactiveAudio: false })
    expect(setup?.generationConfig?.enableAffectiveDialog).toBe(false)
  })

  it('keeps an option that the change does not have', async () => {
    const client = new GeminiLiveClient('tok', 'gemini-3.8-live')
    await client.connect()
    await client.updateSession({
      temperature: 0,
      providerOptions: { proactiveAudio: true },
    })
    await client.updateSession({ instructions: 'Be brief.' })

    const setup = sent.at(-1)?.setup
    expect(setup?.generationConfig?.temperature).toBe(0)
    expect(setup?.proactivity).toEqual({ proactiveAudio: true })
  })
})
