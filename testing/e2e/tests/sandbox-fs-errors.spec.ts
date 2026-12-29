import { spawnSync } from 'node:child_process'
import { expect, test } from '@playwright/test'

// Runs the built packages against a fake client that starts a real local
// shell, so no sandbox service is called.
test('sandbox file calls reject when the command fails', () => {
  const result = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '--eval',
      `
        import assert from 'node:assert/strict'
        import { spawnSync } from 'node:child_process'
        import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
        import { tmpdir } from 'node:os'
        import { join } from 'node:path'
        import { PassThrough } from 'node:stream'
        import { DockerHandle } from './packages/ai-sandbox-docker/dist/esm/index.js'
        import { VercelHandle } from './packages/ai-sandbox-vercel/dist/esm/index.js'

        const workdir = mkdtempSync(join(tmpdir(), 'e2e-sandbox-fs-'))
        writeFileSync(join(workdir, 'a-file'), 'x')
        const sh = (command) =>
          spawnSync('sh', ['-c', command], { cwd: workdir, encoding: 'utf8' })

        const vercel = new VercelHandle({
          workdir,
          ports: [],
          sandbox: {
            name: 'e2e',
            runCommand: async ({ args }) => {
              const run = sh(args[1])
              return { exitCode: run.status, output: async (name) => run[name] }
            },
          },
        })
        const docker = new DockerHandle({
          workdir,
          removeOnDestroy: false,
          forkFactory: () => Promise.reject(new Error('not used')),
          docker: {
            modem: {
              demuxStream: ({ run }, stdout, stderr) => {
                stdout.write(Buffer.from(run.stdout))
                stderr.write(Buffer.from(run.stderr))
              },
            },
          },
          container: {
            id: 'e2e',
            exec: async ({ Cmd }) => {
              const run = sh(Cmd[2])
              return {
                start: async () => {
                  const stream = new PassThrough()
                  stream.run = run
                  setImmediate(() => stream.end().resume())
                  return stream
                },
                inspect: async () => ({ ExitCode: run.status }),
              }
            },
          },
        })

        try {
          for (const { fs } of [docker, vercel]) {
            await assert.rejects(fs.rename('missing', 'moved'), /rename failed/)
            await assert.rejects(fs.mkdir('a-file/sub'), /mkdir failed/)
            await fs.mkdir('dir/sub')
            await fs.rename('dir/sub', 'moved')
            assert.equal(await fs.exists('moved'), true)
            await fs.remove('moved')
            await fs.remove('missing')
            assert.equal(await fs.exists('moved'), false)
          }
          console.log('failed file calls rejected')
        } finally {
          rmSync(workdir, { recursive: true, force: true })
        }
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
  expect(result.stdout).toContain('failed file calls rejected')
})
