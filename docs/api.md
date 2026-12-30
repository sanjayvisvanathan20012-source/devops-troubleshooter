# API Reference

DevFix exposes a single server-side endpoint: `POST /api/troubleshoot`.

## Request

- **Method**: `POST` (all other methods return `405 Method Not Allowed` with `Allow: POST`)
- **Path**: `/api/troubleshoot`
- **Headers**:
  - `Content-Type: application/json` (required; otherwise `415 Unsupported Media Type`)

### Request Body

```json
{
  "input": "Which process is using port 5173 on macOS?"
}
```

### Input Constraints
Validated strictly by `requestBodySchema` and `validateUserPayload()` in `server/validation.ts`:
- Must be a JSON object with **only** the `input` field (extra keys such as `model`, `endpoint`, or `systemPrompt` are rejected with `400`).
- `input` must be a non-empty string after trimming whitespace.
- Maximum length: **3,000 characters** (`413` if exceeded).
- Maximum raw request payload: **16,384 bytes** (`413` if exceeded).
- Obvious credential patterns (private keys, API keys, Bearer tokens, secret assignments) are rejected with `400 CREDENTIAL_DETECTED` before contacting Adaption.

## Responses

All responses include:
- `Content-Type: application/json; charset=utf-8`
- `Cache-Control: no-store`

### 1. Command Response (`200 OK`)

Matches `commandResponseSchema`:

```json
{
  "kind": "command",
  "summary": "Another local process may already be listening on TCP port 5173.",
  "command": "lsof -nP -iTCP:5173 -sTCP:LISTEN",
  "commandKind": "diagnostic",
  "explanation": "On macOS, lsof lists processes currently listening on TCP port 5173 without changing system state.",
  "flags": [
    {
      "flag": "-n",
      "description": "Disables DNS hostname resolution for faster output."
    },
    {
      "flag": "-P",
      "description": "Displays numeric port numbers instead of service names."
    },
    {
      "flag": "-iTCP:5173",
      "description": "Filters sockets to TCP port 5173."
    },
    {
      "flag": "-sTCP:LISTEN",
      "description": "Shows only processes actively listening on the port."
    }
  ],
  "riskLevel": "low",
  "warnings": [
    "This diagnostic command is read-only and does not stop any process.",
    "Verify the owning command before terminating any PID."
  ],
  "rollback": "Not applicable — read-only diagnostic command.",
  "verificationSteps": [
    "Note the PID and COMMAND columns in the output.",
    "After stopping a conflicting process or changing ports, re-run the command and expect empty output."
  ]
}
```

Field constraints enforced by Zod:
- `kind`: `"command"`
- `summary`: 1–300 chars
- `command`: 1–500 chars (also checked against server-side dangerous-command patterns)
- `commandKind`: `"diagnostic" | "state-changing"`
- `explanation`: 1–1200 chars
- `flags`: array (max 20) of `{ flag: 1–120 chars, description: 1–400 chars }`
- `riskLevel`: `"low" | "medium" | "high"`
- `warnings`: array (max 10) of strings (1–400 chars)
- `rollback`: 1–600 chars
- `verificationSteps`: array (max 10) of strings (1–400 chars)

### 2. Clarification Response (`200 OK`)

Returned when essential context is missing. No command is invented. Matches `clarificationResponseSchema`:

```json
{
  "kind": "clarification",
  "message": "Please share a bit more context before I suggest a command.",
  "questions": [
    "Are you running on Ubuntu Linux or macOS?",
    "What exact error message did the terminal print?"
  ]
}
```

Field constraints:
- `kind`: `"clarification"`
- `message`: 1–500 chars
- `questions`: array (1–5) of strings (1–250 chars)

### 3. Refusal Response (`200 OK`)

Returned for unrelated or unsafe requests. No command is invented. Matches `refusalResponseSchema`:

```json
{
  "kind": "refusal",
  "message": "I can only help with safe Linux, macOS, Docker, Git, networking, and DevOps CLI troubleshooting."
}
```

Field constraints:
- `kind`: `"refusal"`
- `message`: 1–500 chars

## Error Format

All errors return a sanitized JSON body (raw upstream errors, prompts, and credentials are never returned):

```json
{
  "error": {
    "code": "INVALID_INPUT",
    "message": "Please enter a terminal error message or command issue."
  }
}
```

### HTTP Status Codes

| Status | Error Code | When Returned |
|---:|---|---|
| `400` | `INVALID_INPUT` | Malformed JSON, non-object body, empty/whitespace `input`, or disallowed extra keys |
| `400` | `CREDENTIAL_DETECTED` | Input matches an obvious secret, token, password assignment, or private key pattern |
| `405` | `METHOD_NOT_ALLOWED` | HTTP method other than `POST` (includes `Allow: POST`) |
| `413` | `PAYLOAD_TOO_LARGE` | Raw body exceeds `16,384` bytes or `input` exceeds `3,000` characters |
| `415` | `UNSUPPORTED_MEDIA_TYPE` | Missing or non-`application/json` `Content-Type` header |
| `429` | `RATE_LIMITED` | Upstream rate limit or Vercel WAF edge rule (`5` requests per IP per `60` seconds) |
| `502` | `BAD_GATEWAY` | Upstream non-JSON, empty content, truncated output (`finish_reason: "length"`), Markdown fences, schema failure, unsupported structured output config, or blocked unsafe command |
| `503` | `SERVICE_UNAVAILABLE` | `ADAPTION_ENABLED=false`, missing `ADAPTION_API_KEY`, upstream `401`/`403` auth failure, or network failure |
| `504` | `GATEWAY_TIMEOUT` | Upstream request or response body consumption exceeded the `60,000ms` timeout |

## Local `curl` Example

With `npm run dev` running locally (and your own `ADAPTION_API_KEY` configured in `.env.local`):

```bash
curl -sS -X POST http://localhost:5173/api/troubleshoot \
  -H "Content-Type: application/json" \
  -d '{"input":"Which process is using port 5173 on macOS?"}'
```

*(Note: when deployed behind Vercel WAF, `429` responses from the edge firewall may return HTML/text instead of JSON and may include a `Retry-After` header. The frontend client handles both formats.)*
