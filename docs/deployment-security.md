# DevFix Deployment Security Guide (Vercel Hobby)

This document summarizes **implemented repository protections** and **verified Vercel production configuration** for `https://devfix-eight.vercel.app`.

## 1. Implemented Protections (Repository)

- **Server-only secrets**: `ADAPTION_API_KEY`, `ADAPTION_MODEL`, and `ADAPTION_ENABLED` are read only in Node server code (`api/troubleshoot.ts` / `server/adaptionClient.ts`). Zero `VITE_` secrets exist.
- **Emergency kill switch**: Setting `ADAPTION_ENABLED=false` returns HTTP `503` immediately without calling Adaption.
- **Cost & abuse bounds**:
  - 3,000-character input limit (`413` on oversized input)
  - 16,384-byte request body cap (`413`)
  - `4096` `max_tokens` output budget (no `max_completion_tokens` duplication)
  - `60s` `AbortController` timeout covering both headers and response body consumption
  - Zero automatic billable retries on backend or frontend
- **Input & output safety**:
  - Strict Zod request schema blocking overrides of `model`, `endpoint`, or `systemPrompt`
  - Pre-forward regex filter rejecting obvious exposed credentials (`400 CREDENTIAL_DETECTED`)
  - Strict Zod response schema + server-side dangerous-command filter rejecting destructive commands regardless of model `riskLevel`
  - `Cache-Control: no-store` on all `/api/*` responses
  - No logging of prompts, commands, API keys, raw responses, or reasoning content
- **Rate-limit client handling**:
  - Handles HTTP `429` for both JSON and non-JSON (HTML/text) firewall responses
  - Reads `Retry-After` (seconds or HTTP-date) to display human-readable wait guidance
  - Disables submit button while a request is in flight to prevent duplicate submissions
- **Security headers (`vercel.json`)**:
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()`
  - `X-Frame-Options: DENY`
  - `Content-Security-Policy` locked to `'self'` (no inline scripts/styles, `frame-ancestors 'none'`, `object-src 'none'`)
  - `Cache-Control: no-store` on `/api/(.*)`

## 2. Verified Production Configuration (Vercel Dashboard)

> **Status: ACTIVE & VERIFIED** — Deployed to `https://devfix-eight.vercel.app`. Do not rely on in-memory serverless rate limiting.

### Vercel WAF Rate-Limiting Rule

Configured in **Vercel Project → Firewall → Custom Rules** and verified manually (subsequent requests beyond 5 per IP per 60 seconds returned `HTTP 429 Too Many Requests`):

- **Route**: `/api/troubleshoot`
- **Method**: `POST`
- **Counting key**: `IP`
- **Fixed window**: `60 seconds`
- **Request limit**: `5`
- **Action**: `429 Too Many Requests`

### Vercel Environment Variables

Configured in **Vercel Project → Settings → Environment Variables** (never prefixed with `VITE_`):

- `ADAPTION_API_KEY` (Secret, Production & Preview as needed)
- `ADAPTION_MODEL` (`qwen3.5-397b`)
- `ADAPTION_ENABLED` (`true` normally; set to `false` and redeploy as an emergency kill switch to halt upstream AI calls)

### Ongoing Operational Practice

- Maintain billing alerts / hard spend limits in your Adaption account for cost control.
- Review Vercel Hobby function invocation and bandwidth usage periodically.
