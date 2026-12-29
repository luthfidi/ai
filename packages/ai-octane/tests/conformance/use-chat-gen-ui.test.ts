import { act } from '@octanejs/testing-library'
import { describe, expect, it } from 'vitest'
import { createGenUiChat } from '../../../ai-client/tests/test-utils'
import { renderUseChat } from './test-utils'

describe('useChat genUi', () => {
  it('sends the activity messages that a GenUI adapter asks for', async () => {
    const { options, sentIds } = createGenUiChat()
    const { result } = renderUseChat(options)

    await act(() => result.current.sendMessage('Change the form'))

    expect(sentIds()).toContain('surface-1')
    expect(sentIds()).not.toContain('other-1')
  })
})
