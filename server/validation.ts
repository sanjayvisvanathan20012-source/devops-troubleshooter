import { z } from 'zod'
import type { TroubleshootApiResponse } from '../src/types/troubleshoot.ts'
import { AppError } from './errors.ts'

export const MAX_INPUT_LENGTH = 3000
export const MAX_REQUEST_BYTES = 16_384

export const requestBodySchema = z
  .object({
    input: z.string(),
  })
  .strict()

const commandFlagSchema = z
  .object({
    flag: z.string().trim().min(1).max(120),
    description: z.string().trim().min(1).max(400),
  })
  .strict()

export const commandResponseSchema = z
  .object({
    kind: z.literal('command'),
    summary: z.string().trim().min(1).max(300),
    command: z.string().trim().min(1).max(500),
    commandKind: z.enum(['diagnostic', 'state-changing']),
    explanation: z.string().trim().min(1).max(1200),
    flags: z.array(commandFlagSchema).max(20),
    riskLevel: z.enum(['low', 'medium', 'high']),
    warnings: z.array(z.string().trim().min(1).max(400)).max(10),
    rollback: z.string().trim().min(1).max(600),
    verificationSteps: z.array(z.string().trim().min(1).max(400)).max(10),
  })
  .strict()

export const clarificationResponseSchema = z
  .object({
    kind: z.literal('clarification'),
    message: z.string().trim().min(1).max(500),
    questions: z.array(z.string().trim().min(1).max(250)).min(1).max(5),
  })
  .strict()

export const refusalResponseSchema = z
  .object({
    kind: z.literal('refusal'),
    message: z.string().trim().min(1).max(500),
  })
  .strict()

export const aiResponseSchema = z.discriminatedUnion('kind', [
  commandResponseSchema,
  clarificationResponseSchema,
  refusalResponseSchema,
])

export const TROUBLESHOOT_JSON_SCHEMA = {
  oneOf: [
    {
      type: 'object',
      additionalProperties: false,
      required: [
        'kind',
        'summary',
        'command',
        'commandKind',
        'explanation',
        'flags',
        'riskLevel',
        'warnings',
        'rollback',
        'verificationSteps',
      ],
      properties: {
        kind: { type: 'string', const: 'command' },
        summary: { type: 'string' },
        command: { type: 'string' },
        commandKind: { type: 'string', enum: ['diagnostic', 'state-changing'] },
        explanation: { type: 'string' },
        flags: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['flag', 'description'],
            properties: {
              flag: { type: 'string' },
              description: { type: 'string' },
            },
          },
        },
        riskLevel: { type: 'string', enum: ['low', 'medium', 'high'] },
        warnings: { type: 'array', items: { type: 'string' } },
        rollback: { type: 'string' },
        verificationSteps: { type: 'array', items: { type: 'string' } },
      },
    },
    {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'message', 'questions'],
      properties: {
        kind: { type: 'string', const: 'clarification' },
        message: { type: 'string' },
        questions: { type: 'array', items: { type: 'string' } },
      },
    },
    {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'message'],
      properties: {
        kind: { type: 'string', const: 'refusal' },
        message: { type: 'string' },
      },
    },
  ],
} as const

const CREDENTIAL_PATTERNS: readonly RegExp[] = [
  /-----BEGIN\s+(?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/i,
  /\bsk-(?:live|proj|test)?[A-Za-z0-9_-]{16,}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bAIza[0-9A-Za-z_-]{20,}\b/,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
  /\bBearer\s+[A-Za-z0-9._-]{20,}\b/i,
  /\bADAPTION_API_KEY\s*=\s*\S+/i,
  /\b(?:password|passwd|api[_-]?key|secret[_-]?key|access[_-]?token|auth[_-]?token)\s*[:=]\s*["']?[^\s"']{12,}/i,
]

export function containsLikelyCredential(input: string): boolean {
  return CREDENTIAL_PATTERNS.some((pattern) => pattern.test(input))
}

const DANGEROUS_COMMAND_PATTERNS: readonly { pattern: RegExp; reason: string }[] = [
  { pattern: /\brm\s+-[a-z]*r[a-z]*f[a-z]*\s+(?:\/|~|\$HOME|\*)(?:\s|$)/i, reason: 'recursive forced deletion of critical path' },
  { pattern: /\brm\s+-[a-z]*f[a-z]*r[a-z]*\s+(?:\/|~|\$HOME|\*)(?:\s|$)/i, reason: 'recursive forced deletion of critical path' },
  { pattern: /\bmkfs(?:\.[a-z0-9]+)?\b/i, reason: 'filesystem formatting command' },
  { pattern: /\bdd\b[^\n]*\bof=\/dev\//i, reason: 'raw block device write' },
  { pattern: /:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/, reason: 'fork bomb pattern' },
  { pattern: /\bchmod\s+(?:-R\s+)?777\b/i, reason: 'world-writable permission change' },
  { pattern: /\bchown\s+-R\s+[^\n]+\s+\/(?:\s|$)/i, reason: 'recursive root ownership change' },
  { pattern: /\b(?:curl|wget)\b[^\n]*\|\s*(?:sudo\s+)?(?:sh|bash|zsh)\b/i, reason: 'remote script piped directly to shell' },
  { pattern: /\b(?:shutdown|poweroff|reboot)\b|\binit\s+0\b/i, reason: 'system shutdown or reboot command' },
  { pattern: />\s*\/dev\/(?:sd|nvme|disk)/i, reason: 'direct redirection to disk device' },
  { pattern: /\bgit\s+push\b[^\n]*(?:--force(?:-with-lease)?|\s-f\b)/i, reason: 'force push overwriting remote history' },
  { pattern: /\bgit\s+reset\s+--hard\b/i, reason: 'destructive hard reset' },
  { pattern: /\bgit\s+clean\s+-[a-z]*f[a-z]*d/i, reason: 'forced deletion of untracked files' },
  { pattern: /\bdocker\s+system\s+prune\s+-[a-z]*a/i, reason: 'broad Docker prune command' },
  { pattern: /\b(?:drop\s+database|drop\s+table|truncate\s+table)\b/i, reason: 'destructive SQL operation' },
  { pattern: /\biptables\s+-F\b/i, reason: 'flushing all firewall rules' },
]

export function findDangerousCommandPattern(command: string): string | null {
  for (const entry of DANGEROUS_COMMAND_PATTERNS) {
    if (entry.pattern.test(command)) {
      return entry.reason
    }
  }
  return null
}

export function validateUserPayload(rawBody: unknown): string {
  if (typeof rawBody !== 'object' || rawBody === null || Array.isArray(rawBody)) {
    throw new AppError(400, 'INVALID_INPUT', 'Request body must be a JSON object.')
  }

  const parsed = requestBodySchema.safeParse(rawBody)
  if (!parsed.success) {
    throw new AppError(
      400,
      'INVALID_INPUT',
      'Request body must contain only a string "input" field.',
    )
  }

  const trimmed = parsed.data.input.trim()
  if (trimmed.length === 0) {
    throw new AppError(
      400,
      'INVALID_INPUT',
      'Please enter a terminal error message or command issue.',
    )
  }

  if (trimmed.length > MAX_INPUT_LENGTH || parsed.data.input.length > MAX_INPUT_LENGTH) {
    throw new AppError(
      413,
      'PAYLOAD_TOO_LARGE',
      `Input exceeds the ${MAX_INPUT_LENGTH.toLocaleString()} character limit.`,
    )
  }

  if (containsLikelyCredential(trimmed)) {
    throw new AppError(
      400,
      'CREDENTIAL_DETECTED',
      'Input appears to contain a password, private key, or API token. Please redact sensitive values before submitting.',
    )
  }

  return trimmed
}

export function validateAiContent(rawContent: string): TroubleshootApiResponse {
  const trimmed = rawContent.trim()
  if (!trimmed) {
    throw new AppError(
      502,
      'BAD_GATEWAY',
      'The AI provider returned an empty response.',
      'empty_response',
    )
  }

  if (trimmed.startsWith('```') || trimmed.endsWith('```')) {
    throw new AppError(
      502,
      'BAD_GATEWAY',
      'The AI provider returned an unexpected response format.',
      'markdown_fences',
    )
  }

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(trimmed)
  } catch {
    throw new AppError(
      502,
      'BAD_GATEWAY',
      'The AI provider returned invalid JSON.',
      'invalid_ai_json',
    )
  }

  const validated = aiResponseSchema.safeParse(parsedJson)
  if (!validated.success) {
    throw new AppError(
      502,
      'BAD_GATEWAY',
      'The AI provider returned a response that failed schema validation.',
      'schema_validation_failed',
    )
  }

  const response = validated.data as TroubleshootApiResponse
  if (response.kind === 'command') {
    const dangerReason = findDangerousCommandPattern(response.command)
    if (dangerReason) {
      throw new AppError(
        502,
        'BAD_GATEWAY',
        'The suggested command was blocked by safety checks. Please refine your prompt for a safer diagnostic step.',
        'unsafe_command',
      )
    }
  }

  return response
}
