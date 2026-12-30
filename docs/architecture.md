# Architecture

ShellAid separates its browser UI from its AI provider integration using a thin Backend-for-Frontend (BFF) serverless handler. The same `server/handler.ts` logic runs inside both local Vite development middleware and the production Vercel Node.js function so local behavior matches deployment closely.

## System Overview

```mermaid
flowchart LR
  User["Developer Browser"] -->|"Static Assets"| SPA["React + Vite SPA\n(src/)"]
  SPA -->|"Demo Mode\nVITE_DEMO_MODE=true"| Demo["Local Sample Data\n(src/services/demoData.ts)"]
  SPA -->|"Live Mode\nPOST /api/troubleshoot"| Edge["Vercel Edge / WAF\n(Security Headers & Planned Rate Limit)"]
  Edge --> Entry["Vercel Function\n(api/troubleshoot.ts)"]
  SPA -.->|"Local Dev\nPOST /api/troubleshoot"| ViteMW["Vite Local API Middleware\n(vite.config.ts)"]
  Entry --> Handler["Shared HTTP Handler\n(server/handler.ts)"]
  ViteMW --> Handler
  Handler --> Validation["Zod + Safety Filters\n(server/validation.ts)"]
  Handler --> Client["Adaption Client\n(server/adaptionClient.ts)"]
  Client -->|"HTTPS Bearer Auth\nmax_tokens: 4096, 60s timeout"| Adaption["Adaption Chat Completions API\nqwen3.5-397b"]
```

## Request Sequence (Live Mode)

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser (TroubleshooterWorkspace)
  participant S as troubleshootService.ts
  participant H as server/handler.ts
  participant V as server/validation.ts
  participant C as server/adaptionClient.ts
  participant A as Adaption API

  B->>S: submit({ input, signal })
  S->>H: POST /api/troubleshoot { input }
  H->>H: Check method (405), content-type (415), byte cap (413)
  H->>V: validateUserPayload(body)
  Note over V: Strict Zod schema, trim, <= 3000 chars, credential regex filter
  alt Invalid input or credential detected
    V-->>H: AppError (400 / 413)
    H-->>S: Sanitized JSON error (Cache-Control: no-store)
  else Valid input
    H->>C: requestTroubleshooting(input)
    Note over C: Checks ADAPTION_ENABLED kill switch & API key (503)
    C->>A: POST /api/v1/chat/completions (AbortController 60s)
    A-->>C: JSON completion response
    Note over C: Timeout cleared only after body consumption completes
    C->>V: validateAiContent(choices[0].message.content)
    Note over V: No fences, JSON parse, Zod schema, dangerous-command filter
    C-->>H: Validated command / clarification / refusal payload
    H-->>S: 200 JSON (Cache-Control: no-store)
  end
  S-->>B: Render ResultCard, Clarification, Refusal, or Error Alert
```

## Layer Responsibilities

### React Component Architecture (`src/`)
- `src/App.tsx`: Minimal layout shell composing `Header`, `TroubleshooterWorkspace`, and `Footer`.
- `src/components/Header.tsx`: Displays the `ShellAid` wordmark and renders the `Demo Mode` badge **only** when `isDemoMode()` is `true`.
- `src/components/Footer.tsx`: Product attribution and reminder to review commands before running them.
- `src/components/CodeBlock.tsx`: Monospace terminal block with keyboard-focusable horizontal scroll (`overflow-x-auto`) and clipboard copy feedback (`Copied` / `Copy failed`).
- `src/features/troubleshooter/ExampleChips.tsx`: Four editable example prompts covering Linux, Docker, Git, and networking.
- `src/features/troubleshooter/PromptForm.tsx`: Accessible multiline textarea (`maxLength={3000}`), character counter, privacy reminder (mode-aware), `Clear` action, `Troubleshoot` button, and `Cmd/Ctrl + Enter` shortcut.
- `src/features/troubleshooter/ResultCard.tsx`: Structured display for `command` responses including `Sample Demo Result` (demo mode only), `Read-only diagnostic` vs. `State-changing` badge, risk badge (`low`/`medium`/`high`), command block, flag breakdown, warnings, rollback guidance, and verification steps.
- `src/features/troubleshooter/StatusAnnouncement.tsx`: Visually hidden `aria-live="polite"` region for screen-reader state updates.
- `src/features/troubleshooter/TroubleshooterWorkspace.tsx`: Owns local React state (`input`, `status`, `outcome`, `errorMessage`, `announcement`), `AbortController` cancellation, stale-response protection, and scroll/focus management on result transitions (respecting `prefers-reduced-motion`).

### Frontend Service Layer (`src/services/`)
- `src/config/appMode.ts`: Single flag (`import.meta.env.VITE_DEMO_MODE === 'true'`). Production defaults to **live mode** when unset.
- `src/services/demoData.ts`: Isolated sample prompts and curated responses for deterministic demos and automated testing.
- `src/services/troubleshootService.ts`: Unified async entry point (`troubleshootCommand`).
  - In **demo mode**, matches against the four curated scenarios after a short abortable delay (`550ms`). Unmatched prompts return a clear message explaining that live AI is unavailable.
  - In **live mode**, calls `POST /api/troubleshoot`, handles HTTP `429` (JSON and non-JSON) with `Retry-After` parsing, sanitizes non-JSON errors, and never silently falls back to demo responses.

### Backend Modules (`api/` and `server/`)
Keeping business logic in `server/` (outside `api/` and `src/`) prevents Vercel from exposing internal helpers as HTTP routes and keeps them out of the browser bundle.

- `api/troubleshoot.ts`: Thin Vercel serverless entrypoint exporting the default handler.
- `server/handler.ts`: Reusable HTTP handler (`createTroubleshootHandler`) enforcing `POST`, `application/json`, `16,384`-byte body cap, JSON parsing, input validation, sanitized error responses, and `Cache-Control: no-store`.
- `server/adaptionClient.ts`: Adaption Chat Completions client with `ADAPTION_ENABLED` emergency kill switch, runtime Bearer auth, `max_tokens: 4096` (no `max_completion_tokens`), `60s` full-lifecycle `AbortController` timeout, `json_schema` response format, zero automatic retries, and dev-only structured metadata logging.
- `server/systemPrompt.ts`: Concise DevOps troubleshooting rules instructing the model to treat user input as untrusted, prefer read-only diagnostics, distinguish Ubuntu/Linux vs. macOS, return one primary command, and cap warnings/verification steps for token efficiency.
- `server/validation.ts`: Zod request/response schemas, exported JSON Schema for `response_format`, pre-forward credential regex detector, and post-generation dangerous-command blocker.
- `server/errors.ts`: Typed `AppError`, public error codes, and internal `DiagnosticFailureCategory` labels.

### Local Development Middleware (`vite.config.ts`)
During `npm run dev`, a local-only Vite plugin (`shellaid-local-api`) intercepts `/api/troubleshoot`, reads `ADAPTION_API_KEY`, `ADAPTION_MODEL`, and `ADAPTION_ENABLED` from `.env.local` or process environment strictly inside Node, and delegates to `createTroubleshootHandler`. No secrets are exposed via `VITE_` variables or included in `dist/`.

## Timeout Lifecycle
The `60,000ms` `AbortController` timer wraps **both** the upstream `fetch()` call and response body consumption (`response.json()` / `response.text()`). `clearTimeout(timeoutId)` executes only in the outer `finally` block so a slow or stalled upstream body triggers a clean HTTP `504` timeout instead of hanging indefinitely.

## Security Boundaries
1. **Browser boundary**: Untrusted user input; no secrets; no command execution; no `dangerouslySetInnerHTML`; no persistent storage of submitted logs.
2. **Server validation boundary**: Strict Zod schema blocks parameter overrides (`model`, `endpoint`, `systemPrompt`); regex filter rejects obvious credentials before forwarding.
3. **Provider boundary**: Bearer token exists only in server-side `process.env`; upstream auth failures (`401`/`403`) map to sanitized `503` responses without exposing provider details.
4. **AI output boundary**: Model responses are treated as untrusted text. Only `choices[0].message.content` is parsed; `finish_reason: "length"` (truncation), Markdown fences, invalid JSON, schema mismatches, and dangerous command patterns are rejected with HTTP `502`.

## Demo vs. Live Mode
| Aspect | Demo Mode (`VITE_DEMO_MODE=true`) | Live Mode (Default) |
|---|---|---|
| Data source | Local `src/services/demoData.ts` | `POST /api/troubleshoot` → Adaption API |
| Header badge | `Demo Mode` visible | Hidden |
| Result badge | `Sample Demo Result` visible | Hidden |
| Privacy notice | Notes input stays local | Notes requests are processed by Adaption |
| Unknown queries | Explicit Demo Mode error | Processed by Adaption (`command`, `clarification`, or `refusal`) |
| Fallback behavior | No network call | No silent fallback to demo data |
