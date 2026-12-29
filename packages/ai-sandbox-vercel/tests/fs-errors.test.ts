import { describe, expect, it } from 'vitest'
import { VercelHandle } from '../src/handle'
import type { Sandbox } from '@vercel/sandbox'
import type { SandboxFs } from '@tanstack/ai-sandbox'

function failingHandle(): VercelHandle {
  const sandbox = {
    name: 'sbx-1',
    runCommand: async () => ({
      exitCode: 1,
      output: async (stream: 'stdout' | 'stderr') =>
        stream === 'stderr' ? 'Permission denied\n' : '',
    }),
  } as unknown as Sandbox
  return new VercelHandle({ sandbox, workdir: '/vercel/sandbox', ports: [] })
}

describe('VercelHandle.fs', () => {
  it.each([
    ['mkdir', (fs: SandboxFs) => fs.mkdir('dir')],
    ['remove', (fs: SandboxFs) => fs.remove('file.txt')],
    ['rename', (fs: SandboxFs) => fs.rename('a.txt', 'b.txt')],
  ])('%s rejects when the command fails', async (name, run) => {
    await expect(run(failingHandle().fs)).rejects.toThrow(
      `${name} failed: Permission denied`,
    )
  })
})
