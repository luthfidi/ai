import { BaseTranscriptionAdapter } from '@tanstack/ai/adapters'
import {
  createAdapterFalClient,
  dataUrlToBlob,
  generateId as utilGenerateId,
} from '../utils/client'
import { buildFalUsage, takeBillableUnits } from '../utils/billing'
import type { Result } from '@fal-ai/client'
import type {
  TranscriptionOptions,
  TranscriptionResult,
  TranscriptionSegment,
  TranscriptionWord,
} from '@tanstack/ai'
import type { FalAdapterConfig } from '../utils/client'
import type { FalClient } from '../client/index'
import type { FalModel, FalModelInput, FalModelOutput } from '../model-meta'

/**
 * Provider options for transcription, excluding fields TanStack AI handles.
 */
export type FalTranscriptionProviderOptions<TModel extends string> = Omit<
  FalModelInput<TModel>,
  'audio_url'
>

interface FalChunk {
  text: string
  timestamp?: [number, number] | null
  speaker?: string
}

/** A word of the ElevenLabs Scribe, Kotoba and MAI models. */
interface FalWord {
  text: string
  type?: string
  start?: number | null
  end?: number | null
}

/** A segment of the MAI models. */
interface FalSegment {
  text: string
  start?: number | null
  end?: number | null
  speaker?: number | null
  confidence?: number | null
  words?: Array<FalWord> | null
}

function hasTimes<T extends { start?: number | null; end?: number | null }>(
  item: T,
): item is T & { start: number; end: number } {
  return typeof item.start === 'number' && typeof item.end === 'number'
}

/**
 * fal.ai transcription (speech-to-text) adapter.
 *
 * Supports fal.ai STT models like whisper, wizper, etc.
 *
 * @example
 * ```typescript
 * const adapter = falTranscription('fal-ai/whisper')
 * const result = await generateTranscription({
 *   adapter,
 *   audio: 'https://example.com/audio.mp3',
 *   language: 'en',
 * })
 * ```
 */
export class FalTranscriptionAdapter<
  TModel extends FalModel,
> extends BaseTranscriptionAdapter<
  TModel,
  FalTranscriptionProviderOptions<TModel>
> {
  readonly name = 'fal' as const
  private readonly client: FalClient

  constructor(
    model: TModel,
    config?: FalAdapterConfig<FalTranscriptionProviderOptions<TModel>>,
  ) {
    super(model, { defaultModelOptions: config?.defaultModelOptions })
    this.client = createAdapterFalClient(config)
  }

  async transcribe(
    options: TranscriptionOptions<FalTranscriptionProviderOptions<TModel>>,
  ): Promise<TranscriptionResult> {
    const { logger } = options
    logger.request(
      `activity=generateTranscription provider=fal model=${this.model}`,
      {
        provider: 'fal',
        model: this.model,
      },
    )
    let requestId: string | undefined
    try {
      const input = this.buildInput(options)
      // Pass the abortSignal per request, not in the client config.
      const result = await this.client.subscribe(this.model, {
        input,
        ...(options.abortSignal ? { abortSignal: options.abortSignal } : {}),
        onEnqueue: (id) => {
          requestId = id
        },
      })
      return this.transformResponse(result)
    } catch (error) {
      // The SDK stops waiting on abort but leaves the queued job running.
      // Cancel it so it stops billing.
      if (requestId && options.abortSignal?.aborted) {
        this.client.queue.cancel(this.model, { requestId }).catch(() => {})
      }
      logger.errors('fal.generateTranscription fatal', {
        error,
        source: 'fal.generateTranscription',
      })
      throw error
    }
  }

  private buildInput(
    options: TranscriptionOptions<FalTranscriptionProviderOptions<TModel>>,
  ): FalModelInput<TModel> {
    // The fal client auto-uploads Blob/File inputs via storage.upload, but
    // passes strings through unchanged — so a `data:` URL would reach fal's
    // API and get rejected with a 422 "Unsupported data URL". Decode data
    // URLs to a Blob up front so the auto-upload path handles them.
    let audioInput: string | Blob | File
    if (options.audio instanceof ArrayBuffer) {
      audioInput = new Blob([options.audio])
    } else if (typeof options.audio === 'string') {
      audioInput = dataUrlToBlob(options.audio) ?? options.audio
    } else {
      audioInput = options.audio
    }

    // The ElevenLabs models on fal call this input `language_code`.
    const languageKey = this.model.startsWith('fal-ai/elevenlabs/')
      ? 'language_code'
      : 'language'

    const input = {
      ...options.modelOptions,
      audio_url: audioInput,
      ...(options.language ? { [languageKey]: options.language } : {}),
      ...(options.prompt ? { prompt: options.prompt } : {}),
    } as FalModelInput<TModel>
    return input
  }

  protected override generateId(): string {
    return utilGenerateId(this.name)
  }

  private transformResponse(
    response: Result<FalModelOutput<TModel>>,
  ): TranscriptionResult {
    const data = response.data as Record<string, unknown>

    const transcript = typeof data.text === 'string' ? data.text : data.output
    const text = typeof transcript === 'string' ? transcript : ''

    // Map fal chunks to TanStack segments. fal whisper can return
    // `timestamp: null` on some chunks (e.g. when word-level timing is
    // disabled), and the runtime payload is not actually constrained to a
    // 2-tuple — treat it as unknown and validate before indexing.
    let segments: Array<TranscriptionSegment> | undefined
    const chunks = data.chunks as Array<FalChunk> | undefined
    if (chunks && Array.isArray(chunks)) {
      segments = chunks.flatMap((chunk, index) => {
        const ts = chunk.timestamp as unknown
        if (
          !Array.isArray(ts) ||
          ts.length < 2 ||
          typeof ts[0] !== 'number' ||
          typeof ts[1] !== 'number'
        ) {
          return []
        }
        return [
          {
            id: index,
            start: ts[0],
            end: ts[1],
            text: chunk.text,
            ...(chunk.speaker ? { speaker: chunk.speaker } : {}),
          },
        ]
      })
    }

    const falSegments = Array.isArray(data.segments)
      ? (data.segments as Array<FalSegment>)
      : []
    if (falSegments.length > 0) {
      segments = falSegments.filter(hasTimes).map((segment, index) => ({
        id: index,
        start: segment.start,
        end: segment.end,
        text: segment.text,
        ...(typeof segment.speaker === 'number'
          ? { speaker: String(segment.speaker) }
          : {}),
        ...(typeof segment.confidence === 'number'
          ? { confidence: segment.confidence }
          : {}),
      }))
    }

    const falWords = Array.isArray(data.words)
      ? (data.words as Array<FalWord>)
      : falSegments.flatMap((segment) => segment.words ?? [])
    const words: Array<TranscriptionWord> = falWords
      .filter(hasTimes)
      .filter((word) => word.type !== 'spacing')
      .map(({ text: word, start, end }) => ({ word, start, end }))

    // Extract language from response
    const language =
      (data.language as string) ||
      (data.language_code as string) ||
      (data.inferred_languages as Array<string> | undefined)?.[0] ||
      (data.languages as Array<string> | undefined)?.[0]

    const usage = buildFalUsage(takeBillableUnits(response.requestId))

    return {
      id: response.requestId || this.generateId(),
      model: this.model,
      text,
      ...(language !== undefined ? { language } : {}),
      ...(typeof data.duration === 'number' ? { duration: data.duration } : {}),
      ...(segments !== undefined ? { segments } : {}),
      ...(words.length > 0 ? { words } : {}),
      ...(usage ? { usage } : {}),
    }
  }
}

export function falTranscription<TModel extends FalModel>(
  model: TModel,
  config?: FalAdapterConfig<FalTranscriptionProviderOptions<TModel>>,
): FalTranscriptionAdapter<TModel> {
  return new FalTranscriptionAdapter(model, config)
}
