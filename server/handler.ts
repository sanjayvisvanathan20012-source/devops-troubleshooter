import type { IncomingMessage, ServerResponse } from 'node:http'
import { requestTroubleshooting, type AdaptionClientOptions } from './adaptionClient.ts'
import { AppError, createErrorResponseBody } from './errors.ts'
import { MAX_REQUEST_BYTES, validateUserPayload } from './validation.ts'

export interface NodeApiRequest extends IncomingMessage {
  body?: unknown
}

export interface HandlerDependencies {
  clientOptions?: AdaptionClientOptions
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(payload))
}

function readRawBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let totalBytes = 0

    req.on('data', (chunk: Buffer | string) => {
      const buffer = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk
      totalBytes += buffer.length
      if (totalBytes > MAX_REQUEST_BYTES) {
        reject(
          new AppError(
            413,
            'PAYLOAD_TOO_LARGE',
            'Request payload exceeds the allowed size limit.',
          ),
        )
        req.destroy()
        return
      }
      chunks.push(buffer)
    })

    req.on('end', () => {
      resolve(Buffer.concat(chunks).toString('utf8'))
    })

    req.on('error', () => {
      reject(new AppError(400, 'INVALID_INPUT', 'Unable to read request body.'))
    })
  })
}

async function parseJsonBody(req: NodeApiRequest): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > MAX_REQUEST_BYTES) {
        throw new AppError(
          413,
          'PAYLOAD_TOO_LARGE',
          'Request payload exceeds the allowed size limit.',
        )
      }
      try {
        return JSON.parse(req.body)
      } catch {
        throw new AppError(400, 'INVALID_INPUT', 'Request body contains invalid JSON.')
      }
    }
    return req.body
  }

  const rawText = await readRawBody(req)
  if (!rawText.trim()) {
    throw new AppError(400, 'INVALID_INPUT', 'Request body must be a JSON object.')
  }

  try {
    return JSON.parse(rawText)
  } catch {
    throw new AppError(400, 'INVALID_INPUT', 'Request body contains invalid JSON.')
  }
}

export function createTroubleshootHandler(deps: HandlerDependencies = {}) {
  return async function handleTroubleshoot(
    req: NodeApiRequest,
    res: ServerResponse,
  ): Promise<void> {
    try {
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST')
        throw new AppError(
          405,
          'METHOD_NOT_ALLOWED',
          'Only POST requests are supported on this endpoint.',
        )
      }

      const contentTypeHeader = req.headers['content-type']
      const contentType = Array.isArray(contentTypeHeader)
        ? contentTypeHeader[0] ?? ''
        : contentTypeHeader ?? ''

      if (!contentType.toLowerCase().includes('application/json')) {
        throw new AppError(
          415,
          'UNSUPPORTED_MEDIA_TYPE',
          'Content-Type must be application/json.',
        )
      }

      const parsedBody = await parseJsonBody(req)
      const sanitizedInput = validateUserPayload(parsedBody)
      const result = await requestTroubleshooting(sanitizedInput, deps.clientOptions)

      sendJson(res, 200, result)
    } catch (error) {
      if (error instanceof AppError) {
        sendJson(res, error.status, createErrorResponseBody(error.code, error.publicMessage))
        return
      }

      sendJson(
        res,
        500,
        createErrorResponseBody(
          'SERVICE_UNAVAILABLE',
          'An unexpected server error occurred. Please try again later.',
        ),
      )
    }
  }
}
