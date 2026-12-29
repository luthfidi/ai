import { test, expect } from '@playwright/test'
import { realtimeToken } from '@tanstack/ai'
import { grokRealtimeToken } from '@tanstack/ai-grok'

/**
 * The Grok token adapter has a fixed URL and uses the global `fetch`, so this
 * spec replaces it. The response is the example of the xAI docs:
 * https://docs.x.ai/developers/rest-api-reference/inference/voice
 */
test('grok: realtimeToken() returns the client secret of xAI', async () => {
  const originalFetch = globalThis.fetch
  const originalKey = process.env['XAI_API_KEY']
  const requests: Array<string> = []
  process.env['XAI_API_KEY'] = 'xai-e2e'
  globalThis.fetch = async (input) => {
    requests.push(String(input))
    return Response.json({
      value: 'xai-realtime-client-secret-abc123',
      expires_at: 1750000000,
    })
  }
  try {
    const token = await realtimeToken({
      adapter: grokRealtimeToken({ model: 'grok-voice-latest' }),
    })

    expect(requests).toEqual(['https://api.x.ai/v1/realtime/client_secrets'])
    expect(token).toEqual({
      provider: 'grok',
      token: 'xai-realtime-client-secret-abc123',
      expiresAt: 1750000000 * 1000,
      config: { model: 'grok-voice-latest' },
    })
  } finally {
    globalThis.fetch = originalFetch
    if (originalKey === undefined) delete process.env['XAI_API_KEY']
    else process.env['XAI_API_KEY'] = originalKey
  }
})
