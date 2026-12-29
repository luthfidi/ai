import { test, expect } from './fixtures'

/**
 * `elevenlabsRealtime()` in a real browser, with the real SDK and the fake
 * microphone of Chromium, which beeps. The spec plays the ElevenLabs server.
 */
test.use({
  permissions: ['microphone'],
  launchOptions: {
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  },
})

test('elevenlabs realtime sends the overrides and mutes the microphone', async ({
  page,
}) => {
  let initiation: Record<string, unknown> | undefined
  let loudChunks = 0
  await page.routeWebSocket(/elevenlabs\.invalid/, (socket) => {
    socket.onMessage((data) => {
      const message = JSON.parse(String(data))
      if (message.type === 'conversation_initiation_client_data') {
        initiation = message
        socket.send(
          JSON.stringify({
            type: 'conversation_initiation_metadata',
            conversation_initiation_metadata_event: {
              conversation_id: 'conv_e2e',
              agent_output_audio_format: 'pcm_16000',
              user_input_audio_format: 'pcm_16000',
            },
          }),
        )
      }
      if (message.user_audio_chunk) {
        const samples = Buffer.from(message.user_audio_chunk, 'base64')
        if (samples.some((byte) => byte !== 0)) loudChunks++
      }
    })
  })

  await page.goto('/realtime-elevenlabs')
  await page.getByTestId('connect-button').click()
  await expect(page.getByTestId('status')).toHaveText('connected')
  expect(initiation?.conversation_config_override).toMatchObject({
    agent: {
      prompt: { prompt: 'Talk like a pirate.' },
      first_message: 'Ahoy!',
    },
    tts: { voice_id: 'voice_e2e' },
  })

  await expect.poll(() => loudChunks).toBeGreaterThan(0)
  await page.getByTestId('stop-button').click()
  await expect(page.getByTestId('mode')).toHaveText('idle')
  // Let the audio from before the click arrive. The fake microphone beeps one
  // time each second, so two seconds of silence show that it is muted.
  await page.waitForTimeout(300)
  loudChunks = 0
  await page.waitForTimeout(2000)
  expect(loudChunks).toBe(0)

  await page.getByTestId('start-button').click()
  await expect.poll(() => loudChunks).toBeGreaterThan(0)
})
