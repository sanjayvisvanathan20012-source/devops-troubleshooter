import type { ExamplePrompt, TroubleshootRequest, TroubleshootResult } from '../types/troubleshoot'
import { DEMO_RESPONSES, EXAMPLE_PROMPTS, MAX_INPUT_LENGTH } from './demoData'

export type TroubleshootErrorCode =
  | 'EMPTY_INPUT'
  | 'INPUT_TOO_LONG'
  | 'UNSUPPORTED_DEMO_QUERY'
  | 'ABORTED'

export class TroubleshootServiceError extends Error {
  readonly code: TroubleshootErrorCode

  constructor(code: TroubleshootErrorCode, message: string) {
    super(message)
    this.name = 'TroubleshootServiceError'
    this.code = code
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

/**
 * Replaceable async troubleshooting service.
 * Currently runs strictly in Demo Mode using isolated sample responses.
 */
export async function troubleshootCommand(
  request: TroubleshootRequest,
): Promise<TroubleshootResult> {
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

  await waitWithAbort(DEMO_LATENCY_MS, request.signal)

  const exampleId = matchExampleId(trimmed)
  if (!exampleId) {
    throw new TroubleshootServiceError(
      'UNSUPPORTED_DEMO_QUERY',
      'Live AI troubleshooting is unavailable in Demo Mode. Select one of the supported example chips above (Linux, Docker, Git, or Networking) to inspect a sample analysis.',
    )
  }

  return DEMO_RESPONSES[exampleId]
}
