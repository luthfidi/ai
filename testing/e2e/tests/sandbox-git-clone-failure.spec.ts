import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { defineSandbox, defineWorkspace, gitSource } from '@tanstack/ai-sandbox'
import { localProcessSandbox } from '@tanstack/ai-sandbox-local-process'

/** The real `git` runs in a local-process sandbox. No network. */
test.describe('git in a sandbox', () => {
  let root = ''

  test.beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'e2e-sandbox-git-'))
  })

  test.afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  test('a failed clone fails the run, and the next run clones again', async () => {
    const repo = join(root, 'repo')
    const sandbox = defineSandbox({
      id: 'agent',
      provider: localProcessSandbox({ baseDir: join(root, 'sandboxes') }),
      workspace: defineWorkspace({ source: gitSource({ url: repo }) }),
    })

    // The repo does not exist yet, like a private repo with a wrong token.
    await expect(
      sandbox.ensure({ threadId: root, runId: 'run-1' }),
    ).rejects.toThrow('git clone failed (exit 128)')

    const git = (...args: Array<string>) =>
      execFileSync('git', [
        ...['-C', repo, '-c', 'user.name=e2e', '-c', 'user.email=e2e@test.dev'],
        ...args,
      ])
    await mkdir(repo)
    await writeFile(join(repo, 'README.md'), 'hello')
    git('init', '-q')
    git('add', '.')
    git('commit', '-q', '-m', 'first')

    const handle = await sandbox.ensure({ threadId: root, runId: 'run-2' })
    expect(await handle.fs.read('/workspace/README.md')).toBe('hello')
    // Without a remote, git has no place to push to.
    await handle.process.exec('git remote remove origin')
    await expect(handle.git.push()).rejects.toThrow('git push failed')
    await handle.destroy()
  })
})
