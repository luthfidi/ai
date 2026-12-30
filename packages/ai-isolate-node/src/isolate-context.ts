import { wrapCode } from '@tanstack/ai-isolate'
import { normalizeError } from './error-normalizer'
import type ivm from 'isolated-vm'
import type { ExecutionResult, IsolateContext } from '@tanstack/ai-isolate'

/** Settles like `promise`, or rejects as soon as `signal` aborts. */
export async function untilAborted<T>(
  promise: Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  let onAbort = () => {}
  const aborted = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(new Error('The execution was stopped'))
    if (signal.aborted) onAbort()
    signal.addEventListener('abort', onAbort)
  })
  try {
    return await Promise.race([promise, aborted])
  } finally {
    signal.removeEventListener('abort', onAbort)
  }
}

/**
 * IsolateContext implementation using isolated-vm
 */
export class NodeIsolateContext implements IsolateContext {
  private readonly isolate: ivm.Isolate
  private readonly context: ivm.Context
  private readonly logs: Array<string>
  private readonly timeout: number
  /** Aborts when this context ends, so the code gets no more tool results. */
  private readonly end: AbortController
  private disposed = false

  constructor(
    isolate: ivm.Isolate,
    context: ivm.Context,
    logs: Array<string>,
    timeout: number,
    end: AbortController,
  ) {
    this.isolate = isolate
    this.context = context
    this.logs = logs
    this.timeout = timeout
    this.end = end
  }

  async execute<T = unknown>(
    code: string,
    options?: { signal?: AbortSignal },
  ): Promise<ExecutionResult<T>> {
    const signal = options?.signal
    if (signal?.aborted) return aborted(signal)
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

    // Clear previous logs
    this.logs.length = 0

    // isolated-vm takes no signal, so an abort ends this context.
    const onAbort = () => void this.dispose()
    signal?.addEventListener('abort', onAbort, { once: true })
    // A timeout does the same. The `timeout` of `script.run` counts only the
    // time that the code runs, so it does not stop a program that waits for a
    // tool or a promise.
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      void this.dispose()
    }, this.timeout)
    try {
      const result = await untilAborted(this.run(code), this.end.signal)

      // Parse result if it's a JSON string (from our serialization)
      let parsedResult: T
      if (typeof result === 'string') {
        try {
          parsedResult = JSON.parse(result) as T
        } catch {
          parsedResult = result as T
        }
      } else {
        parsedResult = result as T
      }

      return {
        success: true,
        value: parsedResult,
        logs: [...this.logs],
      }
    } catch (error) {
      if (signal?.aborted) return aborted(signal, this.logs)
      return {
        success: false,
        error: timedOut
          ? { name: 'TimeoutError', message: 'Code execution timed out' }
          : normalizeError(error),
        logs: [...this.logs],
      }
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    }
  }

  private async run(code: string): Promise<unknown> {
    // Wrap user code in async IIFE
    const wrappedCode = wrapCode(code)

    // Compile the script
    const script = await this.isolate.compileScript(wrappedCode)
    if (this.disposed) return undefined

    // This timeout counts only the time that the code runs. It ends an endless
    // loop, also after `dispose`. It is longer than the timer in `execute`, so
    // that one reports the timeout.
    return script.run(this.context, {
      timeout: this.timeout + 100,
      promise: true,
    })
  }

  dispose(): Promise<void> {
    if (!this.disposed) {
      this.disposed = true
      this.end.abort()
      void this.release()
    }
    return Promise.resolve()
  }

  /**
   * isolated-vm can crash or hang the process when an isolate is disposed
   * while its code calls a tool. So this first waits until no code runs.
   */
  private async release(): Promise<void> {
    try {
      await this.context.eval('0')
    } catch {
      // isolated-vm disposes an isolate that goes over the memory limit.
    }
    if (!this.isolate.isDisposed) {
      this.context.release()
      this.isolate.dispose()
    }
  }
}

/** The result of a run stopped by its abort signal. */
function aborted<T>(
  signal: AbortSignal,
  logs: Array<string> = [],
): ExecutionResult<T> {
  const reason: unknown = signal.reason
  return {
    success: false,
    error: {
      name: 'AbortError',
      message:
        reason instanceof Error ? reason.message : 'Execution was aborted',
    },
    logs: [...logs],
  }
}
