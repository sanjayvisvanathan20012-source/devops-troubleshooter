# DevFix

**Safe, structured AI troubleshooting for Linux, macOS, Docker, Git, and networking commands.**

**[Live Demo: devfix-eight.vercel.app](https://devfix-eight.vercel.app)**

[![CI](https://github.com/sanjayvisvanathan20012-source/devops-troubleshooter/actions/workflows/ci.yml/badge.svg)](https://github.com/sanjayvisvanathan20012-source/devops-troubleshooter/actions/workflows/ci.yml)
![React](https://img.shields.io/badge/React-19-0F172A?logo=react&logoColor=38BDF8)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-0F172A?logo=typescript&logoColor=38BDF8)
![Vite](https://img.shields.io/badge/Vite-8-0F172A?logo=vite&logoColor=38BDF8)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-0F172A?logo=tailwindcss&logoColor=38BDF8)
![Zod](https://img.shields.io/badge/Zod-Runtime_Validation-0F172A?logo=zod&logoColor=38BDF8)
![Playwright](https://img.shields.io/badge/Playwright-E2E-0F172A?logo=playwright&logoColor=38BDF8)
![Vercel](https://img.shields.io/badge/Target-Vercel-0F172A?logo=vercel&logoColor=F8FAFC)

---

## Project Overview

DevFix is a full-stack web application built for the **Build with Adaption** hackathon (organized by GDG On Campus IIMT Meerut). Developers paste a terminal error or describe a CLI issue and receive a structured troubleshooting guide containing a single recommended command, diagnostic vs. state-changing classification, risk level, flag explanations, safety warnings, rollback guidance, and verification steps.

The application runs in **Live Mode** (powered by the Adaption Chat Completions API via a server-side endpoint) by default, and includes an explicit **Demo Mode** (`VITE_DEMO_MODE=true`) for deterministic offline previews and automated testing.

## Problem Statement

When debugging Linux, Docker, Git, or networking issues under time pressure, developers often copy opaque one-liners from forums or chat tools without understanding:
- Whether the command is read-only or modifies system state.
- What each flag actually does on Ubuntu/Linux versus macOS.
- How to verify the fix or roll it back if something goes wrong.
- Whether they accidentally pasted credentials into an external prompt.

DevFix addresses these gaps with strict schema validation, safety filtering, least-privilege recommendations, and clear explanations before a user runs anything in their terminal.

## Key Features

- **Structured Troubleshooting Cards**: Displays summary, explanation, single recommended command in a scrollable terminal block, flag-by-flag breakdown, safety warnings, rollback guidance, and verification steps.
- **Safety Classification**: Distinguishes `Read-only diagnostic` from `State-changing` commands and labels risk as `low`, `medium`, or `high`.
- **Clarification & Refusal Handling**: Asks concise follow-up questions when critical details (such as OS or error output) are missing, and declines unrelated or unsafe requests without inventing a command.
- **Four Editable Example Chips**: Quick-start prompts for Linux, Docker, Git, and networking.
- **Clipboard & Keyboard Workflow**: One-click copy with success/failure feedback, `Cmd/Ctrl + Enter` submission, visible focus rings, `aria-live` status announcements, and `prefers-reduced-motion` support.
- **Defense-in-Depth Security**: Server-only API keys, pre-forward credential detection, Zod runtime validation, server-side dangerous-command blocking, emergency kill switch (`ADAPTION_ENABLED=false`), and `vercel.json` security headers.

## Application Screenshots

> Captured in deterministic **Demo Mode** (`VITE_DEMO_MODE=true`) using synthetic sample data.

### Desktop Homepage
![DevFix desktop homepage showing header with Demo Mode badge, four editable example chips, and terminal input form](docs/images/homepage.png)

### Desktop Troubleshooting Result
![DevFix troubleshooting result card displaying read-only diagnostic badge, low risk indicator, ls -l ./deploy.sh command block, flag breakdown, safety warnings, rollback guidance, and verification steps](docs/images/troubleshooting-result.png)

### Mobile Interface (375x812)
![DevFix responsive mobile interface stacked cleanly without horizontal overflow](docs/images/mobile.png)

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS v4, `lucide-react` |
| Backend / API | Vercel-compatible Node.js serverless function (`api/troubleshoot.ts`) + shared `server/` modules |
| AI Provider | Adaption Chat Completions REST API (`qwen3.5-397b`) |
| Validation | Zod (strict request/response runtime schemas + JSON Schema structured output) |
| Linting & Types | `oxlint`, `tsc -b` (project references for `app`, `node`, and `server`) |
| Automated Testing | Node.js built-in test runner (`node:test`) and Playwright Chromium |
| Deployment | Vercel Hobby (production live with active Vercel WAF rate limiting) |

## Architecture

```mermaid
flowchart LR
  User["Browser Client"] --> SPA["React + Vite SPA\n(src/)"]
  SPA -->|"VITE_DEMO_MODE=true"| Demo["Demo Responses\n(src/services/demoData.ts)"]
  SPA -->|"POST /api/troubleshoot"| Handler["Shared HTTP Handler\n(server/handler.ts)"]
  Handler --> Validation["Zod & Safety Filters\n(server/validation.ts)"]
  Handler --> Client["Adaption Client\n(server/adaptionClient.ts)"]
  Client -->|"Bearer Auth (Server-only)"| Adaption["Adaption API\nqwen3.5-397b"]
```

In production, `api/troubleshoot.ts` wraps `server/handler.ts` as a Vercel serverless function. In local development, `vite.config.ts` mounts the **exact same handler** as middleware so frontend and backend run together under a single `npm run dev` command.

See [docs/architecture.md](docs/architecture.md) for the full sequence diagram, timeout lifecycle, and security boundaries.

## Adaption AI Integration

DevFix integrates directly with the **Adaption Chat Completions REST API** (`https://api.prod.adaptionlabs.ai/api/v1/chat/completions`) using the hosted **`qwen3.5-397b`** model:

- **Why Adaption**: Provides an OpenAI-compatible Chat Completions interface with structured JSON output (`response_format: json_schema`), allowing DevFix to enforce strict command/explanation contracts while keeping integration minimal with native `fetch`.
- **Server-side Bearer authentication**: `ADAPTION_API_KEY` is read strictly from `process.env` at runtime—never exposed via `VITE_` variables or client bundles.
- **Structured JSON + Zod validation**: Only `choices[0].message.content` is parsed; Markdown fences, truncated outputs (`finish_reason: "length"`), malformed JSON, and schema mismatches are rejected.
- **DevOps system prompt**: Concise rules instructing the model to treat user input as untrusted data, prefer read-only diagnostics, distinguish Ubuntu/Linux from macOS, explain relevant flags, and cap warnings/verification steps at three each.
- **Cost & reliability bounds**: `4096` `max_tokens` output budget, `60s` full-lifecycle `AbortController` timeout (covering body consumption), and **zero** automatic billable retries.
- **Credential & command protection**: Regex filters reject obvious secrets before forwarding to Adaption and block clearly destructive command patterns regardless of the model's `riskLevel` label.

*Scope note: DevFix uses hosted inference only. It does not use custom model training, AutoScientist, fine-tuning, RAG, or dataset evaluation.*

## Local Installation

### Prerequisites
- Node.js 22+ (tested locally with Node.js 26.8.1 and npm 11.19.0)
- npm
- An Adaption API key (only required for Live Mode; Demo Mode works without any key)

### Steps

```bash
git clone https://github.com/sanjayvisvanathan20012-source/devops-troubleshooter.git
cd devops-troubleshooter
npm install
cp .env.example .env.local
```

Add your `ADAPTION_API_KEY` to `.env.local` for Live Mode (never commit `.env.local`), then start the app:

```bash
# Live mode (serves frontend + local /api/troubleshoot)
npm run dev

# Demo mode (no API key or external requests)
VITE_DEMO_MODE=true npm run dev
```

Open `http://localhost:5173/`.

## Environment Variables

Defined in `.env.example`:

| Variable | Required | Default | Description |
|---|---|---|---|
| `ADAPTION_API_KEY` | Live mode | — | Server-only Adaption API bearer token. Never prefix with `VITE_`. |
| `ADAPTION_MODEL` | No | `qwen3.5-397b` | Hosted model identifier sent to Adaption. |
| `ADAPTION_ENABLED` | No | `true` | Emergency kill switch. Set to `false` to return `503` without calling Adaption. |
| `VITE_DEMO_MODE` | No | `false` (live) | Set to `true` to enable deterministic local Demo Mode. |

## API Usage Example

With `npm run dev` running locally:

```bash
curl -sS -X POST http://localhost:5173/api/troubleshoot \
  -H "Content-Type: application/json" \
  -d '{"input":"Which process is using port 5173 on macOS?"}'
```

Full request constraints, `command`/`clarification`/`refusal` response schemas, and error codes are documented in [docs/api.md](docs/api.md).

## Automated Testing

Automated tests use **mocked** fetch/route responses exclusively and never make live AI calls or consume API credits.

### Install Playwright Chromium (one-time)
```bash
npx playwright install chromium
```

### Run Verification Commands
```bash
npm run typecheck     # TypeScript check across app, node, and server configs
npm run lint          # Oxlint static analysis
npm run build         # Production build (dist/)
npm run test:backend  # Backend unit & integration tests (node:test)
npm run test:e2e      # Playwright Demo Mode + mocked Live Mode suites
```

### Verified Test Counts
- **26 backend tests** (`npm run test:backend`): input validation, credential detection, kill switch, HTTP error mapping, truncation, timeouts (including body consumption), unsafe command rejection, clarification handling, and sanitized diagnostic logging.
- **19 Demo Mode E2E tests** (`playwright test`): homepage, all 4 examples, clipboard copy/failure, clear/reset, loading & stale-response prevention, `3000`-char limit, `Cmd/Ctrl + Enter`, keyboard navigation, and 4 responsive viewports (`375x812`, `768x1024`, `1024x768`, `1440x900`).
- **6 mocked Live Mode E2E tests** (`playwright test -c playwright.live.config.ts`): live command rendering without demo badges, clarification card, sanitized errors, JSON & non-JSON `429` handling with `Retry-After`, and non-JSON `502` handling.
- **51 total automated tests** (distinct from manual live Adaption API verification).

## Security Architecture

Implemented in the repository:
- Server-only secrets (`ADAPTION_API_KEY` never enters `dist/` or `VITE_*`).
- Strict Zod request validation blocking `model`, `endpoint`, and `systemPrompt` overrides.
- Pre-forward regex filter rejecting obvious exposed secrets (`400 CREDENTIAL_DETECTED`).
- Server-side dangerous-command blocker (`rm -rf /`, `mkfs`, `chmod 777`, `curl | bash`, `git reset --hard`, etc.).
- Emergency kill switch (`ADAPTION_ENABLED=false` → immediate `503`).
- `Cache-Control: no-store` on all `/api/*` responses and security headers in `vercel.json` (strict `'self'` CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`).
- Dev-only structured logging that never records prompts, commands, API keys, raw responses, or reasoning content.

See [docs/deployment-security.md](docs/deployment-security.md) for the complete checklist and verified Vercel WAF rate-limiting rule (`5` requests per IP per `60` seconds).

## Engineering Challenges and Lessons

Key incidents resolved during development—including shell environment scope (`401`), response truncation (`max_tokens: 1500` → `4096`, verified subsequently with a live `df -h` retest), Vite 8 process locking, ambiguous accessibility selectors, full-response timeout protection, and serverless rate-limiting trade-offs—are documented in [docs/engineering-lessons.md](docs/engineering-lessons.md).

## Deployment Status

| Item | Status |
|---|---|
| Local frontend, backend handler & security controls | Implemented |
| `vercel.json` security headers configuration | Implemented |
| Automated tests (51 mocked tests) | Passing (local + GitHub Actions CI) |
| Public GitHub repository publication | Published |
| GitHub Actions CI workflow (`.github/workflows/ci.yml`) | Passing (both workflow runs succeeded) |
| Vercel production deployment (`https://devfix-eight.vercel.app`) | Deployed & Live |
| Vercel WAF rate-limit rule (`POST /api/troubleshoot`, 5 req / 60s / IP) | Active & Verified (`HTTP 429` returned after limit) |
| Live Adaption AI response | Verified manually |

## Future Improvements

- Review Adaption billing alerts / hard spend limits and Vercel usage metrics periodically.
- Expand live troubleshooting examples and copy-ready diagnostic follow-up commands.
- Add keyboard-accessible command history stored only in ephemeral React state (never persisted to browser storage).

## Author

- **Sanjay** — [@sanjayvisvanathan20012-source](https://github.com/sanjayvisvanathan20012-source)
- Repository: `devops-troubleshooter`

## Hackathon Acknowledgement

Built for **Build with Adaption**, organized by **GDG On Campus IIMT Meerut**.
