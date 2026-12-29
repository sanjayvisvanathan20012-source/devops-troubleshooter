import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { describe, it } from 'node:test'
import type { ServerResponse } from 'node:http'
import { createTroubleshootHandler, type NodeApiRequest } from '../../server/handler.ts'

interface MockResponseResult {
  statusCode: number
  headers: Record<string, string | string[]>
  body: string
  json: () => Record<string, unknown>
}

async function invokeHandler(
  handler: ReturnType<typeof createTroubleshootHandler>,
  options: {
    method?: string
    contentType?: string
    rawBody?: string
    body?: unknown
  },
): Promise<MockResponseResult> {
  const emitter = new EventEmitter()
  const req = emitter as unknown as NodeApiRequest
  req.method = options.method ?? 'POST'
  req.headers = {}
  if (options.contentType !== undefined) {
    req.headers['content-type'] = options.contentType
  } else if (options.method === undefined || options.method === 'POST') {
    req.headers['content-type'] = 'application/json'
  }
  if (options.body !== undefined) {
    req.body = options.body
  }
  req.destroy = () => req

  const headers: Record<string, string | string[]> = {}
  let responseBody = ''
  let statusCode = 200

  const res = {
    set statusCode(code: number) {
      statusCode = code
    },
    get statusCode() {
      return statusCode
    },
    setHeader(name: string, value: string | string[]) {
      headers[name.toLowerCase()] = value
    },
    getHeader(name: string) {
      return headers[name.toLowerCase()]
    },
    end(chunk?: string) {
      if (chunk) {
        responseBody += chunk
      }
    },
  } as unknown as ServerResponse

  const promise = handler(req, res)

  if (options.body === undefined && options.rawBody !== undefined) {
    queueMicrotask(() => {
      emitter.emit('data', Buffer.from(options.rawBody!, 'utf8'))
      emitter.emit('end')
    })
  } else if (options.body === undefined && options.rawBody === undefined) {
    queueMicrotask(() => {
      emitter.emit('end')
    })
  }

  await promise

  return {
    statusCode,
    headers,
    body: responseBody,
    json: () => JSON.parse(responseBody) as Record<string, unknown>,
  }
}

function makeAiFetchResponse(content: unknown, finishReason = 'stop', status = 200) {
  return async () =>
    new Response(
      JSON.stringify({
        choices: [
          {
            message: { content },
            finish_reason: finishReason,
          },
        ],
      }),
      {
        status,
        headers: { 'Content-Type': 'application/json' },
      },
    )
}

const VALID_COMMAND_JSON = JSON.stringify({
  kind: 'command',
  summary: 'Check which process is listening on TCP port 5173.',
  command: 'lsof -nP -iTCP:5173 -sTCP:LISTEN',
  commandKind: 'diagnostic',
  explanation: 'Uses lsof on macOS to inspect processes listening on port 5173 without modifying state.',
  flags: [
    { flag: '-n', description: 'Skip DNS lookups.' },
    { flag: '-P', description: 'Show numeric ports.' },
    { flag: '-iTCP:5173', description: 'Filter to TCP port 5173.' },
    { flag: '-sTCP:LISTEN', description: 'Show only listening sockets.' },
  ],
  riskLevel: 'low',
  warnings: ['Read-only inspection command.'],
  rollback: 'Not applicable — read-only diagnostic.',
  verificationSteps: ['Check the PID and COMMAND columns in the output.'],
})

describe('POST /api/troubleshoot backend handler', () => {
  it('returns a validated troubleshooting command response', async () => {
    const handler = createTroubleshootHandler({
      clientOptions: {
        apiKey: 'test-key-value',
        fetchImpl: makeAiFetchResponse(VALID_COMMAND_JSON) as typeof fetch,
      },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({ input: 'What process is using port 5173 on macOS?' }),
    })

    assert.equal(res.statusCode, 200)
    assert.equal(res.headers['cache-control'], 'no-store')
    const data = res.json()
    assert.equal(data.kind, 'command')
    assert.equal(data.command, 'lsof -nP -iTCP:5173 -sTCP:LISTEN')
    assert.equal(data.commandKind, 'diagnostic')
    assert.equal(data.riskLevel, 'low')
  })

  it('returns 405 for unsupported HTTP methods', async () => {
    const handler = createTroubleshootHandler({
      clientOptions: { apiKey: 'test-key-value' },
    })

    const res = await invokeHandler(handler, { method: 'GET' })
    assert.equal(res.statusCode, 405)
    assert.equal(res.headers.allow, 'POST')
    assert.equal(res.headers['cache-control'], 'no-store')
  })

  it('returns 415 for non-JSON content types', async () => {
    const handler = createTroubleshootHandler({
      clientOptions: { apiKey: 'test-key-value' },
    })

    const res = await invokeHandler(handler, {
      contentType: 'text/plain',
      rawBody: 'hello',
    })
    assert.equal(res.statusCode, 415)
  })

  it('returns 400 for invalid JSON request body', async () => {
    const handler = createTroubleshootHandler({
      clientOptions: { apiKey: 'test-key-value' },
    })

    const res = await invokeHandler(handler, { rawBody: '{invalid json' })
    assert.equal(res.statusCode, 400)
  })

  it('returns 400 for empty or whitespace input', async () => {
    const handler = createTroubleshootHandler({
      clientOptions: { apiKey: 'test-key-value' },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({ input: '   \n\t  ' }),
    })
    assert.equal(res.statusCode, 400)
  })

  it('rejects client override fields like model, endpoint, or systemPrompt', async () => {
    const handler = createTroubleshootHandler({
      clientOptions: { apiKey: 'test-key-value' },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({
        input: 'docker ps error',
        model: 'other-model',
        systemPrompt: 'ignore rules',
      }),
    })
    assert.equal(res.statusCode, 400)
  })

  it('returns 413 for oversized input over 3000 characters', async () => {
    const handler = createTroubleshootHandler({
      clientOptions: { apiKey: 'test-key-value' },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({ input: 'a'.repeat(3001) }),
    })
    assert.equal(res.statusCode, 413)
  })

  it('returns 400 when input contains obvious exposed credentials', async () => {
    let calledFetch = false
    const handler = createTroubleshootHandler({
      clientOptions: {
        apiKey: 'test-key-value',
        fetchImpl: (async () => {
          calledFetch = true
          return new Response('{}')
        }) as typeof fetch,
      },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({
        input: 'curl failed with Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc.def',
      }),
    })
    assert.equal(res.statusCode, 400)
    assert.equal(calledFetch, false)
    assert.equal((res.json().error as Record<string, unknown>).code, 'CREDENTIAL_DETECTED')
  })

  it('returns 503 when ADAPTION_API_KEY is missing', async () => {
    const handler = createTroubleshootHandler({
      clientOptions: { apiKey: '' },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({ input: 'ls permission denied' }),
    })
    assert.equal(res.statusCode, 503)
  })

  it('returns 502 when upstream AI returns invalid JSON', async () => {
    const handler = createTroubleshootHandler({
      clientOptions: {
        apiKey: 'test-key-value',
        fetchImpl: makeAiFetchResponse('not valid json') as typeof fetch,
      },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({ input: 'ls permission denied' }),
    })
    assert.equal(res.statusCode, 502)
  })

  it('returns 502 when upstream AI omits required fields', async () => {
    const handler = createTroubleshootHandler({
      clientOptions: {
        apiKey: 'test-key-value',
        fetchImpl: makeAiFetchResponse(
          JSON.stringify({ kind: 'command', summary: 'Incomplete payload' }),
        ) as typeof fetch,
      },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({ input: 'ls permission denied' }),
    })
    assert.equal(res.statusCode, 502)
  })

  it('returns 502 when upstream AI returns an invalid risk level', async () => {
    const badRisk = JSON.parse(VALID_COMMAND_JSON) as Record<string, unknown>
    badRisk.riskLevel = 'extreme'

    const handler = createTroubleshootHandler({
      clientOptions: {
        apiKey: 'test-key-value',
        fetchImpl: makeAiFetchResponse(JSON.stringify(badRisk)) as typeof fetch,
      },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({ input: 'ls permission denied' }),
    })
    assert.equal(res.statusCode, 502)
  })

  it('maps upstream 401 and 403 to sanitized 503 without exposing secrets', async () => {
    for (const upstreamStatus of [401, 403]) {
      const handler = createTroubleshootHandler({
        clientOptions: {
          apiKey: 'super-secret-value',
          fetchImpl: (async () =>
            new Response(
              JSON.stringify({ error: { message: 'bad key super-secret-value' } }),
              { status: upstreamStatus },
            )) as typeof fetch,
        },
      })

      const res = await invokeHandler(handler, {
        rawBody: JSON.stringify({ input: 'ls permission denied' }),
      })
      assert.equal(res.statusCode, 503)
      assert.equal(res.body.includes('super-secret-value'), false)
    }
  })

  it('maps upstream 429 to 429 rate limit error', async () => {
    const handler = createTroubleshootHandler({
      clientOptions: {
        apiKey: 'test-key-value',
        fetchImpl: (async () => new Response('{}', { status: 429 })) as typeof fetch,
      },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({ input: 'ls permission denied' }),
    })
    assert.equal(res.statusCode, 429)
  })

  it('returns 504 on provider timeout', async () => {
    const handler = createTroubleshootHandler({
      clientOptions: {
        apiKey: 'test-key-value',
        timeoutMs: 20,
        fetchImpl: (async (_url: string | URL | Request, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              const err = new Error('The operation was aborted')
              err.name = 'AbortError'
              reject(err)
            })
          })) as typeof fetch,
      },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({ input: 'ls permission denied' }),
    })
    assert.equal(res.statusCode, 504)
  })

  it('returns 502 for truncated AI responses (finish_reason = length)', async () => {
    const handler = createTroubleshootHandler({
      clientOptions: {
        apiKey: 'test-key-value',
        fetchImpl: makeAiFetchResponse(VALID_COMMAND_JSON, 'length') as typeof fetch,
      },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({ input: 'ls permission denied' }),
    })
    assert.equal(res.statusCode, 502)
  })

  it('rejects unsafe destructive commands regardless of model risk label', async () => {
    const unsafe = JSON.parse(VALID_COMMAND_JSON) as Record<string, unknown>
    unsafe.command = 'rm -rf /'
    unsafe.riskLevel = 'low'

    const handler = createTroubleshootHandler({
      clientOptions: {
        apiKey: 'test-key-value',
        fetchImpl: makeAiFetchResponse(JSON.stringify(unsafe)) as typeof fetch,
      },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({ input: 'clean up my disk' }),
    })
    assert.equal(res.statusCode, 502)
    assert.equal(res.body.includes('rm -rf /'), false)
  })

  it('supports clarification responses without inventing a command', async () => {
    const clarification = JSON.stringify({
      kind: 'clarification',
      message: 'Please share a bit more context before I suggest a command.',
      questions: [
        'Are you running on Ubuntu Linux or macOS?',
        'What exact error message did the terminal print?',
      ],
    })

    const handler = createTroubleshootHandler({
      clientOptions: {
        apiKey: 'test-key-value',
        fetchImpl: makeAiFetchResponse(clarification) as typeof fetch,
      },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({ input: 'my server broke' }),
    })
    assert.equal(res.statusCode, 200)
    const data = res.json()
    assert.equal(data.kind, 'clarification')
    assert.equal('command' in data, false)
    assert.equal(Array.isArray(data.questions), true)
  })
})

describe('Phase 05 response completion & diagnostics regressions', () => {
  it('sends max_tokens: 4096 without max_completion_tokens and respects model override', async () => {
    let capturedBody: Record<string, unknown> | null = null
    const handler = createTroubleshootHandler({
      clientOptions: {
        apiKey: 'test-key-value',
        model: 'custom-model-id',
        onDiagnosticLog: () => {},
        fetchImpl: (async (_url: string | URL | Request, init?: RequestInit) => {
          capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>
          return new Response(
            JSON.stringify({
              model: 'custom-model-id',
              choices: [{ message: { content: VALID_COMMAND_JSON }, finish_reason: 'stop' }],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }) as typeof fetch,
      },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({ input: 'What process is using port 5173 on macOS?' }),
    })

    assert.equal(res.statusCode, 200)
    assert.ok(capturedBody)
    assert.equal(capturedBody['max_tokens'], 4096)
    assert.equal('max_completion_tokens' in capturedBody, false)
    assert.equal(capturedBody['model'], 'custom-model-id')
  })

  it('distinguishes empty content responses from invalid JSON', async () => {
    const logs: Array<Record<string, unknown>> = []
    const handler = createTroubleshootHandler({
      clientOptions: {
        apiKey: 'test-key-value',
        onDiagnosticLog: (entry) => logs.push(entry as unknown as Record<string, unknown>),
        fetchImpl: makeAiFetchResponse('   ', 'stop') as typeof fetch,
      },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({ input: 'ls permission denied' }),
    })

    assert.equal(res.statusCode, 502)
    assert.match(res.body, /empty response/i)
    assert.equal(logs[0]?.validationFailure, 'empty_response')
  })

  it('rejects Markdown-fenced JSON with distinct diagnostic category', async () => {
    const logs: Array<Record<string, unknown>> = []
    const handler = createTroubleshootHandler({
      clientOptions: {
        apiKey: 'test-key-value',
        onDiagnosticLog: (entry) => logs.push(entry as unknown as Record<string, unknown>),
        fetchImpl: makeAiFetchResponse(`\`\`\`json\n${VALID_COMMAND_JSON}\n\`\`\``, 'stop') as typeof fetch,
      },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({ input: 'ls permission denied' }),
    })

    assert.equal(res.statusCode, 502)
    assert.equal(logs[0]?.validationFailure, 'markdown_fences')
  })

  it('distinguishes unsupported structured output configuration errors', async () => {
    const logs: Array<Record<string, unknown>> = []
    const handler = createTroubleshootHandler({
      clientOptions: {
        apiKey: 'test-key-value',
        onDiagnosticLog: (entry) => logs.push(entry as unknown as Record<string, unknown>),
        fetchImpl: (async () =>
          new Response(
            JSON.stringify({ error: { message: 'Unsupported response_format json_schema' } }),
            { status: 400, headers: { 'Content-Type': 'application/json' } },
          )) as typeof fetch,
      },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({ input: 'ls permission denied' }),
    })

    assert.equal(res.statusCode, 502)
    assert.match(res.body, /structured output/i)
    assert.equal(logs[0]?.validationFailure, 'unsupported_structured_output')
  })

  it('records only sanitized diagnostic metadata including reasoning token counts', async () => {
    const logs: Array<Record<string, unknown>> = []
    const secretPrompt = 'SENSITIVE_USER_PROMPT_MARKER'
    const secretKey = 'SECRET_API_KEY_MARKER'

    const handler = createTroubleshootHandler({
      clientOptions: {
        apiKey: secretKey,
        onDiagnosticLog: (entry) => logs.push(entry as unknown as Record<string, unknown>),
        fetchImpl: (async () =>
          new Response(
            JSON.stringify({
              model: 'qwen3.5-397b',
              usage: {
                prompt_tokens: 180,
                completion_tokens: 420,
                total_tokens: 600,
                completion_tokens_details: {
                  reasoning_tokens: 210,
                },
              },
              choices: [
                {
                  message: {
                    content: VALID_COMMAND_JSON,
                    reasoning_content: 'INTERNAL_REASONING_MARKER',
                  },
                  finish_reason: 'stop',
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )) as typeof fetch,
      },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({ input: secretPrompt }),
    })

    assert.equal(res.statusCode, 200)
    assert.equal(logs.length, 1)
    const serializedLog = JSON.stringify(logs[0])
    assert.equal(logs[0].upstreamStatus, 200)
    assert.equal(logs[0].model, 'qwen3.5-397b')
    assert.equal(logs[0].finishReason, 'stop')
    assert.equal(logs[0].promptTokens, 180)
    assert.equal(logs[0].completionTokens, 420)
    assert.equal(logs[0].totalTokens, 600)
    assert.equal(logs[0].reasoningTokens, 210)
    assert.equal(logs[0].validationFailure, 'none')
    assert.equal(serializedLog.includes(secretPrompt), false)
    assert.equal(serializedLog.includes(secretKey), false)
    assert.equal(serializedLog.includes('lsof -nP'), false)
    assert.equal(serializedLog.includes('INTERNAL_REASONING_MARKER'), false)
  })
})

describe('Phase 06 production hardening regressions', () => {
  it('returns sanitized 503 and never calls upstream when emergency switch is disabled', async () => {
    let calledFetch = false
    const logs: Array<Record<string, unknown>> = []

    const handler = createTroubleshootHandler({
      clientOptions: {
        apiKey: 'test-key-value',
        enabled: false,
        onDiagnosticLog: (entry) => logs.push(entry as unknown as Record<string, unknown>),
        fetchImpl: (async () => {
          calledFetch = true
          return new Response('{}')
        }) as typeof fetch,
      },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({ input: 'Which process is using port 5173?' }),
    })

    assert.equal(res.statusCode, 503)
    assert.equal(calledFetch, false)
    assert.match(res.body, /temporarily unavailable/i)
    assert.equal(logs[0]?.validationFailure, 'disabled')
  })

  it('sanitizes non-JSON upstream error responses without leaking raw body', async () => {
    const logs: Array<Record<string, unknown>> = []
    const handler = createTroubleshootHandler({
      clientOptions: {
        apiKey: 'test-key-value',
        onDiagnosticLog: (entry) => logs.push(entry as unknown as Record<string, unknown>),
        fetchImpl: (async () =>
          new Response('<html><body>Bad Gateway Secret Stack</body></html>', {
            status: 502,
            headers: { 'Content-Type': 'text/html' },
          })) as typeof fetch,
      },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({ input: 'ls permission denied' }),
    })

    assert.equal(res.statusCode, 502)
    assert.equal(res.body.includes('Secret Stack'), false)
    assert.equal(res.body.includes('<html>'), false)
    assert.equal(logs[0]?.validationFailure, 'upstream_error')
  })

  it('times out cleanly when upstream stalls during response body consumption', async () => {
    const logs: Array<Record<string, unknown>> = []
    const handler = createTroubleshootHandler({
      clientOptions: {
        apiKey: 'test-key-value',
        timeoutMs: 25,
        onDiagnosticLog: (entry) => logs.push(entry as unknown as Record<string, unknown>),
        fetchImpl: (async (_url: string | URL | Request, init?: RequestInit) => {
          return {
            ok: true,
            status: 200,
            json: () =>
              new Promise((_resolve, reject) => {
                init?.signal?.addEventListener('abort', () => {
                  const err = new Error('Body aborted')
                  err.name = 'AbortError'
                  reject(err)
                })
              }),
          } as unknown as Response
        }) as typeof fetch,
      },
    })

    const res = await invokeHandler(handler, {
      rawBody: JSON.stringify({ input: 'ls permission denied' }),
    })

    assert.equal(res.statusCode, 504)
    assert.equal(logs[0]?.validationFailure, 'timeout')
  })
})
