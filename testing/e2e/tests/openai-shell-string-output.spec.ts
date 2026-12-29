import { expect, test } from '@playwright/test'
import { chat, chatParamsFromRequestBody } from '@tanstack/ai'
import { ChatClient, stream } from '@tanstack/ai-client'
import { createOpenaiChat } from '@tanstack/ai-openai'
import { shellTool } from '@tanstack/ai-openai/tools'

const FILE = '{\n  "output": "dist",\n  "build": 12345678901234567890\n}\n'

const shellCall = {
  type: 'shell_call',
  id: 'sh_1',
  call_id: 'call_shell',
  status: 'completed',
  action: {
    commands: ['cat build.json'],
    max_output_length: null,
    timeout_ms: null,
  },
}

const answer = {
  type: 'message',
  id: 'msg_1',
  role: 'assistant',
  status: 'completed',
  content: [
    { type: 'output_text', text: 'It builds to dist.', annotations: [] },
  ],
}

function sse(id: string, output: Array<unknown>): Response {
  const events = [
    {
      type: 'response.created',
      response: { id, object: 'response', status: 'in_progress', output: [] },
    },
    {
      type: 'response.completed',
      response: {
        id,
        object: 'response',
        status: 'completed',
        output,
        usage: { input_tokens: 5, output_tokens: 2, total_tokens: 7 },
      },
    },
  ]
  return new Response(
    events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
    { headers: { 'content-type': 'text/event-stream' } },
  )
}

/**
 * The app runs `cat build.json` for the OpenAI shell tool and sends the text
 * back. The model must get the file as it is, not as parsed JSON.
 *
 * aimock cannot send a `shell_call`, so a custom `fetch` answers the requests.
 */
test('a shell result that is JSON text reaches OpenAI unchanged', async () => {
  const bodies: Array<{ input: Array<{ type: string }> }> = []
  const adapter = createOpenaiChat('gpt-6.1-sol', 'sk-e2e-test-dummy-key', {
    fetch: async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)))
      return bodies.length === 1
        ? sse('resp_1', [shellCall])
        : sse('resp_2', [answer])
    },
  })
  const client = new ChatClient({
    threadId: 'openai-shell-string-output',
    connection: stream(async function* (_messages, _data, _signal, input) {
      const params = await chatParamsFromRequestBody(
        JSON.parse(JSON.stringify(input)),
      )
      yield* chat({
        adapter,
        messages: params.messages,
        tools: [shellTool({ environment: { type: 'local' } })],
        threadId: params.threadId,
        runId: params.runId,
        ...(params.parentRunId && { parentRunId: params.parentRunId }),
        ...(params.resume && { resume: params.resume }),
      })
    }),
  })

  await client.sendMessage('Where does the build go?')
  await client.addToolResult({
    toolCallId: 'call_shell',
    tool: 'shell',
    output: FILE,
  })
  await expect.poll(() => bodies.length).toBe(2)

  expect(
    bodies[1]?.input.find((item) => item.type === 'shell_call_output'),
  ).toMatchObject({
    call_id: 'call_shell',
    output: [
      {
        stdout: FILE,
        stderr: '',
        outcome: { type: 'exit', exit_code: 0 },
      },
    ],
  })
})
