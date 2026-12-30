import type {
  ExecutionResult,
  IsolateConfig,
  IsolateContext,
  IsolateDriver,
  ToolBinding,
} from '@tanstack/ai-isolate'
import type {
  ExecuteRequest,
  ExecuteResponse,
  ToolCallRequest,
  ToolResultPayload,
  ToolSchema,
} from './types'

/**
 * Configuration for the Cloudflare Workers isolate driver
 */
export interface CloudflareIsolateDriverConfig {
  /**
   * URL of the deployed Cloudflare Worker
   * For local development, use: http://localhost:8787
   */
  workerUrl: string

  /**
   * Optional authorization header value
   * Useful for protecting your Worker endpoint
   */
  authorization?: string

  /**
   * Default execution timeout in ms (default: 30000)
   */
  timeout?: number

  /**
   * Maximum number of tool callback rounds (default: 10)
   * Prevents infinite loops
   */
  maxToolRounds?: number
}

/**
 * Convert tool bindings to schemas for the Worker
 */
function bindingsToSchemas(
  bindings: Record<string, ToolBinding>,
): Array<ToolSchema> {
  return Object.entries(bindings).map(([name, binding]) => ({
    name,
    description: binding.description,
    inputSchema: binding.inputSchema,
  }))
}

/**
 * Normalize errors from various sources
 */
function normalizeError(error: unknown): { name: string; message: string } {
  if (error instanceof Error) {
    return { name: error.name, message: error.message }
  }
  if (typeof error === 'object' && error !== null) {
    const e = error as Record<string, unknown>
    return {
      name: String(e.name || 'Error'),
      message: String(e.message || JSON.stringify(error)),
    }
  }
  return { name: 'Error', message: String(error) }
}

/**
 * Rejects when `signal` aborts before `promise` settles. A tool that already
 * runs goes on, but nobody waits for it.
 */
function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(signal.reason)
    if (signal.aborted) onAbort()
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(resolve, reject)
  })
}

/**
 * IsolateContext implementation using Cloudflare Workers
 */
class CloudflareIsolateContext implements IsolateContext {
  private readonly workerUrl: string
  private readonly authorization?: string
  private readonly timeout: number
  private readonly maxToolRounds: number
  private readonly bindings: Record<string, ToolBinding>
  private disposed = false

  constructor(
    workerUrl: string,
    bindings: Record<string, ToolBinding>,
    timeout: number,
    maxToolRounds: number,
    authorization?: string,
  ) {
    this.workerUrl = workerUrl
    this.bindings = bindings
    this.timeout = timeout
    this.maxToolRounds = maxToolRounds
    this.authorization = authorization
  }

  async execute<T = unknown>(
    code: string,
    options?: { signal?: AbortSignal },
  ): Promise<ExecutionResult<T>> {
    if (this.disposed) {
      return {
        success: false,
        error: {
          name: 'DisposedError',
          message: 'Context has been disposed',
        },
        logs: [],
      }
    }

    // One timer for all rounds: it ends the request or the wait for a tool.
    const controller = new AbortController()
    const stop = () => controller.abort()
    const timer = setTimeout(stop, this.timeout)
    options?.signal?.addEventListener('abort', stop, { once: true })
    if (options?.signal?.aborted) stop()
    try {
      return await this.runRounds(code, controller.signal, options?.signal)
    } finally {
      clearTimeout(timer)
      options?.signal?.removeEventListener('abort', stop)
    }
  }

  /** `signal` aborts at the timeout, and when `callerSignal` aborts. */
  private async runRounds<T>(
    code: string,
    signal: AbortSignal,
    callerSignal: AbortSignal | undefined,
  ): Promise<ExecutionResult<T>> {
    const tools = bindingsToSchemas(this.bindings)
    let toolResults: Record<string, ToolResultPayload> | undefined
    // The Worker runs the code from the start in each round, so the logs of the
    // last round hold all lines.
    let logs: Array<string> = []
    let rounds = 0
    let timeout = this.timeout
    const deadline = Date.now() + timeout

    // Request/response loop for tool callbacks
    while (rounds < this.maxToolRounds) {
      rounds++

      const request: ExecuteRequest = {
        code,
        tools,
        toolResults,
        timeout,
      }

      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        }

        if (this.authorization) {
          headers['Authorization'] = this.authorization
        }

        const response = await fetch(this.workerUrl, {
          signal,
          method: 'POST',
          headers,
          body: JSON.stringify(request),
        })

        if (!response.ok) {
          const errorText = await response.text()
          return {
            success: false,
            error: {
              name: 'WorkerError',
              message: `Worker returned ${response.status}: ${errorText}`,
            },
            logs,
          }
        }

        const result: ExecuteResponse = await response.json()

        if (result.status === 'error') {
          return {
            success: false,
            error: result.error,
            logs,
          }
        }

        if (result.status === 'done') {
          logs = result.logs
          const resultError = result.error
          return {
            success: result.success,
            value: result.value as T,
            ...(resultError !== undefined
              ? {
                  error: {
                    name: resultError.name,
                    message: resultError.message,
                    ...(resultError.stack !== undefined
                      ? { stack: resultError.stack }
                      : {}),
                  },
                }
              : {}),
            logs,
          }
        }

        // status === 'need_tools'
        logs = result.logs

        // Execute tool calls locally. Accumulate across rounds so prior-round
        // results stay cached when the Worker re-executes user code.
        // wrap-code uses sequential `tc_<idx>` ids re-derived every round; if
        // we wipe the cache, multi-tool programs ping-pong between missing
        // ids and exhaust `maxToolRounds` (MaxRoundsExceeded).
        const results = await untilAborted(
          Promise.all(
            result.toolCalls.map(
              async (toolCall): Promise<[string, ToolResultPayload]> => [
                toolCall.id,
                await this.runTool(toolCall),
              ],
            ),
          ),
          signal,
        )
        toolResults = { ...toolResults, ...Object.fromEntries(results) }
        timeout = Math.max(1, deadline - Date.now())

        // Continue loop to send results back to Worker
      } catch (fetchError) {
        if (callerSignal?.aborted) {
          const reason: unknown = callerSignal.reason
          return {
            success: false,
            error: {
              name: 'AbortError',
              message:
                reason instanceof Error
                  ? reason.message
                  : 'Execution was aborted',
            },
            logs,
          }
        }
        if (signal.aborted) {
          return {
            success: false,
            error: {
              name: 'TimeoutError',
              message: `Execution timed out after ${this.timeout}ms`,
            },
            logs,
          }
        }
        const err = normalizeError(fetchError)
        return {
          success: false,
          error: {
            name: 'NetworkError',
            message: `Failed to communicate with Worker: ${err.message}`,
          },
          logs,
        }
      }
    }

    // Max rounds exceeded
    return {
      success: false,
      error: {
        name: 'MaxRoundsExceeded',
        message: `Exceeded maximum tool callback rounds (${this.maxToolRounds})`,
      },
      logs,
    }
  }

  private async runTool(toolCall: ToolCallRequest): Promise<ToolResultPayload> {
    const binding = this.bindings[toolCall.name]
    if (!binding) {
      return { success: false, error: `Unknown tool: ${toolCall.name}` }
    }
    try {
      return { success: true, value: await binding.execute(toolCall.args) }
    } catch (toolError) {
      return { success: false, error: normalizeError(toolError).message }
    }
  }

  dispose(): Promise<void> {
    this.disposed = true
    return Promise.resolve()
  }
}

/**
 * Create a Cloudflare Workers isolate driver
 *
 * This driver executes code on Cloudflare's global edge network,
 * providing true distributed execution capabilities.
 *
 * Tool calls are handled via a request/response loop:
 * 1. Code is sent to the Worker
 * 2. Worker executes until it needs a tool
 * 3. Tool call is returned to the driver
 * 4. Driver executes the tool locally
 * 5. Result is sent back to the Worker
 * 6. Worker continues execution
 *
 * @example
 * ```typescript
 * import { createCloudflareIsolateDriver } from '@tanstack/ai-isolate-cloudflare'
 *
 * // For local development with wrangler
 * const driver = createCloudflareIsolateDriver({
 *   workerUrl: 'http://localhost:8787',
 * })
 *
 * // For production
 * const driver = createCloudflareIsolateDriver({
 *   workerUrl: 'https://code-mode-worker.your-account.workers.dev',
 *   authorization: 'Bearer your-secret-token',
 * })
 *
 * const context = await driver.createContext({
 *   bindings: {
 *     readFile: {
 *       name: 'readFile',
 *       description: 'Read a file',
 *       inputSchema: { type: 'object', properties: { path: { type: 'string' } } },
 *       execute: async ({ path }) => fs.readFile(path, 'utf-8'),
 *     },
 *   },
 * })
 *
 * const result = await context.execute(`
 *   const content = await readFile({ path: './data.json' })
 *   return JSON.parse(content)
 * `)
 * ```
 */
export function createCloudflareIsolateDriver(
  config: CloudflareIsolateDriverConfig,
): IsolateDriver {
  const {
    workerUrl,
    authorization,
    timeout: defaultTimeout = 30000,
    maxToolRounds = 10,
  } = config

  return {
    createContext(isolateConfig: IsolateConfig): Promise<IsolateContext> {
      const timeout = isolateConfig.timeout ?? defaultTimeout

      return Promise.resolve(
        new CloudflareIsolateContext(
          workerUrl,
          isolateConfig.bindings,
          timeout,
          maxToolRounds,
          authorization,
        ),
      )
    },
  }
}
