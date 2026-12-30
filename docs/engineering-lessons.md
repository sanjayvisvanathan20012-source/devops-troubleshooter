# Engineering Lessons

This log records real debugging and design incidents encountered while building DevFix, separating **observed facts** from **probable root causes**.

## 1. API Authentication and Shell Environment Scope
- **Problem**: An early direct Node test against the Adaption Chat Completions endpoint returned `HTTP 401: Invalid or revoked API key`.
- **Investigation**: Checking whether `ADAPTION_API_KEY` was defined inside the non-interactive subshell showed it was unset (`KEY_STATUS=UNSET`), because each command session starts fresh and does not inherit exports from an interactive terminal tab.
- **Resolution**: Kept secret loading scoped to `.env.local` (read server-side by Vite `loadEnv` in development and `process.env` in Vercel production) rather than relying on interactive shell exports.
- **Lesson learned**: Always confirm environment variable scope before suspecting key rotation or endpoint configuration. Never pass or paste API keys into chat logs or client code.

## 2. HTTP 401, 403, and Timeout Investigation
- **Problem**: Upstream provider calls can fail with `401`/`403` authentication errors or hang past serverless timeout limits.
- **Investigation**: Verified that passing raw upstream error bodies directly to the browser risks leaking provider details or configuration hints, while failing to map `401`/`403` leaves users with unhelpful messages.
- **Resolution**: Mapped upstream `401` and `403` responses to a sanitized `503 SERVICE_UNAVAILABLE` response, and separated timeout (`504`), rate-limit (`429`), and network errors (`503`) with explicit backend tests.
- **Lesson learned**: Translate provider-specific errors into stable, sanitized HTTP codes at the server boundary so clients never see internal authentication details.

## 3. Model Catalogue and Live Inference Verification
- **Problem**: Needed to confirm that the chosen endpoint and model ID responded reliably before wiring the backend.
- **Investigation**: Prior to Phase 04 backend integration, manual live checks confirmed HTTP `200` responses against the Adaption Chat Completions API with `qwen3.5-397b`.
- **Resolution**: Locked `ADAPTION_ENDPOINT` server-side and kept `ADAPTION_MODEL` configurable via environment variable (defaulting to `qwen3.5-397b`), with zero `VITE_` exposure.
- **Lesson learned**: Verify the provider contract manually once before writing integration code, then rely on mocked automated tests to avoid burning API credits in CI.

## 4. AI Response Truncation (`max_tokens: 1500` → `4096`)
- **Problem**: During a real browser request, DevFix rejected an upstream response with `"The AI response was truncated before finishing."` (triggered by `finish_reason: "length"`).
- **Investigation**: The initial configuration set `max_tokens: 1500` with a `30s` timeout and `json_schema` output. **Probable root cause**: `qwen3.5-397b` can consume internal reasoning tokens (counted against `max_tokens`) before emitting the final JSON in `choices[0].message.content`, exhausting `1500` tokens mid-JSON. Note that raw reasoning content is intentionally never exposed or logged.
- **Resolution**:
  - Increased `max_tokens` from `1500` to `4096` (bounded, without sending `max_completion_tokens` alongside it).
  - Increased the upstream timeout from `30s` to `60s`.
  - Tightened `server/systemPrompt.ts` to request one primary command, short explanations, relevant flags only, max 3 warnings, and max 3 verification steps.
  - Added dev-only structured logging (`upstreamStatus`, `model`, `durationMs`, `finishReason`, token counts including `reasoningTokens`, and sanitized `validationFailure` category).
  - **Subsequent live retest**: After these adjustments, a manual live troubleshooting request returning `df -h` completed successfully.
- **Lesson learned**: Structured output with reasoning-capable models needs both a realistic output budget and concise prompt constraints, paired with token-count telemetry that never logs prompts or raw model text.

## 5. Vite 8 Process Locking (`vite:command-lock`)
- **Problem**: Running Playwright's isolated test server on port `4173` failed when the main Vite dev server was already running on port `5173`, throwing `Found another Vite dev process for this project`.
- **Investigation**: Vite 8 includes a `vite:command-lock` plugin that blocks starting a second dev server instance against the same project directory.
- **Resolution**: Passed `--bypass-lock` **only** inside Playwright's isolated `webServer` configs (`playwright.config.ts` on `4173` and `playwright.live.config.ts` on `4174`), while keeping the main `npm run dev` server lock intact.
- **Lesson learned**: Keep dev-server lock protections enabled for interactive development and bypass them strictly for ephemeral automated test servers bound to dedicated ports.

## 6. Playwright-Managed Chromium Testing
- **Problem**: Attempted browser verification via Chrome DevTools remote debugging failed because `DevToolsActivePort` was not present in the local Chrome profile.
- **Investigation**: Connecting to a user's personal browser instance requires manual remote-debugging flags and couples automated checks to personal browser state.
- **Resolution**: Installed `@playwright/test` and Playwright-managed Chromium (`npx playwright install chromium`), avoiding any changes to the user's Chrome security settings.
- **Lesson learned**: Self-contained, browser-managed test runners are more reliable, isolated, and reproducible in both local development and CI.

## 7. Ambiguous Accessibility Selectors
- **Problem**: In the initial Playwright run, `getByRole('button', { name: 'Troubleshoot' })` failed in strict mode because it matched both the `Troubleshoot` submit button and the `Clear` button (whose `aria-label` was `"Clear terminal input and troubleshooting results"`). A similar collision occurred with `getByText('State-changing')` matching both a badge and the command label.
- **Investigation**: The substring `"troubleshooting"` inside the Clear button's accessible name created an unnecessary name collision.
- **Resolution**: Tightened the Clear button's `aria-label` to `"Clear input and results"` and used `{ exact: true }` on Playwright assertions where exact labels are intended.
- **Lesson learned**: Automated E2E strict-mode failures often catch real WCAG accessible-name ambiguities before users encounter them.

## 8. Full-Response Timeout Protection
- **Problem**: During the Phase 06 security audit, `clearTimeout(timeoutId)` in `server/adaptionClient.ts` ran immediately after `fetch()` resolved—before `await response.json()` or `await response.text()` finished.
- **Investigation**: If the upstream provider returned HTTP headers quickly and stalled while sending the body, the `60s` `AbortController` timer would already be cleared.
- **Resolution**: Moved `clearTimeout(timeoutId)` to an outer `finally` block wrapping both `fetch()` and body consumption, mapping body-read aborts to sanitized HTTP `504`, and added a dedicated backend regression test.
- **Lesson learned**: An HTTP timeout must cover the full response lifecycle, not just initial connection headers.

## 9. Serverless Rate-Limiting Considerations
- **Problem**: An in-memory `Map` rate limiter inside a serverless function cannot reliably enforce global limits across ephemeral Vercel instances.
- **Investigation**: Each cold-started instance keeps isolated memory, allowing requests routed across instances to bypass per-IP caps.
- **Resolution**: Avoided adding a false sense of security with an in-memory `Map`. Configured and verified a Vercel WAF custom rule (`POST /api/troubleshoot`, IP key, 60s fixed window, 5 requests, `HTTP 429` returned on subsequent requests — documented in `docs/deployment-security.md`), added `ADAPTION_ENABLED=false` as a server-side kill switch, and hardened the frontend to handle JSON and non-JSON `429` responses with `Retry-After` guidance.
- **Lesson learned**: Enforce rate limiting at the edge/WAF layer for stateless serverless deployments, and ensure clients degrade gracefully on firewall-generated `429` responses.
