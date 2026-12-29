import { expect, test } from '@playwright/test'
import { Server } from '@modelcontextprotocol/server'
import { chat } from '@tanstack/ai'
import { InMemoryTransport, createMCPClient } from '@tanstack/ai-mcp'
import { createOpenaiChat } from '@tanstack/ai-openai'

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC'

/** Returns `logo.png` of a repository, as the GitHub MCP server does. */
async function connectFileServer() {
  const server = new Server(
    { name: 'files', version: '0.0.1' },
    { capabilities: { tools: {} } },
  )
  server.setRequestHandler('tools/list', () => ({
    tools: [
      {
        name: 'get_file_contents',
        description: 'Get a file of a repository',
        inputSchema: { type: 'object' as const, properties: {} },
      },
    ],
  }))
  server.setRequestHandler('tools/call', () => ({
    content: [
      { type: 'text' as const, text: 'downloaded binary file' },
      {
        type: 'resource' as const,
        resource: {
          uri: 'repo://acme/site/contents/logo.png',
          mimeType: 'image/png',
          blob: PNG,
        },
      },
    ],
  }))
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  return createMCPClient({ transport: clientTransport })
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
 * An MCP tool returns an image as an embedded resource. The model must get an
 * image, not the base64 of the file as text.
 *
 * The spec needs the request of the second step, so a custom `fetch` answers
 * and records the requests.
 */
test('an image resource of an MCP tool result reaches the model as an image', async () => {
  const client = await connectFileServer()
  const bodies: Array<{ input: Array<{ type: string }> }> = []
  const adapter = createOpenaiChat('gpt-6.1-sol', 'sk-e2e-test-dummy-key', {
    fetch: async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)))
      return bodies.length === 1
        ? sse('resp_1', [
            {
              type: 'function_call',
              id: 'fc_1',
              call_id: 'call_1',
              name: 'get_file_contents',
              arguments: '{}',
              status: 'completed',
            },
          ])
        : sse('resp_2', [
            {
              type: 'message',
              id: 'msg_1',
              role: 'assistant',
              status: 'completed',
              content: [
                { type: 'output_text', text: 'A logo.', annotations: [] },
              ],
            },
          ])
    },
  })

  const result = await chat({
    adapter,
    messages: [{ role: 'user', content: 'What is on the logo?' }],
    tools: await client.tools(),
    threadId: 'mcp-binary-tool-result',
    stream: false,
  })
  await client.close()

  expect(result.text).toBe('A logo.')
  expect(
    bodies[1]?.input.find((item) => item.type === 'function_call_output'),
  ).toMatchObject({
    call_id: 'call_1',
    output: [
      { type: 'input_text', text: 'downloaded binary file' },
      { type: 'input_image', image_url: `data:image/png;base64,${PNG}` },
    ],
  })
})
