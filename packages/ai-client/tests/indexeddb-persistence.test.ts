import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { indexedDBPersistence } from '../src/storage-adapters'

/**
 * One database in memory. As in a browser, a store can be added only while the
 * version goes up, and a transaction on a missing store throws.
 */
function memoryIndexedDB() {
  let version = 0
  const stores = new Map<string, Map<string, unknown>>()

  const transaction = (name: string) => {
    const store = stores.get(name)
    if (!store) throw new DOMException('No such store.', 'NotFoundError')
    const tx = { oncomplete: () => {}, objectStore: () => objectStore }
    const run = (result?: unknown) => {
      const request = { result, onsuccess: () => {} }
      queueMicrotask(() => {
        request.onsuccess()
        tx.oncomplete()
      })
      return request
    }
    const objectStore = {
      get: (key: string) => run(store.get(key)),
      put: (value: unknown, key: string) => run(void store.set(key, value)),
    }
    return tx
  }

  return {
    open(_name: string, wanted = Math.max(version, 1)) {
      const request = {
        result: {
          version: wanted,
          objectStoreNames: { contains: (name: string) => stores.has(name) },
          createObjectStore: (name: string) => stores.set(name, new Map()),
          close: () => {},
          transaction,
        },
        onupgradeneeded: () => {},
        onsuccess: () => {},
      }
      queueMicrotask(() => {
        if (wanted > version) {
          version = wanted
          request.onupgradeneeded()
        }
        request.onsuccess()
      })
      return request
    },
  }
}

describe('indexedDBPersistence', () => {
  beforeEach(() => vi.stubGlobal('indexedDB', memoryIndexedDB()))
  afterEach(() => vi.unstubAllGlobals())

  it('saves to a second object store of the same database', async () => {
    const support = indexedDBPersistence({ objectStoreName: 'support' })
    const sales = indexedDBPersistence({ objectStoreName: 'sales' })
    const supportState = { messages: [] }
    const salesState = { messages: [] }

    await support.setItem('thread', supportState)
    await sales.setItem('thread', salesState)

    expect(await support.getItem('thread')).toBe(supportState)
    expect(await sales.getItem('thread')).toBe(salesState)
  })
})
