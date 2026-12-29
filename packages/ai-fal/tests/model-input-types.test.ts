import { describe, expectTypeOf, it } from 'vitest'
import type { FalModelInput, FalSpeechProviderOptions } from '../src/model-meta'

describe('FalModelInput', () => {
  it('lets *_url fields take a Blob for the client to upload', () => {
    expectTypeOf<FalModelInput<'fal-ai/whisper'>['audio_url']>().toEqualTypeOf<
      string | Blob
    >()
  })
})

describe('FalSpeechProviderOptions', () => {
  it('has `prompt` only when the model also takes `text`', () => {
    expectTypeOf<
      FalSpeechProviderOptions<'fal-ai/maya'>['prompt']
    >().toEqualTypeOf<string>()
    expectTypeOf<
      FalSpeechProviderOptions<'fal-ai/gemini-tts'>
    >().not.toHaveProperty('prompt')
  })
})
