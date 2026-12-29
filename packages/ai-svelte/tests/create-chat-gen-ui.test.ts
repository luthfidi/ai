import { describe, expect, it } from 'vitest'
import { createGenUiChat } from '../../ai-client/tests/test-utils'
import { createChat } from '../src/create-chat.svelte'

describe('createChat genUi', () => {
  it('sends the activity messages that a GenUI adapter asks for', async () => {
    const { options, sentIds } = createGenUiChat()
    const chat = createChat(options)
    await chat.sendMessage('Change the form')

    expect(sentIds()).toContain('surface-1')
    expect(sentIds()).not.toContain('other-1')
  })
})
