import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { expect, test } from './fixtures'

const dist = fileURLToPath(
  new URL('../../../packages/ai-client/dist/esm', import.meta.url),
)

// The page loads the built adapter alone, so the test uses only the IndexedDB
// of the browser. No app route and no model is needed.
test('indexedDBPersistence keeps two object stores in one database', async ({
  page,
}) => {
  await page.route('https://storage.test/**', async (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname === '/') {
      await route.fulfill({ contentType: 'text/html', body: '' })
      return
    }
    const body = await readFile(dist + pathname, 'utf8')
    await route.fulfill({ contentType: 'text/javascript', body })
  })
  await page.goto('https://storage.test/')

  const saved = await page.evaluate(async () => {
    const url = '/storage-adapters.js'
    const { indexedDBPersistence } = await import(url)
    const ids: Array<string> = []
    for (const objectStoreName of ['support', 'sales']) {
      await indexedDBPersistence({ objectStoreName }).setItem('thread', {
        messages: [{ id: objectStoreName, role: 'user', parts: [] }],
      })
    }
    for (const objectStoreName of ['support', 'sales']) {
      const state = await indexedDBPersistence({ objectStoreName }).getItem(
        'thread',
      )
      ids.push(state.messages[0].id)
    }
    return ids
  })

  expect(saved).toEqual(['support', 'sales'])
})
