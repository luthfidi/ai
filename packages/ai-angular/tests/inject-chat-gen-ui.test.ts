import { describe, expect, it } from 'vitest'
import { createGenUiChat } from '../../ai-client/tests/test-utils'
import { renderInjectChat } from './test-utils'

describe('injectChat genUi', () => {
  it('sends the activity messages that a GenUI adapter asks for', async () => {
    const { options, sentIds } = createGenUiChat()
    const { result } = renderInjectChat(options)

    await result.sendMessage('Change the form')

    expect(sentIds()).toContain('surface-1')
    expect(sentIds()).not.toContain('other-1')
  })
})
