import { describe, expect, it } from 'vitest'
import { resolveDebugOption } from '@tanstack/ai/adapter-internals'
import { CloudflareTextAdapter } from '../src/adapters/text'
import type { ModelMessage } from '@tanstack/ai'
import type { CloudflareTextModel } from '../src/utils/models'

const logger = resolveDebugOption(false)

const messages: Array<ModelMessage> = [
  { role: 'user', content: 'Weather in Paris?' },
  {
    role: 'assistant',
    content: null,
    thinking: [
      { content: 'I need the weather. ' },
      { content: 'hidden', redacted: true },
      { content: 'I will call get_weather.' },
    ],
    toolCalls: [
      {
        id: 'call_1',
        type: 'function',
        function: { name: 'get_weather', arguments: '{}' },
      },
    ],
  },
  { role: 'tool', toolCallId: 'call_1', content: 'Sunny' },
  { role: 'assistant', content: 'It is sunny.' },
  { role: 'user', content: 'Thanks!' },
]

class Probe extends CloudflareTextAdapter<CloudflareTextModel> {
  assistantMessages() {
    return this.mapOptionsToRequest({
      threadId: 'thread-1',
      model: this.model,
      logger,
      messages,
    }).messages.filter((message) => message.role === 'assistant')
  }
}

const probe = (model: CloudflareTextModel) =>
  new Probe({ accountId: 'a', apiKey: 'k' }, model)

describe('Cloudflare thinking in the history', () => {
  it('goes back to a Workers AI model as reasoning', () => {
    const [step, answer] = probe('@cf/zai-org/glm-5.3').assistantMessages()
    expect(step).toMatchObject({
      content: '',
      reasoning: 'I need the weather. I will call get_weather.',
      tool_calls: [{ id: 'call_1' }],
    })
    expect(answer).toEqual({ role: 'assistant', content: 'It is sunny.' })
  })

  it('does not go to a third-party model behind AI Gateway', () => {
    const [step] = probe('openai/gpt-5.5').assistantMessages()
    expect(step).not.toHaveProperty('reasoning')
  })
})
