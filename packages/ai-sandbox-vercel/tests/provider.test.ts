import { APIError, Sandbox } from '@vercel/sandbox'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { vercelSandbox } from '../src/index'

const apiError = (status: number) =>
  new APIError(new Response(null, { status }), { message: `HTTP ${status}` })

const failGetWith = (error: unknown) =>
  vi.spyOn(Sandbox, 'get').mockRejectedValue(error)

afterEach(() => {
  vi.restoreAllMocks()
})

describe('vercelSandbox resume', () => {
  it.each([404, 410])(
    'returns null when the sandbox is gone (%i)',
    async (status) => {
      failGetWith(apiError(status))

      await expect(
        vercelSandbox().resume({ id: 'missing' }),
      ).resolves.toBeNull()
    },
  )

  it.each([apiError(403), apiError(503), new TypeError('fetch failed')])(
    'rejects when the lookup fails ($message)',
    async (error) => {
      failGetWith(error)

      await expect(vercelSandbox().resume({ id: 'live' })).rejects.toBe(error)
    },
  )
})

describe('vercelSandbox destroy', () => {
  it('resolves when the sandbox is already gone', async () => {
    failGetWith(apiError(404))

    await expect(
      vercelSandbox().destroy({ id: 'missing' }),
    ).resolves.toBeUndefined()
  })

  it('rejects when the stop fails, because the sandbox still runs', async () => {
    const error = apiError(503)
    const sandbox = Object.create(Sandbox.prototype) as Sandbox
    vi.spyOn(sandbox, 'stop').mockRejectedValue(error)
    vi.spyOn(Sandbox, 'get').mockResolvedValue(sandbox)

    await expect(vercelSandbox().destroy({ id: 'live' })).rejects.toBe(error)
  })
})
