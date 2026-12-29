import type { FalModelImageSize, FalModelImageSizeInput } from '../model-meta'

export function mapSizeToFalFormat<TModel extends string>(
  size: FalModelImageSize<TModel> | undefined,
  model = '',
): FalModelImageSizeInput<TModel> | undefined {
  if (!size) return undefined

  // "16:9_4K"     → { aspect_ratio, resolution }
  // "auto_4K"     → { aspect_ratio, resolution }, or { image_size } for Seedream
  // "16:9"        → { aspect_ratio }
  // "4K"          → { resolution }    (no colon, no underscore, model has `resolution`)
  // "square_hd"   → { image_size }    (no colon, no resolution field on model)
  if (typeof size === 'string') {
    if (size.includes('_')) {
      const [first, second] = size.split('_')
      const isAutoRatio = first === 'auto' && !model.includes('seedream')
      if (first && (first.includes(':') || isAutoRatio)) {
        return {
          aspect_ratio: first,
          resolution: second,
        } as FalModelImageSizeInput<TModel>
      }
    } else if (size.includes(':')) {
      return { aspect_ratio: size } as FalModelImageSizeInput<TModel>
    }
  }

  return {
    image_size: size,
  } as FalModelImageSizeInput<TModel>
}
