export type BackendErrorCode =
  | 'INVALID_INPUT'
  | 'METHOD_NOT_ALLOWED'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'RATE_LIMITED'
  | 'BAD_GATEWAY'
  | 'SERVICE_UNAVAILABLE'
  | 'GATEWAY_TIMEOUT'
  | 'CREDENTIAL_DETECTED'

export type DiagnosticFailureCategory =
  | 'none'
  | 'disabled'
  | 'missing_api_key'
  | 'timeout'
  | 'network_error'
  | 'auth_failure'
  | 'rate_limited'
  | 'unsupported_structured_output'
  | 'upstream_error'
  | 'invalid_upstream_json'
  | 'missing_choice'
  | 'truncated_response'
  | 'empty_response'
  | 'markdown_fences'
  | 'invalid_ai_json'
  | 'schema_validation_failed'
  | 'unsafe_command'

export class AppError extends Error {
  readonly status: number
  readonly code: BackendErrorCode
  readonly publicMessage: string
  readonly diagnosticCategory?: DiagnosticFailureCategory

  constructor(
    status: number,
    code: BackendErrorCode,
    publicMessage: string,
    diagnosticCategory?: DiagnosticFailureCategory,
  ) {
    super(publicMessage)
    this.name = 'AppError'
    this.status = status
    this.code = code
    this.publicMessage = publicMessage
    this.diagnosticCategory = diagnosticCategory
  }
}

export interface ErrorResponseBody {
  error: {
    code: BackendErrorCode
    message: string
  }
}

export function createErrorResponseBody(
  code: BackendErrorCode,
  message: string,
): ErrorResponseBody {
  return {
    error: {
      code,
      message,
    },
  }
}
