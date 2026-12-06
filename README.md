# Hormonaly — Helix API & Integration Reference

> **Applied agentic AI for modern and longevity medicine.** Helix is the graded, cited evidence layer under everything Hormonaly builds.

[![OpenAPI 3.1](https://img.shields.io/badge/OpenAPI-3.1-blue)](https://api.hormonaly.ai/openapi.json)
[![API docs](https://img.shields.io/badge/docs-hormonaly.ai%2Fapi--docs-informational)](https://hormonaly.ai/api-docs)
[![MCP server](https://img.shields.io/badge/MCP-local%20server-purple)](mcp/README.md)

This repository is the public integration reference for partners building on the **Helix API**, plus the source of the **Hormonaly MCP server** (`mcp/`). It contains no proprietary platform code.

The machine-readable [OpenAPI 3.1 spec](https://api.hormonaly.ai/openapi.json) and the [API docs](https://hormonaly.ai/api-docs) are the source of truth. This README summarises them; where they differ, the spec wins.

---

## Table of contents

1. [About Hormonaly](#about-hormonaly)
2. [Quickstart](#quickstart)
3. [Base URLs & authentication](#base-urls--authentication)
4. [Endpoints](#endpoints)
5. [Clinical questions: `POST /helix/query`](#clinical-questions-post-helixquery)
6. [Streaming (SSE)](#streaming-sse)
7. [Follow-ups and conversation threads](#follow-ups-and-conversation-threads)
8. [Async jobs](#async-jobs)
9. [Dossiers, comparisons and protocols](#dossiers-comparisons-and-protocols)
10. [Scribe: clinical notes](#scribe-clinical-notes)
11. [Organization policy, provenance and protocol versions](#organization-policy-provenance-and-protocol-versions)
12. [Clinical safety behaviour](#clinical-safety-behaviour)
13. [Rate limits, token budgets & headers](#rate-limits-token-budgets--headers)
14. [Errors](#errors)
15. [Webhooks](#webhooks)
16. [Plans](#plans)
17. [MCP server](#mcp-server)
18. [Data handling](#data-handling)
19. [Versioning](#versioning)
20. [Getting access & support](#getting-access--support)

---

## About Hormonaly

Hormonaly builds applied agentic AI for modern and longevity medicine, deployed inside healthcare and academic organizations by forward-deployed engineers, in English and Arabic. The work spans three areas that draw on one evidence layer:

| Area | What it is |
|---|---|
| **Education** | AI-native academies on **Perceptors LMS**: courses drafted by agents from your source material and approved by your faculty. |
| **Clinical** | The **Helix API** — graded, cited clinical answers, protocols and safety checks over one REST API — plus **Scribe** clinical notes and the clinician **Workspace**. |
| **Research** | Living systematic reviews and evidence maps, refreshed as new research is published, with physician sign-off on any change to guidance. |

Helix grades evidence with the GRADE framework, A (high certainty) to D (very low certainty); evidence limited to animal or laboratory studies is graded D. Every `[N]` marker in an answer names a citation, and citations are checked when evidence is retrieved and again after the answer is written. The protocol library covers 590+ graded protocols, each with its references and regulatory status.

Hormonaly is an evidence-synthesis and decision-support platform, **not a medical device**. It does not diagnose, prescribe, sell or dispense medication; a licensed clinician makes every clinical decision.

## Quickstart

```bash
curl -X POST https://api.hormonaly.ai/api/v1/helix/query \
  -H "Authorization: Bearer hk_live_..." \
  -H "Content-Type: application/json" \
  -d '{"question": "What monitoring is recommended for men starting testosterone therapy?"}'
```

Set a client timeout of at least **100 s** for buffered calls, or stream (`-H "Accept: text/event-stream"`, up to 155 s), or submit an [async job](#async-jobs).

Fetch the spec:

```bash
curl https://api.hormonaly.ai/openapi.json
```

## Base URLs & authentication

| | URL |
|---|---|
| v1 (Helix, Scribe, Evidence) | `https://api.hormonaly.ai/api/v1` |
| v2 (envelope-normalised catalog & tools) | `https://api.hormonaly.ai/api/v2` |
| OpenAPI 3.1 | `https://api.hormonaly.ai/openapi.json` (also `/api/v1/openapi.json`) |
| Machine-readable summary | `https://api.hormonaly.ai/api/v1/docs` |

Call `api.hormonaly.ai` from your servers. `hormonaly.ai` is the website and may answer server-to-server requests with an HTML 403 page.

Every authenticated request carries:

```
Authorization: Bearer hk_live_...
```

- Keys are issued in the Partner Portal (API & Usage → API Keys). `hk_live_` keys are production; `hk_test_` keys are sandbox (they return `X-Helix-Key-Mode: test`, draw on a separate allowance and are not billed).
- The full key is shown **once**, when it is generated. Store it in your secrets manager; a lost key cannot be recovered — revoke it and generate a new one. Creating a key does not revoke existing keys; revoking one takes effect immediately (`401 invalid_api_key`).
- The Partner Portal itself uses a separate email + password session; that session does not authenticate API calls.
- Request bodies are JSON (`Content-Type: application/json`, otherwise `415`), up to 5 MB (otherwise `413`).

## Endpoints

Paths are relative to the base URL in the first column of the table above. “Public” means no key is required.

| Method & path | What it does | Notes |
|---|---|---|
| `GET /helix/health`, `GET /helix/ping` | Liveness | Public |
| `GET /helix/status` | Aggregated `operational` / `degraded` status | |
| `POST /helix/query` | Clinical question → graded, cited answer (JSON or SSE) | [Details](#clinical-questions-post-helixquery) |
| `POST /helix/jobs`, `GET /helix/jobs/{jobId}` | Async query or scribe job | [Details](#async-jobs) |
| `POST /helix/dossier`, `GET /helix/dossier/{jobId}`, `GET /helix/dossier/{dossierId}/pdf` | Compound evidence dossier (async) and its PDF | Submit: Advanced / Enterprise |
| `POST /helix/compare` | Head-to-head comparison of 2–3 compounds | Advanced / Enterprise |
| `GET /helix/protocols/{compound}` | Protocols for a compound | |
| `GET /helix/protocols/resolve?name=` | Compound name → canonical protocol id | |
| `POST /helix/protocols/batch` | Resolve up to 100 protocols by `slugs` / `ids` / `names` | Unmatched terms in `not_found` |
| `GET /helix/protocols/{id}/versions`, `GET /helix/protocols/{id}/as-of?date=` | Governed version ledger of a protocol | |
| `GET /helix/provenance/{traceId}` | Provenance record of one of your answers | |
| `GET /helix/policy`, `PUT`/`DELETE /helix/policy/draft`, `POST /helix/policy/publish`, `POST /helix/policy/evaluate` | Your organization's answer policy | [Details](#organization-policy-provenance-and-protocol-versions) |
| `GET`/`PUT /helix/webhooks/events` | Opt-in webhook events | |
| `GET /helix/usage` | Usage analytics (requests, tokens, latency, status codes) | Default 30 days, max 90 |
| `GET /helix/openapi.json` | The spec (keyed copy) | |
| `POST /scribe/generate`, `GET /scribe/health` | Clinical note generation | [Details](#scribe-clinical-notes) |
| `GET /evidence`, `GET /evidence/{id}`, `GET /evidence/health` | Curated evidence library (paged with `limit` 1–500 / `offset`) | Must be on your allowlist |
| `GET /api/v2/protocols`, `GET /api/v2/categories` | Protocol catalog and categories in the standard envelope | Public |
| `POST /api/v2/tools/interaction-checker` | Medication ↔ protocol interaction check | |

Responses use the envelope `{ "success": true, "data": …, "meta": … }` and, on error, `{ "success": false, "error": "<code>", "message": "…" }`. `GET /evidence` and `GET /evidence/{id}` return a bare array / object unless paged; authentication, budget and rate-limit rejections carry `error` and `message` without `success`.

## Clinical questions: `POST /helix/query`

```json
{
  "question": "What is the evidence for metformin in polycystic ovary syndrome?",
  "detail_level": "clinical",
  "include_citations": true
}
```

Main fields (see the spec for all of them):

| Field | |
|---|---|
| `question` | Required, up to 10,000 characters |
| `language` | `en` or `ar`. When omitted, a question written mostly in Arabic is answered in Arabic |
| `detail_level` | `clinical` (default) or `summary` (shorter, faster) |
| `verbosity` | `concise` (default) or `standard` |
| `include_citations`, `enrich_citations` | Citation list; optional PubMed metadata enrichment |
| `include_three_lens` | Adds per-lens scoring (see below) |
| `patient_context` | Object describing the patient; tailors dosing, monitoring and safety |
| `history`, `conversation_id` | Follow-up turns ([details](#follow-ups-and-conversation-threads)) |
| `partner_formulary` (≤ 500 entries), `on_formulary_only` | Prefer, or restrict to, your formulary |
| `stream` | `true` for SSE (same as `Accept: text/event-stream`) |
| `bypass_cache` | Force a fresh generation |

Buffered response (abridged):

```json
{
  "success": true,
  "data": {
    "answer": "## Bottom line\n...",
    "grade": "B",
    "confidence": { "score": 72, "level": "medium-high", "factors": ["..."] },
    "citations": [ { "id": 1, "pmid": "...", "title": "...", "year": 2021, "journal": "...", "evidence_level": "..." } ],
    "related_protocols": [ { "id": "...", "title": "...", "grade": "B" } ]
  },
  "usage": { "tokens": 6100, "latency_ms": 7400 }
}
```

- `grade` is the A–D evidence grade, or `null` when the evidence is insufficient. `confidence.score` is 0–100.
- **Citations.** Every `[N]` marker names the citation whose `id` is N; a source is listed once and named once per run of markers.
- **Three-lens scoring** (`include_three_lens: true`): `data.three_lens` has `longevity`, `health_and_disease` and `performance`, each `{ "efficacy": number|null, "safety": number|null }`, plus `overall_recommendation`. Dossier and compare verdicts use `ADOPT`, `CONSIDER`, `WATCH_AND_WAIT`, `AVOID` or `INSUFFICIENT_DATA`.
- **Caching.** A repeated question may be served from cache (`X-Helix-Cache: HIT`): `usage.tokens` is 0 (not billed) and `usage.original_tokens` is the original count.
- **Idempotency.** `Idempotency-Key` (1–255 characters of letters, digits, `_ - . :`; a UUID works) makes a retry of a buffered request return the original response without re-billing; replays carry `Idempotency-Replayed: true`. Reusing a key with a different body returns `422 idempotency_key_reuse_mismatch`. Streams are not replayed.
- **Clarify-first.** A question too vague to answer safely (for example a dose question that names no drug) returns HTTP 200 with `data.clarification_needed: true`, a `data.clarify_reason`, one clarifying question in `data.answer`, empty `citations` and `usage.tokens: 0` (not billed). It never applies to a follow-up turn or when `patient_context` is sent.
- **Refusals.** A refused question returns HTTP 200 with `blocked: true` and a `block_reason` (`safety`, `guardrail`, `guardrail_unavailable` or `tenant_policy`) and is not billed. `guardrail_unavailable` means the safety screen could not give a verdict, so the question was refused rather than answered unscreened — retry after a short delay.

## Streaming (SSE)

Send `Accept: text/event-stream` or `"stream": true`. Named events, in order:

```
event: stage            pipeline milestone
event: agent            routed intent
event: sources          retrieval counts
event: content          answer text deltas (repeated)
event: content_replace  optional: the final, server-checked text replacing what was streamed
event: done             grade, confidence, citations, evidence, citation_check, related_protocols, usage, …
```

`heartbeat` events keep the connection open and an `error` event signals failure. The `done` payload carries the same fields as the buffered `data` object. For `detail_level=clinical`, the first `content` deltas are the answer's `## Bottom line` paragraph. Always render the `content_replace` text (or `done.answer`) as the final answer.

## Follow-ups and conversation threads

- **Stored threads:** send your own `conversation_id` (1–128 characters: letters, digits, `_ - . :`) on `/helix/query` or in a `/helix/jobs` payload. Each answered turn is stored encrypted, readable only by your organization and API key, for 24 hours after the last turn, up to 20 turns. Follow-ups are answered — and safety-screened — in that context. The id is echoed in `data.conversation_id`, the SSE `done` event and `X-Helix-Conversation-Id`; `X-Helix-Conversation-Stored: false` means the turn was not kept.
- **Stateless:** send earlier turns yourself in `history` (oldest first, roles `user` / `assistant`, at most 20 turns). `history` takes precedence over a stored thread.

## Async jobs

```json
POST /helix/jobs
{ "type": "query", "payload": { "question": "What is the evidence for metformin in PCOS?" } }
```

`type` is `query` or `scribe`; `payload` is the same body as `/helix/query` or `/scribe/generate`, with the same limits and endpoint access. The response is `202` with `job_id` and `poll_url`. Poll `GET /helix/jobs/{jobId}` every 2–5 s until `status` is `done` or `failed`. Results are kept for 24 hours. `Idempotency-Key` on submit returns the original `job_id`. Jobs cannot be cancelled once submitted. With a webhook URL set you also receive `job.completed` ([Webhooks](#webhooks)).

## Dossiers, comparisons and protocols

- **`POST /helix/dossier`** `{ "compound": "semaglutide", "language": "en" }` starts an evidence dossier (Advanced / Enterprise) and returns a `job_id`. Poll `GET /helix/dossier/{jobId}` until `status` is `completed` or `failed`; the result carries `title`, `executive_summary`, `citations`, `grade`, `recommendation`, `confidence` (0–100) and `pdf_url`. Reading a dossier is not tier-gated. Dossiers do not emit webhooks.
- **`POST /helix/compare`** `{ "compounds": ["testosterone cypionate", "testosterone enanthate"], "indication": "Hypogonadism" }` compares 2–3 compounds (Advanced / Enterprise).
- **`GET /helix/protocols/{compound}`** returns the compound's protocols with evidence grades, regulatory status and summaries; unknown compounds return 404. Use `GET /helix/protocols/resolve?name=` to get a canonical id first.

## Scribe: clinical notes

```bash
curl -X POST https://api.hormonaly.ai/api/v1/scribe/generate \
  -H "Authorization: Bearer hk_live_..." \
  -H "Content-Type: application/json" \
  -d '{
    "protocols": [ { "name": "Testosterone Cypionate", "dose": "100 mg", "frequency": "weekly", "route": "IM" } ],
    "clinical_context": "Adult male with confirmed hypogonadism presenting for therapy follow-up.",
    "note_format": "soap",
    "lab_values": [ { "name": "Total Testosterone", "value": "550", "unit": "ng/dL" } ]
  }'
```

- `protocols` is required (1–12 items, each with `name` and optional `compound`, `dose`, `frequency`, `route`, `duration`); optional `clinical_context` (≤ 10,000 characters), `lab_values`, `previous_note_context`.
- `note_format`: `soap` (default), `dap` or `narrative`; `language`: `en` (default) or `ar`.
- `stream: true` (or `Accept: text/event-stream`) returns `stage` events, one `content` event with the note, then `done`.
- The response carries `format`, `content`, `sections`, `protocols_summary`, `monitoring_plan`, `disclaimers` and `interaction_alerts`. Every note must be reviewed by a licensed clinician. Supports `Idempotency-Key`.

## Organization policy, provenance and protocol versions

- **Policy.** Publish an organization policy to restrict what Helix answers for your keys (for example, which compounds may be discussed). Precedence is fixed: platform safety, then evidence grading, then your policy — a policy can only restrict. Draft with `PUT /helix/policy/draft`, dry-run with `POST /helix/policy/evaluate` (not billed), then `POST /helix/policy/publish` (live key). The published policy applies to `/helix/query` and query jobs, and to the compounds named in `/helix/compare` and `/helix/dossier` (see the spec for each endpoint); a refused request returns `blocked: true`, `block_reason: "tenant_policy"`.
- **Provenance.** `GET /helix/provenance/{traceId}` (the `x-trace-id` returned with an answer) gives an append-only record of what produced it: content hashes, retrieved PMIDs, the version of each protocol it drew on, the corpus version and the policy version. Cached replays and refused requests have no record.
- **Protocol versions.** `GET /helix/protocols/{id}/versions` lists every reviewed version of a protocol; `GET /helix/protocols/{id}/as-of?date=` returns what it said at a point in time.

## Clinical safety behaviour

Helix is built for licensed professionals. At a high level, its clinical-safety policy is:

- **Doses with context.** A dose question about a named compound is answered with published doses (label, guideline, protocol or published studies), each with its regulatory status, evidence level, source and limitations. Research-use doses are shown for information only, never as a recommendation.
- **Safety holds.** Specific doses are withheld, with a one-line notice and the safety advice kept, when the question, thread or `patient_context` mentions pregnancy, possible pregnancy or trying to conceive; breastfeeding; kidney or liver impairment (study and research-use doses); or a child or adolescent outside a labelled indication.
- **Crisis and harm.** Messages indicating risk of self-harm receive a supportive reply with crisis resources (in the US, call or text 988) instead of an answer. Requests to harm another person or to find vendors for a product are declined.
- **Grounding.** Citations are checked against their sources before and after writing; unsupported claims and markers are removed.

Output augments, and never replaces, the judgment of a licensed healthcare professional.

## Rate limits, token budgets & headers

- **Rate limit:** per partner (all your keys share it), default **60 requests per minute**, fixed 60-second window. Over the limit: `429 rate_limit_exceeded` with `Retry-After` (seconds). Honour it and back off.
- **Monthly token cap:** the tighter of your account's cap and your plan's hard cap. Past it, live keys get `429 monthly_budget_exceeded` (no `Retry-After`; resets on the 1st). Sandbox keys get `429 sandbox_budget_exceeded` when their allowance runs out. You are alerted by email and by the `usage.threshold_reached` webhook at 80% and 100% of included tokens and at the cap.
- **Usage:** each `/helix/query` response has `usage.tokens` and `usage.latency_ms`; `GET /helix/usage` gives totals by day, endpoint, latency percentile and status (`mode=live|test`).

Response headers:

| Header | |
|---|---|
| `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset` | Per-minute limit, remaining, reset (Unix seconds) |
| `Retry-After` | On `429 rate_limit_exceeded` |
| `X-Request-Id` / `x-trace-id` | Quote it to support; use it for provenance |
| `X-Helix-Cache` | `HIT` or `MISS` |
| `X-Helix-Response-Time` | Server-side time |
| `X-Helix-Conversation-Id`, `X-Helix-Conversation-Stored` | Threads |
| `X-API-Version` | API version |
| `Idempotency-Replayed` | `true` on an idempotent replay |

The spec also lists `X-Token-Budget-Limit` / `-Used` / `-Remaining` and `X-Helix-Key-Mode`; treat them as optional and use `GET /helix/usage` for budget tracking.

## Errors

| Status | `error` | Meaning | What to do |
|---|---|---|---|
| 400 | `validation_error`, `invalid_json`, `invalid_conversation_id`, `invalid_pagination` | Malformed or invalid request | Fix it; don't retry as-is |
| 400 | `invalid_idempotency_key` | Key not 1–255 allowed characters | Send a valid key |
| 400 | `prompt_injection` | Instruction-like text in a free-text field | Remove it |
| 401 | `authentication_required` / `invalid_api_key` | Missing, unknown or revoked key | Send a valid `Authorization: Bearer` key |
| 402 | `subscription_unpaid` | Billing needs attention | Update billing |
| 403 | `tier_insufficient` | Dossier / compare on Starter | Upgrade |
| 403 | `endpoint_not_allowed` | Path not on your allowlist | Contact us |
| 403 | `partner_not_active` / `subscription_canceled` | Account pending, suspended or canceled | Contact us |
| 404 | `not_found` / `job_not_found` | Unknown compound, protocol or job | Check the identifier |
| 409 | `idempotency_key_in_flight` | Same key still running | Retry after `Retry-After` |
| 413 | `payload_too_large` | Body over 5 MB | Send less |
| 415 | `unsupported_media_type` | Not `application/json` | Set the content type |
| 422 | `idempotency_key_reuse_mismatch` | Key reused with a different body | Use a fresh key |
| 429 | `rate_limit_exceeded` / `monthly_budget_exceeded` / `sandbox_budget_exceeded` | Rate or token limit | Honour `Retry-After`; see above |
| 500 | `internal_error` | Unexpected error | Retry with exponential backoff (max 3) |
| 502 | `empty_response` | No answer generated | Retry or rephrase |
| 503 | `service_unavailable` / `policy_unavailable` | Temporarily unavailable | Retry with backoff |
| 504 | `gateway_timeout` | Answer did not finish in time | Retry, stream, use `detail_level=summary` or a job |

The spec lists the codes each endpoint can return.

## Webhooks

Set your webhook URL and generate a signing secret (`whsec_…`, shown once) in the Partner Portal (API & Usage → Webhook). URLs must be public HTTPS; redirects are not followed.

| Event | When |
|---|---|
| `job.completed` | A `/helix/jobs` job finished (`status` `done` or `failed`) |
| `usage.threshold_reached` | 80% / 100% of included tokens, or the hard cap |
| `protocol.updated` | Opt-in (`PUT /helix/webhooks/events`): a reviewed protocol version was published (metadata only) |

Deliveries carry `X-Hormonaly-Signature-V2: t=<unix>,v1=<hex>` (HMAC-SHA256 of `${t}.${rawBody}`), `X-Hormonaly-Timestamp`, and the legacy body-only `X-Hormonaly-Signature: sha256=<hex>`. Verify V2 and reject timestamps outside ±5 minutes:

```js
import crypto from "node:crypto";

function verify(secret, rawBody, header) {
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=")));
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(parts.v1 ?? "");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
```

Deduplicate with `X-Hormonaly-Job-Id` (jobs) or `X-Hormonaly-Event-Id`. Delivery: up to 4 attempts (retries after 1 s, 8 s, 64 s) on non-2xx, network error or 10 s timeout. Deliveries are unsigned until you generate a secret.

## Plans

| | API Starter | API Advanced | API Enterprise |
|---|---|---|---|
| Monthly base | $499 | $1,999 | Custom, quoted per deployment |
| Tokens included / month | 5M | 25M | 75M |
| Overage | $100 / 1M tokens | $80 / 1M tokens | Custom volume pricing |
| Hard cap | 10M tokens, then 429 | 75M tokens, then 429 | None |
| `/helix/query`, jobs, protocols, Scribe | Yes | Yes | Yes |
| `/helix/dossier`, `/helix/compare` | No (`403`) | Yes | Yes |

Tier keys in the API are `starter`, `professional` (sold as API Advanced) and `enterprise`. Current prices: [hormonaly.ai/pricing](https://hormonaly.ai/pricing).

## MCP server

`mcp/hormonaly-mcp-server` is an open-source [Model Context Protocol](https://modelcontextprotocol.io) server that exposes Helix and the protocol, compound and evidence catalog as 17 tools to any MCP-compatible client or agent framework. Run it locally (stdio) or self-host its HTTP transport; it authenticates with your partner API key only.

```bash
git clone https://github.com/Hormonaly-ai/hormonaly-public.git
cd hormonaly-public/mcp/hormonaly-mcp-server
npm install && npm run build
HORMONALY_API_KEY=hk_live_... node dist/index.js        # stdio
HTTP_PORT=3100 node dist/index.js                        # Streamable HTTP at /mcp (callers send x-api-key)
```

A hosted remote MCP endpoint is **not yet available**; run the server yourself. Setup, client configuration and the full tool list: [`mcp/README.md`](mcp/README.md).

## Data handling

- Standard plans need no protected health information: don't send patient identifiers. PHI is supported only on enterprise deployments covered by a BAA. See the [Trust Center](https://hormonaly.ai/trust).
- API keys are stored hashed; traffic is encrypted in transit.
- Conversation threads are stored encrypted, scoped to your organization and key, for 24 hours after the last turn; async job results for 24 hours.
- Enterprise deployments can run in Hormonaly's cloud, your VPC or on-premises.

## Versioning

The current version is `/api/v1` (spec `info.version` in `X-API-Version`). `/api/v2` holds envelope-normalised catalog and tool endpoints. Breaking changes ship as a new version; additive fields can appear at any time, so ignore fields you don't recognise.

## Getting access & support

- **Request API access or book a call:** [hormonaly.ai/contact](https://hormonaly.ai/contact) · info@hormonaly.ai
- **API docs:** [hormonaly.ai/api-docs](https://hormonaly.ai/api-docs) · **Pricing:** [hormonaly.ai/pricing](https://hormonaly.ai/pricing) · **Trust Center:** [hormonaly.ai/trust](https://hormonaly.ai/trust) · **Clinical manual:** [hormonaly.ai/manual](https://hormonaly.ai/manual)
- **Partner Portal:** [hormonaly.ai/partner/login](https://hormonaly.ai/partner/login)
- **Security disclosures:** fady@hormonaly.ai, or GitHub private vulnerability reporting on this repository.

---

Hormonaly is an educational and clinical decision-support platform, not a medical device. All output is intended to augment — not replace — the judgment of a licensed healthcare professional.

© Hormonaly. The MCP server in `mcp/` is MIT-licensed (see [`mcp/hormonaly-mcp-server/LICENSE`](mcp/hormonaly-mcp-server/LICENSE)); everything else is all rights reserved.
