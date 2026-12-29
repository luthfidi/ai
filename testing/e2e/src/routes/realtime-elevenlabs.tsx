import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { elevenlabsRealtime } from '@tanstack/ai-elevenlabs'
import { useRealtimeChat } from '@tanstack/ai-react'

/**
 * `elevenlabsRealtime()` with the real `@elevenlabs/client` SDK. The token has
 * the config that `elevenlabsRealtimeToken({ overrides })` makes. The spec
 * answers the WebSocket, so no request goes to ElevenLabs.
 */
function RealtimeElevenlabsPage() {
  const [hydrated, setHydrated] = useState(false)
  const [adapter] = useState(() => elevenlabsRealtime())
  const { status, mode, connect, startListening, stopListening } =
    useRealtimeChat({
      adapter,
      getToken: async () => ({
        provider: 'elevenlabs',
        token: 'wss://elevenlabs.invalid/session',
        expiresAt: Date.now() + 3_600_000,
        config: {
          voice: 'voice_e2e',
          instructions: 'Talk like a pirate.',
          providerOptions: { agentId: 'agent_e2e', firstMessage: 'Ahoy!' },
        },
      }),
    })

  useEffect(() => {
    setHydrated(true)
  }, [])

  return (
    <div>
      <div data-testid="status">{status}</div>
      <div data-testid="mode">{mode}</div>
      <button
        data-testid="connect-button"
        type="button"
        disabled={!hydrated}
        onClick={() => void connect()}
      >
        Connect
      </button>
      <button data-testid="start-button" type="button" onClick={startListening}>
        Start listening
      </button>
      <button data-testid="stop-button" type="button" onClick={stopListening}>
        Stop listening
      </button>
    </div>
  )
}

export const Route = createFileRoute('/realtime-elevenlabs')({
  component: RealtimeElevenlabsPage,
})
