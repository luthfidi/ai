import { spawnSync } from 'node:child_process'
import { expect, test } from '@playwright/test'

// The three SDKs run for real against a stand-in control plane. It answers
// each lookup with `status` and records every other request.
const CREATE_PROVIDER = {
  daytona: `
    const { daytonaSandbox } = await import('./packages/ai-sandbox-daytona/dist/esm/index.js')
    const provider = daytonaSandbox({ apiKey: 'unused-test-key', apiUrl: base })
  `,
  sprites: `
    const { spritesSandbox } = await import('./packages/ai-sandbox-sprites/dist/esm/index.js')
    const provider = spritesSandbox({ apiKey: 'unused-test-key', apiUrl: base })
  `,
  vercel: `
    const realFetch = globalThis.fetch
    globalThis.fetch = (url, init) => {
      const { pathname, search } = new URL(url)
      return realFetch(base + pathname + search, init)
    }
    const { vercelSandbox } = await import('./packages/ai-sandbox-vercel/dist/esm/index.js')
    const provider = vercelSandbox({ token: 'unused-test-token', teamId: 'team_1', projectId: 'prj_1' })
  `,
}

for (const [name, createProvider] of Object.entries(CREATE_PROVIDER)) {
  test(`${name} keeps the sandbox of a thread when the lookup is refused`, () => {
    const result = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '--eval',
        `
          import assert from 'node:assert/strict'
          import { createServer } from 'node:http'
          import { defineSandbox } from './packages/ai-sandbox/dist/esm/index.js'

          let status = 403
          const writes = []
          const server = createServer((request, response) => {
            if (request.method !== 'GET') writes.push(request.method + ' ' + request.url)
            response.writeHead(request.method === 'GET' ? status : 400, { 'content-type': 'application/json' })
            response.end('{"message":"stand-in control plane"}')
          })
          await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
          const base = 'http://127.0.0.1:' + server.address().port
          ${createProvider}

          const sandbox = defineSandbox({ id: 'agent', provider, lifecycle: { snapshot: 'none' } })
          const ctx = { threadId: 'thread-1', runId: 'run-2' }
          const record = {
            key: sandbox.key(ctx),
            provider: provider.name,
            providerSandboxId: 'sbx-live',
            threadId: 'thread-1',
            updatedAt: Date.now(),
          }
          const store = { get: async () => record, upsert: async () => {}, delete: async () => {} }

          // The sandbox can still be alive: do not create a second one.
          await assert.rejects(sandbox.ensure({ ...ctx, store }))
          assert.deepEqual(writes, [])

          // A sandbox that is really gone still gets a replacement.
          status = 404
          assert.equal(await provider.resume({ id: 'sbx-live' }), null)
          await assert.rejects(sandbox.ensure({ ...ctx, store }))
          assert.notDeepEqual(writes, [])
          server.close()
          server.closeAllConnections()
          console.log('no duplicate sandbox')
        `,
      ],
      {
        cwd: new URL('../../../', import.meta.url),
        encoding: 'utf8',
        timeout: 20_000,
      },
    )

    expect(result.error).toBeUndefined()
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('no duplicate sandbox')
  })
}
