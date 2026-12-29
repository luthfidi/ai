import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateCatalog, skillDirectory } from '@tanstack/ai-skills/node'
import { expect, test } from './fixtures'

// The skill source reads files on the Node host. No provider call is made.
test('a skill file with a lowercase name is in the catalog', async () => {
  const root = await mkdtemp(join(tmpdir(), 'e2e-skill-file-name-'))
  try {
    await mkdir(join(root, 'invoices'))
    await writeFile(
      join(root, 'invoices', 'skill.md'),
      '---\nname: invoices\ndescription: Add up invoices\n---\n\nUse a table.\n',
    )

    const source = skillDirectory(root)
    expect(await source.list()).toMatchObject([{ name: 'invoices' }])
    expect(await source.load('invoices')).toContain('Use a table.')
    expect((await generateCatalog(root)).skills).toMatchObject([
      { name: 'invoices' },
    ])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
