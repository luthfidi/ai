import { describe, expect, it } from 'vitest'
import Docker from 'dockerode'
import { DockerHandle } from '../src/handle'
import type { SandboxFs } from '@tanstack/ai-sandbox'

function failingHandle(): DockerHandle {
  const docker = new Docker()
  const handle: DockerHandle = new DockerHandle({
    docker,
    container: docker.getContainer('test'),
    workdir: '/workspace',
    forkFactory: () => Promise.resolve(handle),
    removeOnDestroy: false,
  })
  Object.defineProperty(handle, 'exec', {
    value: async () => ({
      exitCode: 1,
      stdout: '',
      stderr: 'Permission denied\n',
    }),
  })
  return handle
}

describe('DockerHandle.fs', () => {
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
