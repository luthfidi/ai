/**
 * OpenAI Image Generation Provider Options
 *
 * These are provider-specific options for OpenAI image generation.
 * Common options like prompt, numberOfImages, and size are handled
 * in the base ImageGenerationOptions.
 */

import { OPENAI_IMAGE_MODELS } from '../model-meta'

/**
 * Quality options for the gpt-image models
 */
export type GptImageQuality = 'high' | 'medium' | 'low' | 'auto'

/**
 * Quality options for the gpt-image-2.6 and gpt-image-2.5 flare and sunburst
 * models
 */
export type GptImage25Quality = GptImageQuality | 'xhigh' | 'max'

/**
 * Output format options for the gpt-image models
 */
export type GptImageOutputFormat = 'png' | 'jpeg' | 'webp'

/**
 * Background options for the gpt-image models
 */
export type GptImageBackground = 'transparent' | 'opaque' | 'auto'

/**
 * Moderation level for the gpt-image models
 */
export type GptImageModeration = 'low' | 'auto'

/**
 * Sizes for the gpt-image models: `auto` or `WIDTHxHEIGHT`. OpenAI recommends
 * `1024x1024`, `1536x1024`, and `1024x1536`. See {@link validateImageSize} for
 * the limits of a custom size.
 */
export type GptImageSize = 'auto' | `${number}x${number}`

/**
 * Base provider options shared across all OpenAI image models
 */
export interface OpenAIImageBaseProviderOptions {
  /**
   * A unique identifier representing your end-user.
   * Can help OpenAI to monitor and detect abuse.
   */
  user?: string
}

/**
 * Provider options for the gpt-image models
 * Field names match the OpenAI API for direct spreading
 */
export interface GptImageProviderOptions extends OpenAIImageBaseProviderOptions {
  /**
   * The quality of the image.
   * @default 'auto'
   */
  quality?: GptImageQuality

  /**
   * Background transparency setting.
   * When 'transparent', output format must be 'png' or 'webp'.
   * @default 'auto'
   */
  background?: GptImageBackground

  /**
   * Output image format.
   * @default 'png'
   */
  output_format?: GptImageOutputFormat

  /**
   * Compression level (0-100%) for webp/jpeg formats.
   * @default 100
   */
  output_compression?: number

  /**
   * Content moderation level.
   * @default 'auto'
   */
  moderation?: GptImageModeration

  /**
   * Number of partial images to generate during streaming (0-3).
   * Only used when stream: true.
   * @default 0
   */
  partial_images?: number
}

/**
 * Provider options for the gpt-image-2.6 and gpt-image-2.5 flare and sunburst
 * models.
 * Same as GptImageProviderOptions, plus the `xhigh` and `max` quality levels.
 */
export interface GptImage25ProviderOptions extends Omit<
  GptImageProviderOptions,
  'quality'
> {
  /**
   * The quality of the image.
   * @default 'auto'
   */
  quality?: GptImage25Quality
}

/**
 * Union of all OpenAI image provider options
 */
export type OpenAIImageProviderOptions =
  | GptImage25ProviderOptions
  | GptImageProviderOptions

/**
 * Type-only map from model name to its specific provider options.
 * Used by the core AI types to narrow providerOptions based on the selected model.
 */
export type OpenAIImageModelProviderOptionsByName = {
  'gpt-image-2.6-flare': GptImage25ProviderOptions
  'gpt-image-2.6-sunburst': GptImage25ProviderOptions
  'gpt-image-2.5-flare': GptImage25ProviderOptions
  'gpt-image-2.5-sunburst': GptImage25ProviderOptions
  'gpt-image-2': GptImageProviderOptions
}

/**
 * Type-only map from model name to its supported sizes.
 */
export type OpenAIImageModelSizeByName = {
  'gpt-image-2.6-flare': GptImageSize
  'gpt-image-2.6-sunburst': GptImageSize
  'gpt-image-2.5-flare': GptImageSize
  'gpt-image-2.5-sunburst': GptImageSize
  'gpt-image-2': GptImageSize
}

/**
 * Per-model prompt input modalities. Every gpt-image model supports
 * `images.edit()`, so each accepts image parts in the prompt.
 */
export type OpenAIImageModelInputModalitiesByName = {
  'gpt-image-2.6-flare': readonly ['image']
  'gpt-image-2.6-sunburst': readonly ['image']
  'gpt-image-2.5-flare': readonly ['image']
  'gpt-image-2.5-sunburst': readonly ['image']
  'gpt-image-2': readonly ['image']
}

/**
 * Internal options interface for validation
 */
interface ImageValidationOptions {
  prompt: string
  model: string
}

/**
 * The limits that OpenAI documents for a custom size. They are the same for
 * every gpt-image model in `OPENAI_IMAGE_MODELS`.
 */
function isGptImageSize(size: string): boolean {
  const match = /^(\d+)x(\d+)$/.exec(size)
  if (!match) return false
  const width = Number(match[1])
  const height = Number(match[2])
  const longEdge = Math.max(width, height)
  const pixels = width * height
  return (
    width % 16 === 0 &&
    height % 16 === 0 &&
    longEdge <= 3840 &&
    longEdge <= 3 * Math.min(width, height) &&
    pixels >= 655_360 &&
    pixels <= 8_294_400
  )
}

/**
 * Validates that the provided size is supported by the model.
 * Throws a descriptive error if the size is not supported.
 */
export function validateImageSize(
  model: string,
  size: string | undefined,
): void {
  if (!size || size === 'auto') return

  if (!OPENAI_IMAGE_MODELS.some((imageModel) => imageModel === model)) {
    throw new Error(`Unknown image model: ${model}`)
  }

  if (!isGptImageSize(size)) {
    throw new Error(
      `Size "${size}" is not supported by model "${model}". ` +
        `Use auto or WIDTHxHEIGHT, for example 1024x1024 or 3840x2160: both edges are multiples of 16 and at most 3840, ` +
        `the ratio is between 1:3 and 3:1, and the total is 655,360 to 8,294,400 pixels.`,
    )
  }
}

/**
 * Validates that the number of images is within bounds (1-10).
 */
export function validateNumberOfImages(
  numberOfImages: number | undefined,
): void {
  if (numberOfImages === undefined) return

  if (numberOfImages < 1 || numberOfImages > 10) {
    throw new Error(
      `Number of images must be between 1 and 10. Requested: ${numberOfImages}`,
    )
  }
}

export const validatePrompt = (options: ImageValidationOptions) => {
  if (options.prompt.length === 0) {
    throw new Error('Prompt cannot be empty.')
  }
  if (options.model === 'gpt-image-2' && options.prompt.length > 32000) {
    throw new Error(
      'For gpt-image-2, prompt length must be less than or equal to 32000 characters.',
    )
  }
}
