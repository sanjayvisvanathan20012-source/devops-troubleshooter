import { isDemoMode } from '../config/appMode'
import type {
  ExamplePrompt,
  TroubleshootApiResponse,
  TroubleshootOutcome,
  TroubleshootRequest,
} from '../types/troubleshoot'
import { DEMO_RESPONSES, EXAMPLE_PROMPTS, MAX_INPUT_LENGTH } from './demoData'

export type TroubleshootErrorCode =
  | 'EMPTY_INPUT'
  | 'INPUT_TOO_LONG'
  | 'UNSUPPORTED_DEMO_QUERY'
  | 'ABORTED'
  | 'RATE_LIMITED'
  | 'API_ERROR'
  | 'INVALID_RESPONSE'

export class TroubleshootServiceError extends Error {
  readonly code: TroubleshootErrorCode
  readonly status?: number
  readonly retryAfterSeconds?: number

  constructor(
    code: TroubleshootErrorCode,
    message: string,
    status?: number,
    retryAfterSeconds?: number,
  ) {
    super(message)
    this.name = 'TroubleshootServiceError'
    this.code = code
    this.status = status
    this.retryAfterSeconds = retryAfterSeconds
  }
}

const DEMO_LATENCY_MS = 550

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

function matchExampleId(rawInput: string): ExamplePrompt['id'] | null {
  const normalized = normalizeText(rawInput)

  const exactMatch = EXAMPLE_PROMPTS.find(
    (example) => normalizeText(example.prompt) === normalized,
  )
  if (exactMatch) {
    return exactMatch.id
  }

  if (
    normalized.includes('permission denied') &&
    (normalized.includes('.sh') || normalized.includes('script') || normalized.includes('execute'))
  ) {
    return 'linux-permission'
  }

  if (
    (normalized.includes('docker') || normalized.includes('container')) &&
    (normalized.includes('restarting') || normalized.includes('restart loop') || normalized.includes('crashloop'))
  ) {
    return 'docker-restart'
  }

  if (
    normalized.includes('local changes') &&
    normalized.includes('overwritten by merge')
  ) {
    return 'git-merge'
  }

  if (
    (normalized.includes('eaddrinuse') ||
      normalized.includes('address already in use') ||
      normalized.includes('process is using port') ||
      normalized.includes('using port')) &&
    normalized.includes('3000')
  ) {
    return 'networking-port'
  }

  return null
}

function waitWithAbort(delayMs: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new TroubleshootServiceError('ABORTED', 'Request was cancelled.'))
      return
    }

    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', handleAbort)
      resolve()
    }, delayMs)

    function handleAbort() {
      window.clearTimeout(timer)
      reject(new TroubleshootServiceError('ABORTED', 'Request was cancelled.'))
    }

    signal?.addEventListener('abort', handleAbort, { once: true })
  })
}

async function runDemoTroubleshooting(
  request: TroubleshootRequest,
): Promise<TroubleshootOutcome> {
  await waitWithAbort(DEMO_LATENCY_MS, request.signal)

  const exampleId = matchExampleId(request.input)
  if (!exampleId) {
    throw new TroubleshootServiceError(
      'UNSUPPORTED_DEMO_QUERY',
      'Live AI troubleshooting is unavailable in Demo Mode. Select one of the supported example chips above (Linux, Docker, Git, or Networking) to inspect a sample analysis.',
    )
  }

  return {
    kind: 'command',
    ...DEMO_RESPONSES[exampleId],
    isDemo: true,
  }
}

function parseErrorMessage(payload: unknown, fallback: string): string {
  if (typeof payload === 'object' && payload !== null && 'error' in payload) {
    const errorObj = (payload as { error?: unknown }).error
    if (
      typeof errorObj === 'object' &&
      errorObj !== null &&
      'message' in errorObj &&
      typeof (errorObj as { message?: unknown }).message === 'string'
    ) {
      return (errorObj as { message: string }).message
    }
  }
  return fallback
}

function parseRetryAfterSeconds(headerValue: string | null): number | undefined {
  if (!headerValue) {
    return undefined
  }

  const trimmed = headerValue.trim()
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number.parseInt(trimmed, 10)
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(seconds, 3600)
    }
    return undefined
  }

  const parsedDateMs = Date.parse(trimmed)
  if (!Number.isNaN(parsedDateMs)) {
    const deltaSeconds = Math.ceil((parsedDateMs - Date.now()) / 1000)
    if (deltaSeconds > 0) {
      return Math.min(deltaSeconds, 3600)
    }
  }

  return undefined
}

function formatRateLimitMessage(retryAfterSeconds?: number): string {
  if (retryAfterSeconds !== undefined) {
    const unit = retryAfterSeconds === 1 ? 'second' : 'seconds'
    return `Too many requests. Please wait about ${retryAfterSeconds} ${unit} before trying again.`
  }
  return 'Too many requests. Please wait a moment before trying again.'
}

function isValidApiOutcome(payload: unknown): payload is TroubleshootApiResponse {
  if (typeof payload !== 'object' || payload === null || !('kind' in payload)) {
    return false
  }

  const candidate = payload as Record<string, unknown>
  if (candidate.kind === 'command') {
    return (
      typeof candidate.summary === 'string' &&
      typeof candidate.command === 'string' &&
      (candidate.commandKind === 'diagnostic' || candidate.commandKind === 'state-changing') &&
      typeof candidate.explanation === 'string' &&
      Array.isArray(candidate.flags) &&
      (candidate.riskLevel === 'low' ||
        candidate.riskLevel === 'medium' ||
        candidate.riskLevel === 'high') &&
      Array.isArray(candidate.warnings) &&
      typeof candidate.rollback === 'string' &&
      Array.isArray(candidate.verificationSteps)
    )
  }

  if (candidate.kind === 'clarification') {
    return (
      typeof candidate.message === 'string' &&
      Array.isArray(candidate.questions)
    )
  }

  if (candidate.kind === 'refusal') {
    return typeof candidate.message === 'string'
  }

  return false
}

async function runLiveTroubleshooting(
  request: TroubleshootRequest,
): Promise<TroubleshootOutcome> {
  let response: Response
  try {
    response = await fetch('/api/troubleshoot', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ input: request.input.trim() }),
      signal: request.signal,
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new TroubleshootServiceError('ABORTED', 'Request was cancelled.')
    }
    throw new TroubleshootServiceError(
      'API_ERROR',
      'Unable to reach the troubleshooting service. Check your connection and try again.',
    )
  }

  if (response.status === 429) {
    const retryAfterSeconds = parseRetryAfterSeconds(response.headers.get('Retry-After'))
    throw new TroubleshootServiceError(
      'RATE_LIMITED',
      formatRateLimitMessage(retryAfterSeconds),
      429,
      retryAfterSeconds,
    )
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    if (!response.ok) {
      throw new TroubleshootServiceError(
        'API_ERROR',
        'The troubleshooting service returned an unexpected error. Please try again later.',
        response.status,
      )
    }
    throw new TroubleshootServiceError(
      'INVALID_RESPONSE',
      'The troubleshooting service returned an invalid response.',
      response.status,
    )
  }

  if (!response.ok) {
    const message = parseErrorMessage(
      payload,
      'The troubleshooting service could not complete this request.',
    )
    throw new TroubleshootServiceError('API_ERROR', message, response.status)
  }

  if (!isValidApiOutcome(payload)) {
    throw new TroubleshootServiceError(
      'INVALID_RESPONSE',
      'The troubleshooting service returned a malformed response payload.',
      response.status,
    )
  }

  if (payload.kind === 'command') {
    return {
      ...payload,
      isDemo: false,
    }
  }

  return {
    ...payload,
    isDemo: false,
  }
}

/**
 * Async troubleshooting service.
 * Defaults to live mode (POST /api/troubleshoot) unless VITE_DEMO_MODE=true.
 */
export async function troubleshootCommand(
  request: TroubleshootRequest,
): Promise<TroubleshootOutcome> {
  const trimmed = request.input.trim()

  if (!trimmed) {
    throw new TroubleshootServiceError(
      'EMPTY_INPUT',
      'Enter a terminal error message or command issue before troubleshooting.',
    )
  }

  if (request.input.length > MAX_INPUT_LENGTH) {
    throw new TroubleshootServiceError(
      'INPUT_TOO_LONG',
      `Input exceeds the ${MAX_INPUT_LENGTH.toLocaleString()} character limit.`,
    )
  }

  if (isDemoMode()) {
    return runDemoTroubleshooting(request)
  }

  return runLiveTroubleshooting(request)
}
