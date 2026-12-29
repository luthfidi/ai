import type { DebugOption, VADConfig } from '@tanstack/ai'
import type { GrokRealtimeModel } from '../model-meta'

/**
 * Grok realtime voice options (Voice Agent API).
 * https://docs.x.ai/developers/model-capabilities/audio/voice-agent
 */
export type GrokRealtimeVoice = 'eve' | 'ara' | 'rex' | 'sal' | 'leo'

/**
 * Grok semantic VAD configuration.
 */
export interface GrokSemanticVADConfig {
  type: 'semantic_vad'
  /** Eagerness level for turn detection */
  eagerness?: 'low' | 'medium' | 'high'
}

/**
 * Grok server VAD configuration.
 */
export interface GrokServerVADConfig extends VADConfig {
  type: 'server_vad'
}

/**
 * Grok turn detection configuration.
 */
export type GrokTurnDetection =
  | GrokSemanticVADConfig
  | GrokServerVADConfig
  | null

/**
 * Options for the Grok realtime token adapter.
 */
export interface GrokRealtimeTokenOptions {
  /** Model to use (default: 'grok-voice-think-fast-2.0'). */
  model?: GrokRealtimeModel
  /**
   * Enable debug logging for token creation.
   *
   * - `true`: log all categories via the default `ConsoleLogger`
   * - `false`: silence everything including errors
   * - `DebugConfig`: per-category toggles plus an optional custom `logger`
   * - omitted: only the `errors` category is active (default behaviour)
   */
  debug?: DebugOption
}

/**
 * Options for the Grok realtime client adapter.
 */
export interface GrokRealtimeOptions {
  /** Connection mode (default: 'webrtc' in browser). */
  connectionMode?: 'webrtc' | 'websocket'
  /**
   * Enable debug logging for this adapter.
   *
   * - `true`: log all categories via the default `ConsoleLogger`
   * - `false`: silence everything including errors
   * - `DebugConfig`: per-category toggles plus an optional custom `logger`
   * - omitted: only the `errors` category is active (default behaviour)
   */
  debug?: DebugOption
}

/**
 * Response of the `/v1/realtime/client_secrets` endpoint. The xAI docs show
 * only `value` and `expires_at`.
 */
export interface GrokRealtimeSessionResponse {
  value: string
  /** Unix timestamp in seconds. */
  expires_at: number
  /** The nested form of OpenAI's older sessions endpoint. */
  client_secret?: {
    value: string
    expires_at: number
  }
  model?: string
}
