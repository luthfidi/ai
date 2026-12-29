import { generateImage } from '@tanstack/ai'
import { createCloudflareImage } from '@tanstack/ai-cloudflare'
import { expect, test } from './fixtures'

// The FLUX.2 models of Workers AI take their inputs only as form data.
test('Cloudflare FLUX.2 gets the prompt and the size as form data', async () => {
  let sent: FormData | undefined
  const result = await generateImage({
    adapter: createCloudflareImage('@cf/black-forest-labs/flux-2-klein-4b', {
      accountId: 'account',
      apiKey: 'test-key',
      fetch: async (url, init) => {
        sent = await new Request(url, init).formData()
        return Response.json({ success: true, result: { image: 'QUJD' } })
      },
    }),
    threadId: 'cloudflare-flux-2',
    prompt: 'a cat',
    size: '512x256',
  })

  expect(Object.fromEntries(sent ?? [])).toEqual({
    prompt: 'a cat',
    width: '512',
    height: '256',
  })
  expect(result.images[0]?.b64Json).toBe('QUJD')
})
