import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { useRealtimeChat } from '@tanstack/ai-react'
import { expect, test } from './fixtures'

// The token request fails, so no provider is called.
test('React useRealtimeChat calls onStatusChange', async () => {
  const statuses: Array<string> = []
  let connect = async () => {}

  function VoiceChat() {
    const chat = useRealtimeChat({
      getToken: () => Promise.reject(new Error('no token')),
      adapter: {
        provider: 'test',
        connect: () => Promise.reject(new Error('not used')),
      },
      onStatusChange: (status) => statuses.push(status),
    })
    connect = chat.connect
    return null
  }
  renderToString(createElement(VoiceChat))
  await connect().catch(() => undefined)

  expect(statuses).toEqual(['connecting', 'error'])
})
