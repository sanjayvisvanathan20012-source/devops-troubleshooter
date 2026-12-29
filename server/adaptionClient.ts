import type { TroubleshootApiResponse } from '../src/types/troubleshoot.ts'
import { AppError, type DiagnosticFailureCategory } from './errors.ts'
import { SYSTEM_PROMPT } from './systemPrompt.ts'
import { TROUBLESHOOT_JSON_SCHEMA, validateAiContent } from './validation.ts'

const ADAPTION_ENDPOINT = 'https://api.prod.adaptionlabs.ai/api/v1/chat/completions'
const DEFAULT_MODEL = 'qwen3.5-397b'
export const DEFAULT_TIMEOUT_MS = 60_000
export const MAX_OUTPUT_TOKENS = 4096

export interface AdaptionDiagnosticLog {
  upstreamStatus: number | null
  model: string
  durationMs: number
  finishReason: string | null
  promptTokens: number | null
  completionTokens: number | null
  totalTokens: number | null
  reasoningTokens: number | null
  validationFailure: DiagnosticFailureCategory
}

export interface AdaptionClientOptions {
  apiKey?: string
  model?: string
  enabled?: boolean
  timeoutMs?: number
  fetchImpl?: typeof fetch
  onDiagnosticLog?: (entry: AdaptionDiagnosticLog) => void
}

interface AdaptionChoice {
  message?: {
    content?: unknown
  }
  finish_reason?: unknown
}

interface AdaptionUsage {
  prompt_tokens?: unknown
  completion_tokens?: unknown
  total_tokens?: unknown
  reasoning_tokens?: unknown
  completion_tokens_details?: {
    reasoning_tokens?: unknown
  }
}

interface AdaptionCompletionPayload {
  model?: unknown
  choices?: AdaptionChoice[]
  usage?: AdaptionUsage
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function emitDiagnosticLog(
  entry: AdaptionDiagnosticLog,
  customLogger?: (entry: AdaptionDiagnosticLog) => void,
): void {
  if (customLogger) {
    customLogger(entry)
    return
  }

  if (process.env.NODE_ENV !== 'production') {
    console.info('[ShellAid API]', JSON.stringify(entry))
  }
}

function isUnsupportedStructuredOutputError(bodyText: string): boolean {
  const lower = bodyText.toLowerCase()
  return (
    lower.includes('response_format') ||
    lower.includes('json_schema') ||
    lower.includes('structured output')
  )
}

function isExplicitlyDisabled(options: AdaptionClientOptions): boolean {
  if (options.enabled !== undefined) {
    return options.enabled === false
  }
  return (process.env.ADAPTION_ENABLED ?? '').trim().toLowerCase() === 'false'
}

export async function requestTroubleshooting(
  userInput: string,
  options: AdaptionClientOptions = {},
): Promise<TroubleshootApiResponse> {
  const startTime = Date.now()
  const model = (options.model ?? process.env.ADAPTION_MODEL ?? '').trim() || DEFAULT_MODEL
  const diagnostic: AdaptionDiagnosticLog = {
    upstreamStatus: null,
    model,
    durationMs: 0,
    finishReason: null,
    promptTokens: null,
    completionTokens: null,
    totalTokens: null,
    reasoningTokens: null,
    validationFailure: 'none',
  }

  const finalizeLog = (failure: DiagnosticFailureCategory) => {
    diagnostic.durationMs = Date.now() - startTime
    diagnostic.validationFailure = failure
    emitDiagnosticLog(diagnostic, options.onDiagnosticLog)
  }

  if (isExplicitlyDisabled(options)) {
    finalizeLog('disabled')
    throw new AppError(
      503,
      'SERVICE_UNAVAILABLE',
      'Live AI troubleshooting is temporarily unavailable. Please try again later.',
      'disabled',
    )
  }

  const apiKey = (options.apiKey ?? process.env.ADAPTION_API_KEY ?? '').trim()
  if (!apiKey) {
    finalizeLog('missing_api_key')
    throw new AppError(
      503,
      'SERVICE_UNAVAILABLE',
      'Live AI troubleshooting is not configured on this server.',
      'missing_api_key',
    )
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const fetchImpl = options.fetchImpl ?? fetch

  const controller = new AbortController()
  const timeoutId = setTimeout(() => {
    controller.abort()
  }, timeoutMs)

  let data: AdaptionCompletionPayload
  try {
    let response: Response
    try {
      response = await fetchImpl(ADAPTION_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          stream: false,
          max_tokens: MAX_OUTPUT_TOKENS,
          messages: [
            {
              role: 'system',
              content: SYSTEM_PROMPT,
            },
            {
              role: 'user',
              content: userInput,
            },
          ],
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: 'shellaid_troubleshoot_response',
              strict: true,
              schema: TROUBLESHOOT_JSON_SCHEMA,
            },
          },
        }),
        signal: controller.signal,
      })
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        finalizeLog('timeout')
        throw new AppError(
          504,
          'GATEWAY_TIMEOUT',
          'The AI provider timed out before returning a response.',
          'timeout',
        )
      }

      finalizeLog('network_error')
      throw new AppError(
        503,
        'SERVICE_UNAVAILABLE',
        'Unable to reach the AI provider. Please try again later.',
        'network_error',
      )
    }

    diagnostic.upstreamStatus = response.status

    if (!response.ok) {
      if (response.status === 429) {
        finalizeLog('rate_limited')
        throw new AppError(
          429,
          'RATE_LIMITED',
          'Too many requests right now. Please wait a moment and try again.',
          'rate_limited',
        )
      }

      if (response.status === 401 || response.status === 403) {
        finalizeLog('auth_failure')
        throw new AppError(
          503,
          'SERVICE_UNAVAILABLE',
          'Live AI troubleshooting is currently unavailable due to a server authentication issue.',
          'auth_failure',
        )
      }

      if (response.status === 400 || response.status === 422) {
        const errorText = await response.text().catch(() => '')
        if (controller.signal.aborted) {
          finalizeLog('timeout')
          throw new AppError(
            504,
            'GATEWAY_TIMEOUT',
            'The AI provider timed out while returning an error response.',
            'timeout',
          )
        }
        if (isUnsupportedStructuredOutputError(errorText)) {
          finalizeLog('unsupported_structured_output')
          throw new AppError(
            502,
            'BAD_GATEWAY',
            'The AI provider rejected the structured output configuration.',
            'unsupported_structured_output',
          )
        }
      }

      finalizeLog('upstream_error')
      throw new AppError(
        502,
        'BAD_GATEWAY',
        'The AI provider returned an error response.',
        'upstream_error',
      )
    }

    try {
      data = (await response.json()) as AdaptionCompletionPayload
    } catch (error) {
      if (
        controller.signal.aborted ||
        (error instanceof Error && error.name === 'AbortError')
      ) {
        finalizeLog('timeout')
        throw new AppError(
          504,
          'GATEWAY_TIMEOUT',
          'The AI provider timed out while sending the response body.',
          'timeout',
        )
      }
      finalizeLog('invalid_upstream_json')
      throw new AppError(
        502,
        'BAD_GATEWAY',
        'The AI provider returned invalid JSON.',
        'invalid_upstream_json',
      )
    }
  } finally {
    clearTimeout(timeoutId)
  }

  if (typeof data.model === 'string' && data.model.trim()) {
    diagnostic.model = data.model.trim()
  }

  if (data.usage && typeof data.usage === 'object') {
    diagnostic.promptTokens = asFiniteNumber(data.usage.prompt_tokens)
    diagnostic.completionTokens = asFiniteNumber(data.usage.completion_tokens)
    diagnostic.totalTokens = asFiniteNumber(data.usage.total_tokens)
    diagnostic.reasoningTokens =
      asFiniteNumber(data.usage.completion_tokens_details?.reasoning_tokens) ??
      asFiniteNumber(data.usage.reasoning_tokens)
  }

  const firstChoice = Array.isArray(data?.choices) ? data.choices[0] : undefined
  if (!firstChoice) {
    finalizeLog('missing_choice')
    throw new AppError(
      502,
      'BAD_GATEWAY',
      'The AI provider returned no completion choices.',
      'missing_choice',
    )
  }

  diagnostic.finishReason =
    typeof firstChoice.finish_reason === 'string' ? firstChoice.finish_reason : null

  if (firstChoice.finish_reason === 'length') {
    finalizeLog('truncated_response')
    throw new AppError(
      502,
      'BAD_GATEWAY',
      'The AI response was truncated before finishing. Please try a shorter or more specific prompt.',
      'truncated_response',
    )
  }

  const content = firstChoice.message?.content
  if (typeof content !== 'string') {
    finalizeLog('empty_response')
    throw new AppError(
      502,
      'BAD_GATEWAY',
      'The AI provider returned an empty response.',
      'empty_response',
    )
  }

  try {
    const validated = validateAiContent(content)
    finalizeLog('none')
    return validated
  } catch (error) {
    if (error instanceof AppError) {
      finalizeLog(error.diagnosticCategory ?? 'schema_validation_failed')
      throw error
    }
    finalizeLog('schema_validation_failed')
    throw error
  }
}
