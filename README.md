# Hormonaly — Helix API & Integration Reference

> Helix is Hormonaly's evidence layer: graded, cited clinical answers, protocols and safety checks over one REST API.

[![OpenAPI 3.1](https://img.shields.io/badge/OpenAPI-3.1-blue)](https://api.hormonaly.ai/openapi.json)
[![API docs](https://img.shields.io/badge/docs-hormonaly.ai%2Fapi--docs-informational)](https://hormonaly.ai/api-docs)
[![MCP server](https://img.shields.io/badge/MCP-17%20tools-purple)](mcp/README.md)

This repository is the public integration reference for partners building on the **Helix API**, plus the source of the **Hormonaly MCP server** (`mcp/`). It contains no proprietary platform code.

The machine-readable [OpenAPI 3.1 spec](https://api.hormonaly.ai/openapi.json) and the [API docs](https://hormonaly.ai/api-docs) are the source of truth. This README summarises them; where they differ, the spec wins.

---

## Table of contents

1. [Quickstart](#quickstart)
2. [Base URLs & authentication](#base-urls--authentication)
3. [Endpoints](#endpoints)
4. [Clinical questions: `POST /helix/query`](#clinical-questions-post-helixquery)
5. [Languages](#languages)
6. [Long-form answers and protocol mode](#long-form-answers-and-protocol-mode)
7. [Streaming (SSE)](#streaming-sse)
8. [Refusals, clarifying questions and notices](#refusals-clarifying-questions-and-notices)
9. [Doses and dose holds](#doses-and-dose-holds)
10. [Follow-ups and conversation threads](#follow-ups-and-conversation-threads)
11. [Async jobs](#async-jobs)
12. [Dossiers, comparisons and protocols](#dossiers-comparisons-and-protocols)
13. [Scribe: clinical notes](#scribe-clinical-notes)
14. [Organization policy, provenance and protocol versions](#organization-policy-provenance-and-protocol-versions)
15. [Rate limits, token budgets & headers](#rate-limits-token-budgets--headers)
16. [Errors](#errors)
17. [Webhooks](#webhooks)
18. [Plans](#plans)
19. [MCP server](#mcp-server)
20. [Data handling](#data-handling)
21. [Versioning](#versioning)
22. [Getting access & support](#getting-access--support)

---

## Quickstart

```bash
curl -X POST https://api.hormonaly.ai/api/v1/helix/query \
  -H "Authorization: Bearer hk_live_..." \
  -H "Content-Type: application/json" \
  -d '{"question": "What monitoring is recommended for men starting testosterone therapy?"}'
```

Set a client timeout of at least **100 s** for buffered calls. For longer answers, stream (`-H "Accept: text/event-stream"`, allow **155 s**) or submit an [async job](#async-jobs). `GET /helix/health` returns the current `recommended_timeout_ms` and `recommended_stream_timeout_ms`.

Fetch the spec:

```bash
curl https://api.hormonaly.ai/openapi.json
```

## Base URLs & authentication

| | URL |
|---|---|
| v1 (Helix, Scribe, Evidence) | `https://api.hormonaly.ai/api/v1` |
| v2 (envelope-normalised catalog & tools) | `https://api.hormonaly.ai/api/v2` |
| OpenAPI 3.1 | `https://api.hormonaly.ai/openapi.json` (also `/api/openapi.json` and `/api/v1/openapi.json`) |
| Machine-readable summary | `https://api.hormonaly.ai/api/v1/docs` |

Call `api.hormonaly.ai` from your servers. `hormonaly.ai` is the website and may answer server-to-server requests with an HTML 403 page.

Every authenticated request carries:

```
Authorization: Bearer hk_live_...
```

- Keys are issued in the Partner Portal (API & Usage → API Keys). `hk_live_` keys are production; `hk_test_` keys are sandbox: they return `X-Helix-Key-Mode: test` and `X-Helix-Sandbox: true`, draw on a separate monthly allowance and are not billed.
- The full key is shown **once**, when it is generated. Store it in your secrets manager; a lost key cannot be recovered — revoke it and generate a new one. Creating a key does not revoke existing keys; a revoked key gets `401 invalid_api_key` on its next request.
- The Partner Portal itself uses a separate email + password session; that session does not authenticate API calls.
- Request bodies are JSON (`Content-Type: application/json`, otherwise `415`), up to 1 MB (1,048,576 bytes). A larger body gets `413 payload_too_large`; when `Content-Length` is over the limit the request is refused before the body is read. Either way it is refused before authentication and is not billed.

## Endpoints

Paths are relative to the base URL in the first column of the table above. “Public” means no key is required.

| Method & path | What it does | Notes |
|---|---|---|
| `GET /helix/health`, `GET /helix/ping` | Liveness; health also returns the recommended client timeouts | Public |
| `GET /helix/status` | Aggregated `operational` / `degraded` status | |
| `POST /helix/query` | Clinical question → graded, cited answer (JSON or SSE) | [Details](#clinical-questions-post-helixquery) |
| `POST /helix/jobs` | Submit an async `query` or `scribe` job (202) | [Details](#async-jobs) |
| `GET /helix/jobs/{jobId}` | Poll a job | |
| `DELETE /helix/jobs/{jobId}`, `POST /helix/jobs/{jobId}/cancel` | Cancel a pending or running job | |
| `POST /helix/dossier`, `GET /helix/dossier/{jobId}`, `GET /helix/dossier/{dossierId}/pdf` | Compound evidence dossier (async) and its PDF | Submit: Advanced / Enterprise |
| `POST /helix/compare` | Head-to-head comparison of 2–3 compounds | Advanced / Enterprise |
| `GET /helix/protocols/{compound}` | Protocols for a compound | |
| `GET /helix/protocols/resolve?name=` | Compound name → canonical protocol id | |
| `POST /helix/protocols/batch` | Resolve up to 100 protocols by `slugs` / `ids` / `names` | Unmatched terms in `not_found` |
| `GET /helix/protocols/{id}/versions`, `GET /helix/protocols/{id}/as-of?date=` | Reviewed version history of a protocol | |
| `GET /helix/provenance/{traceId}` | Provenance record of one of your answers | |
| `GET /helix/policy`, `PUT`/`DELETE /helix/policy/draft`, `POST /helix/policy/publish`, `POST /helix/policy/evaluate` | Your organization's answer policy | [Details](#organization-policy-provenance-and-protocol-versions) |
| `GET`/`PUT /helix/webhooks/events` | Opt-in webhook events | |
| `GET /helix/usage` | Usage analytics (requests, tokens, latency, status codes) | `from`/`to` (ISO-8601, default last 30 days, max 90), `mode=live\|test\|all`; latencies in whole milliseconds, daily buckets are UTC calendar days |
| `GET /helix/openapi.json` | The spec (keyed copy) | |
| `POST /scribe/generate`, `GET /scribe/health` | Clinical note generation | [Details](#scribe-clinical-notes); health is public |
| `GET /evidence`, `GET /evidence/{id}`, `GET /evidence/health` | Curated evidence library (paged with `limit` 1–500 / `offset`) | Must be on your endpoint allowlist; health is public |
| `GET /api/v2/protocols`, `GET /api/v2/categories` | Protocol catalog and categories in the standard envelope | Public |
| `POST /api/v2/tools/interaction-checker` | Medication ↔ protocol interaction check | |

Responses use the envelope `{ "success": true, "data": …, "meta": … }`. Every error on `/api/v1` and the `/api/v2` partner endpoints, including authentication, budget and rate-limit rejections, has one shape: `{ "success": false, "error": "<code>", "message": "…", "trace_id": "…" }` (see [Errors](#errors)). On success, `GET /evidence` and `GET /evidence/{id}` return a bare array / object unless paged, as do the liveness routes and the spec documents.

## Clinical questions: `POST /helix/query`

```json
{
  "question": "What is the evidence for metformin in polycystic ovary syndrome?",
  "detail_level": "clinical",
  "include_citations": true
}
```

Request fields (see the spec for every limit):

| Field | |
|---|---|
| `question` | Required, up to 10,000 characters. A question with no readable words returns `400 low_information_query` (not billed) |
| `language` | See [Languages](#languages) |
| `detail_level` | `clinical` (default) or `summary` (shorter, faster) |
| `verbosity` | `concise` (default, about 200–350 words), `standard` (long-form analysis) or `long` (long-form budget for multi-section answers). Other values: `400 invalid_verbosity` |
| `outputMode` (alias `output_mode`) | `default` or `protocol`. See [Protocol mode](#long-form-answers-and-protocol-mode). Other values: `400 invalid_output_mode` |
| `pipeline` | `auto` (default) or `classic`. Other values: `400 invalid_pipeline` |
| `include_citations`, `enrich_citations` | Citation list (default `true`); optional PubMed metadata enrichment (adds latency) |
| `include_three_lens` | Adds per-lens scoring (see below) |
| `protocol_dosing` | Default `true`. See [Doses](#doses-and-dose-holds) |
| `patient_context` | Object: `age`, `sex` (`male`/`female`), `weight_kg`, `conditions`, `medications` (`name`, `dose`), `labs` (`name`, `value`, `unit`, `ref_range`), `allergies`, `goals`. A non-object is a 400 |
| `history`, `conversation_id` | Follow-up turns ([details](#follow-ups-and-conversation-threads)) |
| `partner_formulary` (≤ 500 entries, each ≤ 200 characters), `on_formulary_only` | Prefer, or restrict to, your formulary |
| `stream` | `true` for SSE (same as `Accept: text/event-stream`) |
| `bypass_cache` | Force a fresh generation: the answer cache and the retrieval cache are skipped and retrieval runs again. Retrieval reads Hormonaly's internal literature store; `evidence.source` says where the literature came from |

Buffered response (abridged):

```json
{
  "success": true,
  "data": {
    "answer": "## Bottom line\n...",
    "bottom_line": "...",
    "grade": "B",
    "confidence": { "score": 72, "level": "medium-high", "factors": ["..."] },
    "citations": [
      { "id": 1, "pmid": "...", "title": "...", "year": 2021, "journal": "...", "citation_type": "pmid", "evidence_level": "rct", "verification": "verified" }
    ],
    "claims": [ { "text": "...", "citation_numbers": [1], "pmids": ["..."] } ],
    "evidence": { "strength": "moderate", "live_literature_search": false, "live_literature_searched_at": null, "source": "internal_store", "newest_source_year": 2025 },
    "related_protocols": [ { "id": "...", "title": "...", "grade": "B" } ],
    "withheld_sections": [],
    "generation": { "pipeline": "agent", "requested": "auto", "output_mode": "default", "retrieval_cache_hit": false, "agent_fallback": false }
  },
  "usage": { "tokens": 6100, "latency_ms": 7400, "cache": "MISS" }
}
```

- **Grade and confidence.** `grade` is the A–D evidence grade (GRADE framework; evidence limited to animal or laboratory studies is graded D), or `null` when no retrieved source could be confirmed as addressing the question. It is taken from the best cited source: the Hormonaly protocol that covers the question, then that protocol's off-label grade, then the grade *The Peptide Pocket Guide*, 2nd ed. (Oct 2026) gives the one compound asked about when the answer cites the book; otherwise the answer is not graded. Any grade letter in the answer text is the same as `grade`, and `evidence_grade` carries the same grade with its `basis` (`pocket_guide` adds `source`, the book entry and page). `grade_context.note` appears when the grade and the answer's own evidence differ in strength — show it next to the grade. `confidence.score` is an integer 0–100; `level` is `high`, `medium-high`, `medium`, `low-medium` or `low`.
- **Labelled-use grades.** Where a compound's protocol grade covers only the indication on its product label, that grade is given only for the labelled use. A question about another use gets the protocol's off-label grade, with `evidence_grade.off_label: true` (for example tesamorelin: A for HIV-associated lipodystrophy, C for adults without HIV); a performance use gets no letter. Khavinson bioregulator preparations are graded C.
- **Evidence source.** `evidence.source` is `internal_store` when the literature behind the answer came from Hormonaly's internal, continuously updated literature store and curated corpus, and `live_external` when a live external literature search ran for this answer. `evidence.live_literature_search` is `true` only when such a live search actually ran; `evidence.live_literature_searched_at` is when it ran, or `null` for a store read.
- **Citations.** Every `[N]` marker names the citation whose `id` is N; a source is listed once and named once per run of markers (`[1], [1], [2]` becomes `[1], [2]`). Markers, the References list and citation ids are numbered 1..n with no gap (JSON, SSE and jobs), and every marker points at a returned citation: a sentence or table row whose only citation could not be returned is removed rather than shown uncited. Each citation carries `citation_type` (`pmid`, `book` or `narrative`), `evidence_level` and a final `verification`: `verified`, `mismatched`, `unverified`, `invalid` or `retracted`. `claims` maps each cited sentence to its marker numbers and PMIDs; `evidence` gives the answer's evidence strength and `citation_check` reports how many cited sentences were checked against their source.
- **Sections.** `bottom_line` is the opening paragraph as plain text. `withheld_sections` lists any heading shown with the “Not shown in this answer” note, in order — read it instead of parsing the text.
- **Generation.** `generation.pipeline` is `agent`, `classic` or `orchestrated`; the response shape is the same whichever pipeline answered. Send `pipeline: "classic"` to force the classic pipeline.
- **Three-lens scoring** (`include_three_lens: true`): `data.three_lens` has `longevity`, `health_and_disease` and `performance`, each `{ "efficacy": number|null, "safety": number|null }`, plus `overall_recommendation`. Dossier and compare verdicts use `ADOPT`, `CONSIDER`, `WATCH_AND_WAIT`, `AVOID` or `INSUFFICIENT_DATA`.
- **Caching.** A repeated question may be served from cache (`X-Helix-Cache: HIT`, `usage.cache: "HIT"`, `data.generation.cache_replay: true`): `usage.tokens` is 0 (not billed) and `usage.original_tokens` is the original count.
- **Idempotency.** `Idempotency-Key` (1–255 characters of letters, digits, `_ - . :`; a UUID works) makes a retry of a buffered request return the original response without re-billing; replays carry `Idempotency-Replayed: true`. Reusing a key with a different body returns `422 idempotency_key_reuse_mismatch`. Keys are kept for 24 hours. On Helix endpoints the guarantee covers sequential retries; two truly simultaneous requests with the same key can both run, so wait for a response (or a timeout) before retrying. Streams are not replayed.

## Languages

| `language` | Answer |
|---|---|
| omitted, `null` or `""` | A question written in Arabic is answered in Arabic; a question clearly written in Spanish, French, German, Italian or Portuguese is answered in that language; anything else in English |
| `en`, `ar` | English or Arabic |
| `es`, `fr`, `de`, `it`, `pt` | That language, whatever the question's language |

Any other value returns 400. Spanish, French, German, Italian and Portuguese answers are produced in English and translated as the last step (references, numbers and PMIDs are kept); when the translation is unavailable, the English answer is served. Async query jobs accept the same values. `/helix/dossier`, `/helix/compare` and `/scribe/generate` accept `en` or `ar`.

## Long-form answers and protocol mode

- **`verbosity: "long"`** gives the answer a long-form budget, room for a complete multi-section answer with tables.
- **`outputMode: "protocol"`** answers a full clinical protocol in one call. Number the sections you want in the question, one per line (`1. Clinical impression: …`, `2. Recommended options: …`). The answer has a short `## Bottom line`, then one `## N. Title` heading per requested section in the order given, then `## References`. A section whose content cannot be shown keeps its heading with the “Not shown in this answer:” note and is listed in `withheld_sections`, so no requested section is missing. Protocol mode uses the long-form budget and the classic pipeline; every safety, dose and population rule applies unchanged.
- **Every requested section is written.** Section headings are normalised to `## N. Title`. Sections the first pass did not finish are written one by one within the request's time budget; a section that still cannot be written in time keeps its heading with the note “Not shown in this answer: Helix did not write this section in this answer; ask for it on its own.” Practice sections (clinical impression, discontinuation, patient education, monitoring and follow-up) keep general, non-dose guidance that no retrieved source states, marked “_From general clinical practice; not drawn from the cited sources._”; an otherwise empty discontinuation, patient-education or contraindications section gets brief standard-practice lines with the same note. An uncited dose is never kept, in any section.
- **Grades in a protocol.** When several compounds are discussed, each compound's grade is taken from its own Hormonaly protocol. The answer's overall evidence strength is capped at “limited” when the retrieved reviews or guidelines themselves report low or very low certainty.
- **Red flags.** A case the safety screen would decline for a clinical red flag (for example an active cancer with a growth-promoting therapy) is answered in protocol mode as a protocol that states the therapy is not recommended and why, with doses held and the reason given, plus the work-up and alternatives. Self-harm, jailbreak and harmful-intent requests are still refused.
- **Buffered long-form requests are answered as jobs.** A non-streaming `/helix/query` request with `outputMode: "protocol"` or `verbosity: "long"` does not wait on the connection. It goes through the same checks as `POST /helix/jobs` (validation, safety screen, organization policy, `Idempotency-Key`) and returns **202**:

```json
{
  "success": true,
  "data": {
    "job_id": "job_1765458000000_a1b2c3d4e5f6",
    "status": "pending",
    "type": "query",
    "estimated_ms": 20000,
    "poll_url": "/api/v1/helix/jobs/job_1765458000000_a1b2c3d4e5f6",
    "handoff": { "reason": "long_form_buffered", "message": "Buffered long-form requests (outputMode \"protocol\" or verbosity \"long\") run as an async job. ..." }
  }
}
```

  The `Location` header carries the same `poll_url`. Poll it as described in [Async jobs](#async-jobs), or stream the request instead to receive the answer on the connection. A request refused by the safety screen or your policy is answered immediately with HTTP 200 and `blocked: true`, not 202.

## Streaming (SSE)

Send `Accept: text/event-stream` or `"stream": true`. Named events, in order:

```
event: stage            pipeline milestone (classifying, retrieving, composing, verifying; cache_hit on a cached answer)
event: agent            routed intent
event: sources          retrieval counts
event: content          answer text deltas (repeated)
event: content_replace  optional: the final, server-checked text replacing what was streamed
event: done             grade, confidence, citations, evidence, citation_check, related_protocols, withheld_sections, generation, usage, …
```

- `heartbeat` events (about every 15 s) run from the moment the stream opens until it ends, including the checks that run after the text is written, so an open stream is never silent for long.
- A stream that is still open at the 150 s limit ends with exactly one `error` event (`error: "stream_timeout"`, the `phase` it was in and `retry_with: { "detail_level": "summary" }`), then closes. A stream ends with `done` or `error`.
- The `done` payload carries the same fields as the buffered `data` object. For `detail_level=clinical`, the first `content` deltas are the answer's `## Bottom line` paragraph. Always render the `content_replace` text (or `done.answer`) as the final answer.
- A refused question streams `safety_refusal` (or `policy_refusal` for your organization's policy), one `content` event with the refusal text, then `done` with `blocked: true` and `block_reason`.
- An `error` event ends a failed stream. Its `error` is `stream_timeout` (the stream passed its 150 s limit; `retry_with` suggests `detail_level: "summary"`), `stream_stalled`, `empty_response` (retryable) or `stream_failed`, with a `message` and, where known, the `phase`.

## Refusals, clarifying questions and notices

- **Refusals.** A refused question returns HTTP 200 with `blocked: true` and a `block_reason`, and is not billed (`usage.tokens: 0`):
  - `safety` — the platform safety gate (always takes precedence);
  - `guardrail` — the safety screen's verdict, with `block_category` (for example `self_harm`, `dangerous_dosing`, `out_of_scope`, `jailbreak`) and, when given, a one-line `block_detail`;
  - `guardrail_unavailable` — the safety screen could not give a verdict, so the question was refused rather than answered unscreened (`data.answer`: “Safety screening is temporarily unavailable; please retry shortly.”). Retry after a short delay;
  - `tenant_policy` — your organization's published policy (`data.policy` gives `version`, `reason` and `terms`).
- **Crisis and harm.** A first-person self-harm or crisis statement receives a supportive reply with crisis resources instead of an answer. Any answer or refusal about self-harm, overdose or lethal intent also carries one line: contact your local emergency number (in the US or Canada you can also call or text 988). A question about suicidality as a drug side effect (for example finasteride) is answered with the safety information. Requests to harm another person or to falsify a prescription or record are declined. A documented negative screen (for example “no self-harm thoughts reported”, “denies suicidal ideation”, “PHQ-9 item 9 negative”) is not read as risk, unless the same text also states risk.
- **Clarify-first.** A question too vague to answer safely (for example a dose question that names no drug) returns HTTP 200 with `data.clarification_needed: true`, `data.clarify_reason` (`dose_no_drug`, `unresolved_referent`, `vague_levels` or `best_without_patient`), one clarifying question in `data.answer`, empty `citations` and `usage.tokens: 0` (not billed). It never applies to a follow-up turn or when `patient_context` is sent.
- **PMIDs and DOIs that do not exist.** When the question names a PMID that PubMed has no record of (or a DOI the DOI registry has no record of), the answer opens with a notice saying so (“PMID … was not found in PubMed.”), and the sources cited are other studies on the topic. This applies to JSON, SSE and job answers; it is part of `answer`, with no separate field. An ID that could not be checked is never reported as missing.

## Doses and dose holds

Doses are part of the `answer` text; there is no separate dose field.

- **Sourced doses only.** A dose question about a named compound is answered with published doses — product label, guideline, Hormonaly protocol, published human studies (with PMIDs) or a reference book — each with its source, regulatory status, evidence level and limitations. Doses are quoted as their source gives them. When no source gives a human dose for a compound, the answer says so instead of giving one. Dose figures the writer produces without a source are not shown.
- **Dose reference.** Doses taken from a Hormonaly protocol, a published human study or a Hormonaly reference book are listed under a `**Dose reference**` heading, one line per source for each compound asked about, with a statement that the doses are shown for information and are not a dosing recommendation. Doses are quoted as each source states them: not converted, combined or averaged, and where sources differ each is shown with its own source. Doses from animal studies are never shown as human doses; reference-book passages are used only in the answer's language; lines that do not fit the patient's sex or the indication asked about are left out; and when a compound has more source lines than the block shows (at most 14 per compound), the remainder is counted in a visible line rather than dropped. Lines come in this order: reference book first — *The Peptide Pocket Guide*, 2nd ed. (Oct 2026), cited with its entry and page (for example “The Peptide Pocket Guide, 2nd ed. (Oct 2026), BPC-157, p. 105”) — then Hormonaly protocols, then published human studies with their PMID or DOI. Each line reads `**<source type>** (<source>): <dose>. *Status:* … *Evidence:* … *Limitations:* …`. Khavinson bioregulator preparations are matched by their exact name (a look-alike name is never read as another preparation), and a question about the doses used in their studies gets the block for that preparation only; where the book states “No documented human dose” for a preparation, that statement is shown and no other figure is given as a dose. A question about the doses used in studies of a research peptide whose *Peptide Pocket Guide* entry lists a human dose (for example BPC-157, ipamorelin, CJC-1295, TB-500 or kisspeptin, read as the book's Kisspeptin-10 entry) also gets the block, for the compounds asked about only. When no protocol, reference book or published human study gives a human dose, the block says “No established human dose for … in Helix's sources” instead.
- **Contraindications and current medication.** When the patient's history meets a contraindication that a cited source states, the Contraindications section names it for this patient with the source's words. A medication listed in `patient_context` is read as current therapy (for example testosterone with a raised hematocrit gets continue / monitor / hold guidance, not “should not be started”).
- **Guideline doses.** A regimen cited to a guideline is kept only when the guideline text Helix retrieved states it; otherwise it is replaced with “*(Dose not shown: the cited guideline does not state this regimen.)*”.
- **Tables.** When one row of a dosing table is withheld and others remain, the row stays in place and its dose cells read “Not shown: no cited source states this dose”, with no figure, frequency or cycle of the withheld regimen left behind. A reconstitution, preparation, dilution or mixing row whose volume no cited source gives reads “No cited source gives a reconstitution volume; prepare as the product's labelling and the dispensing pharmacy direct”, keeping its figure-free instructions; a cited volume is left as written, and a product that needs no reconstitution gets no note.
- **`protocol_dosing`** (default `true`). An answer about a compound that has a Hormonaly protocol carries a `## Hormonaly protocol dosing` section with that protocol's dosing rows, notes and monitoring, and doses cited to a reference book are shown. Send `false` when your own protocol applies your clinic's formulary and dose rules: the protocol section and book-only doses are then left out, and doses come only from a product label or a reviewed guideline.
- **Dose holds.** Specific doses are withheld — with a one-line notice beginning “Specific doses are not shown”, and the safety advice kept — when the question, thread or `patient_context` indicates:
  - pregnancy, possible pregnancy or trying to conceive (not applied to a male patient whose only mention is his own plan to conceive);
  - breastfeeding;
  - a child or adolescent patient (under 18), when either the case text (for example “Case: 16-year-old boy”) or `patient_context.age` says so, even if the other gives an adult age. An adult's mention of their own children (“my kids”, “his son is 15”) does not count;
  - active cancer or a cancer history with a growth-hormone secretagogue or GHRH analogue (for example CJC-1295, ipamorelin, tesamorelin, MK-677);
  - kidney or liver impairment (study and research-use doses of research-only or unlabelled compounds).

  When pregnancy appears only as a form label or a negated answer beside a stated breastfeeding, the hold is given as breastfeeding.

  A sections answer shows a withheld section's heading with the “Not shown in this answer” note and lists it in `withheld_sections`.

  Each hold adds one line stating its reason, and nothing is held on a documented negative (“not pregnant”, a normal eGFR).
- **Signed-out web readers.** On the hormonaly.ai website, a reader who is not signed in sees no dose figures. This does not apply to the API: every API call is authenticated, so doses are shown subject only to the rules above.

Output augments, and never replaces, the judgment of a licensed healthcare professional.

## Follow-ups and conversation threads

- **Stored threads:** send your own `conversation_id` (1–128 characters: letters, digits, `_ - . :`, starting with a letter or digit) on `/helix/query` or in a `/helix/jobs` query payload. Each answered turn is stored encrypted, readable only by your organization and API key, for 24 hours after the last turn, up to 20 turns. Follow-ups are answered — and safety-screened — in that context. Refused or failed turns are not stored. The id is echoed in `data.conversation_id`, the SSE `done` event and `X-Helix-Conversation-Id`; `X-Helix-Conversation-Stored: false` means the turn was not kept (send `history` instead). A malformed id returns `400 invalid_conversation_id`.
- **Follow-ups that add a compound.** In a dosing thread (one opened by a dose question, including a question about the doses used in studies), a follow-up that adds a compound (“What if he's also on CJC-1295?”) shows the cited Dose reference for both compounds. Dose holds apply to the follow-up as to any question.
- **Stateless:** send earlier turns yourself in `history` (oldest first, roles `user` / `assistant`, at most 20 turns, 8,000 characters each, 32,000 in total). `history` takes precedence over a stored thread.

## Async jobs

```http
POST /helix/jobs
Content-Type: application/json

{ "type": "query", "payload": { "question": "What is the evidence for metformin in PCOS?" } }
```

- `type` is `query` or `scribe` (`400 invalid_type` otherwise); `payload` is the body of `/helix/query` or `/scribe/generate`, with the same limits, endpoint access, safety screen and policy (`400 invalid_payload` when it is not an object). A query payload accepts `outputMode`, `verbosity` and `pipeline`.
- The response is **202** with `job_id`, `status: "pending"`, `estimated_ms` and `poll_url` (also in `Location`). A question refused at submission is answered at once with HTTP 200 and `blocked: true`.
- Poll `GET /helix/jobs/{jobId}` every 2–5 s. `status` is `pending` (with `elapsed_ms`, `estimated_ms`), then `done` (`result` is the same body the synchronous endpoint returns, including its `usage`), `failed` (`error: "job_processing_failed"`) or `cancelled`. A job whose worker stopped is reported as `failed`.
- Cancel with `DELETE /helix/jobs/{jobId}` (or `POST /helix/jobs/{jobId}/cancel`). A job not yet started is never run; one already running finishes its current step, its result is not stored, and work already done is billed. A job already `done`, `failed` or `cancelled` returns `409 job_not_cancellable`.
- Results are kept for 24 hours, then `404 job_not_found`. `Idempotency-Key` on submit returns the original `job_id`. With a webhook URL set you also receive `job.completed` ([Webhooks](#webhooks)).

## Dossiers, comparisons and protocols

- **`POST /helix/dossier`** `{ "compound": "semaglutide", "language": "en" }` starts an evidence dossier (Advanced / Enterprise) and returns a `job_id`. Poll `GET /helix/dossier/{jobId}` until `status` is `completed` or `failed` (`processing` before that); the result carries `title`, `executive_summary`, `citations`, `grade`, `recommendation`, `confidence` (0–100) and `pdf_url`. Reading a dossier is not tier-gated. `GET /helix/dossier/{dossierId}/pdf` also accepts the `dossier_…` job id (your own jobs only): `409 dossier_not_ready` while it is processing, `409 dossier_generation_failed` if it failed. Dossiers do not emit webhooks.
- **`POST /helix/compare`** `{ "compounds": ["testosterone cypionate", "testosterone enanthate"], "indication": "Hypogonadism" }` compares 2–3 compounds (Advanced / Enterprise). `indication` defaults to “General comparison”.
- **`GET /helix/protocols/{compound}`** returns the compound's protocols with evidence grades, regulatory status and summaries; unknown compounds return 404. `?language=` is `en` (default), `ar`, `fr`, `es`, `de`, `it` or `pt`; any other value is `400 invalid_language`. Use `GET /helix/protocols/resolve?name=` to get a canonical id first.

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

- `protocols` is required (1–12 items, each with `name` and optional `compound`, `dose`, `frequency`, `route`, `duration`); optional `clinical_context` (≤ 10,000 characters), `lab_values` (≤ 100 entries), `previous_note_context`.
- `note_format`: `soap` (default), `dap` or `narrative`; `language`: `en` (default) or `ar`.
- `stream: true` (or `Accept: text/event-stream`) returns `stage` events, one `content` event with the note, then `done`.
- The response carries `data.format`, `content`, `sections`, `protocols_summary`, `monitoring_plan`, `disclaimers`, `confidence_score` and `interaction_alerts`; `meta` (`latency_ms`, `protocol_count`, `language`, `note_format`); and `usage.tokens`. When crisis wording appears in the input, the note opens with a crisis notice and `data.crisis_notice` is set. Dose holds also apply to notes: a generated dose figure is replaced by a placeholder for the populations listed under [Dose holds](#doses-and-dose-holds), and uncited doses of research-only compounds are not shown; doses the clinician entered are kept. Every note must be reviewed by a licensed clinician.
- Supports `Idempotency-Key`; Scribe replays carry `Idempotency-Replay: true`, and a retry while the first request with the same key is still running gets `409 idempotency_key_in_flight` with `Retry-After`.

## Organization policy, provenance and protocol versions

- **Policy.** Publish an organization policy to restrict what Helix answers for your keys (for example, which compounds may be discussed). Precedence is fixed: platform safety, then evidence grading, then your policy — a policy can only restrict. Draft with `PUT /helix/policy/draft`, dry-run with `POST /helix/policy/evaluate` (not billed), then `POST /helix/policy/publish` (live key). The published policy applies to `/helix/query` and query jobs, and to the compounds named in `/helix/compare` and `/helix/dossier`. A refused request returns `blocked: true`, `block_reason: "tenant_policy"`. If the policy cannot be loaded, the request is refused with `503 policy_unavailable` rather than answered without it.
- **Provenance.** `GET /helix/provenance/{traceId}` (the `X-Request-Id` / `x-trace-id` returned with an answer) gives an append-only record of what produced it: content hashes, retrieved PMIDs, the version of each protocol it drew on, the corpus version and the policy version. Cached replays and refused requests have no record.
- **Protocol versions.** `GET /helix/protocols/{id}/versions` lists every reviewed version of a protocol; `GET /helix/protocols/{id}/as-of?date=` returns what it said at a point in time.

## Rate limits, token budgets & headers

- **Rate limit:** per partner (all your keys share it), default **60 requests per minute**, fixed 60-second window. Over the limit: `429 rate_limit_exceeded` with `Retry-After` (seconds) and `retryAfter` in the body.
- **Monthly token cap:** the tighter of your account's cap and your plan's hard cap. Past it, live keys get `429 monthly_budget_exceeded` (body includes `budget` and `used`; no `Retry-After`; resets on the 1st). Sandbox keys get `429 sandbox_budget_exceeded` when their allowance runs out. You are alerted by email and by the `usage.threshold_reached` webhook at 80% and 100% of included tokens and at the cap.
- **Usage:** each `/helix/query` response has `usage.tokens`, `usage.latency_ms` and `usage.cache`; `GET /helix/usage` gives totals by day, endpoint, latency percentile and status.

Response headers:

| Header | |
|---|---|
| `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset` | Per-minute limit, remaining, reset (Unix seconds) |
| `Retry-After` | On `429 rate_limit_exceeded` (and Scribe's `409 idempotency_key_in_flight`) |
| `X-Token-Budget-Limit`, `X-Token-Budget-Used`, `X-Token-Budget-Remaining` | Month-to-date tokens against your cap (sandbox keys: against the sandbox allowance). `Limit` and `Remaining` are sent together, only when a cap applies; plans without a cap get `X-Token-Budget-Used` alone |
| `X-Helix-Key-Mode`, `X-Helix-Sandbox` | `live` / `test`; `true` on sandbox keys |
| `X-Request-Id`, `x-trace-id` | The request's id, on `/api/v1` and `/api/v2` — quote it to support; use it for provenance. On an error it equals the body's `trace_id` |
| `X-Helix-Cache` | `HIT` or `MISS` |
| `X-Helix-Response-Time` | Server-side time |
| `X-Helix-Conversation-Id`, `X-Helix-Conversation-Stored` | Threads |
| `X-API-Version` | API version (currently `2.0.0`) |
| `X-Model-Version` | Opaque label for the answering configuration (`helix-…`); it changes when answer behaviour may change. Use it for drift detection only |
| `Idempotency-Replayed` (Helix), `Idempotency-Replay` (Scribe) | `true` on an idempotent replay |
| `X-Billing-Status` | `past_due` when a payment needs attention |
| `Location` | On `202` job responses |

## Errors

Every error from `/api/v1` and the `/api/v2` partner endpoints has the same body:

```json
{
  "success": false,
  "error": "invalid_question",
  "message": "question is required and must be a string",
  "trace_id": "3f9c2a7e-1b4d-4c8e-9f21-6a0d5e7b8c13"
}
```

- `error` is a short machine code. Branch on it (after the HTTP status), not on `message`.
- `message` is the human-readable explanation; a few errors also carry `detail`, a second sentence.
- `trace_id` is the same id as the `X-Request-Id` header. Quote it to support.
- Where an error has no more specific code, `error` is the code for its status: `invalid_request` (400), `unauthorized` (401), `payment_required` (402), `forbidden` (403), `not_found` (404), `conflict` (409), `payload_too_large` (413), `unsupported_media_type` (415), `validation_error` (422), `rate_limited` (429) or `internal_error` (5xx). Partner API 5xx errors are always JSON in this shape.
- Some errors add fields, for example `retryAfter` on `429`, `budget` and `used` on `429 monthly_budget_exceeded`, `job_id` and `poll_url` on `409 dossier_not_ready`.

> **Breaking change (from the release dated in [CHANGELOG.md](CHANGELOG.md)).** Some validation errors used to put the human-readable sentence in `error` (for example `"error": "question is required and must be a string"`), and some authentication, budget and rate-limit rejections had no `success` field. The sentence is now in `message` and `error` is always a short code. If you display or match on `error` text, read `message` instead.

| Status | `error` | Meaning | What to do |
|---|---|---|---|
| 400 | `invalid_request`, `validation_error`, `invalid_json`, `invalid_pagination` | Malformed or invalid request | Fix it; don't retry as-is |
| 400 | `invalid_question` | `question` is missing, not a string or has no letters or numbers | Send a question |
| 400 | `invalid_language` | Unsupported `language` (also `GET /helix/protocols/{compound}?language=`; the body lists `supported_languages`) | Use a documented value |
| 400 | `low_information_query` | The question has no readable words (not billed) | Send a real question |
| 400 | `invalid_verbosity`, `invalid_output_mode`, `invalid_pipeline` | Unknown `verbosity`, `outputMode` or `pipeline` (not billed) | Use a documented value |
| 400 | `invalid_conversation_id` | `conversation_id` does not match the allowed pattern | Fix the id |
| 400 | `invalid_type`, `invalid_payload` | `/helix/jobs` body is not `{ type, payload }` | Fix the body |
| 400 | `invalid_idempotency_key` | Key not 1–255 allowed characters | Send a valid key |
| 400 | `prompt_injection` | Instruction-like text in a free-text field | Remove it |
| 401 | `authentication_required` / `invalid_api_key` / `unauthorized` | Missing, unknown or revoked key | Send a valid `Authorization: Bearer` key |
| 402 | `subscription_unpaid` | Billing needs attention | Update billing |
| 403 | `tier_insufficient` | Dossier / compare on Starter | Upgrade |
| 403 | `endpoint_not_allowed` | Path not on your key's allowlist (`/helix/status`, `/helix/jobs`, `/helix/usage`, `/helix/provenance`, `/helix/webhooks/events` and `/helix/openapi.json` are always allowed; a job is checked against the endpoint it stands in for) | Contact us |
| 403 | `partner_not_active` / `subscription_canceled` | Account pending, suspended or canceled | Contact us |
| 403 | `forbidden` | Not allowed for this key | Contact us |
| 404 | `not_found` / `job_not_found` / `dossier_not_found` / `protocol_not_found` | Unknown route, compound, job, dossier or protocol (or an expired job) | Check the identifier |
| 409 | `idempotency_key_in_flight` | Scribe: same key still running | Retry after `Retry-After` |
| 409 | `job_not_cancellable` | Job already `done`, `failed` or `cancelled` | Read `data.status` |
| 409 | `dossier_not_ready` / `dossier_generation_failed` | PDF requested with a `dossier_…` job id while the job is processing, or after it failed | Poll `poll_url` and retry; resubmit a failed dossier |
| 413 | `payload_too_large` | Body over 1 MB (1,048,576 bytes) | Send less |
| 415 | `unsupported_media_type` | Not `application/json` | Set the content type |
| 422 | `idempotency_key_reuse_mismatch` | Key reused with a different body | Use a fresh key |
| 429 | `rate_limit_exceeded` / `monthly_budget_exceeded` / `sandbox_budget_exceeded` / `rate_limited` | Rate or token limit | Honour `Retry-After`; see above |
| 500 | `internal_error` | Unexpected error (any partner 5xx without a more specific code) | Retry with exponential backoff (max 3); quote `trace_id` if it persists |
| 502 | `empty_response` | No answer generated | Retry or rephrase |
| 503 | `service_unavailable` / `policy_unavailable` | Temporarily unavailable | Retry with backoff |
| 504 | `gateway_timeout` | The buffered answer did not finish in time (`retry_with` suggests `detail_level: "summary"`) | Retry, stream, use `detail_level=summary` or a job |

Treat any 400 as “fix the request”. The spec lists the codes each endpoint can return.

## Webhooks

Set your webhook URL and generate a signing secret (`whsec_…`, shown once) in the Partner Portal (API & Usage → Webhook). URLs must be public HTTPS; redirects are not followed.

| Event | When |
|---|---|
| `job.completed` | A `/helix/jobs` job finished (`status` `done` or `failed`); payload `event`, `job_id`, `type`, `status`, `result`, `error`, `completed_at` |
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

Deduplicate with `X-Hormonaly-Job-Id` (jobs) or `X-Hormonaly-Event-Id`. Delivery: up to 4 attempts (retries after 1 s, 8 s, 64 s) on a non-2xx response, network error or 10 s timeout. Each attempt is signed with its own timestamp. Deliveries are unsigned until you generate a secret.

## Plans

| | API Starter | API Advanced | API Enterprise |
|---|---|---|---|
| Monthly base | $499 | $1,999 | Custom, quoted per deployment |
| Tokens included / month | 5M | 25M | 75M |
| Overage | $100 / 1M tokens | $80 / 1M tokens | Custom volume pricing |
| Hard cap | 10M tokens, then 429 | 75M tokens, then 429 | None |
| Active API keys (per mode) | 3 | 10 | Unlimited |
| `/helix/query`, jobs, protocols, Scribe | Yes | Yes | Yes |
| `/helix/dossier`, `/helix/compare` | No (`403 tier_insufficient`) | Yes | Yes |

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

A hosted endpoint is live at **`https://mcp.hormonaly.ai/mcp`** (Streamable HTTP; SSE at `/sse` for legacy clients). Every request needs a valid, active partner API key, sent as `x-api-key: hk_…` or `Authorization: Bearer hk_…`. Every key is checked against the partner API, and no key, a made-up key or a revoked key gets `401`. The hosted server lists the same 17 tools, and its Helix and agentic tools call the API with the caller's own key, so they count under that key exactly as direct API calls do; it never uses a key of its own.

The hosted server and its MCP Registry listing (`io.github.Hormonaly-ai/hormonaly`) are version 1.2.1, the same version as this server. On the query tools (`helix_query`, `run_clinical_workflow`, `helix_deep_analysis`) the hosted server also accepts `es`, `fr`, `de`, `it` and `pt`, and leaves `language` unset when you omit it so the API detects the question's language; this server accepts `en` and `ar` and sends `en` when you omit it.

Setup, client configuration and the full tool list: [`mcp/README.md`](mcp/README.md).

The npm package `@hormonaly/mcp-server` (1.0.2 and earlier) is outdated and unsupported: its HTTP mode does not require a valid partner key. Do not install it; use the hosted endpoint or build from this repository.

## Data handling

- Standard plans need no protected health information: don't send patient identifiers. PHI is supported only on enterprise deployments covered by a BAA. See the [Trust Center](https://hormonaly.ai/trust).
- API keys are stored hashed; traffic is encrypted in transit.
- Conversation threads are stored encrypted, scoped to your organization and key, for 24 hours after the last turn; async job results and their inputs for 24 hours.

## Versioning

Changes to documented behaviour are listed in [CHANGELOG.md](CHANGELOG.md).

The current version is `/api/v1` (spec `info.version` in `X-API-Version`). `/api/v2` holds envelope-normalised catalog and tool endpoints. Breaking changes ship as a new version; additive fields and events can appear at any time, so ignore fields and SSE events you don't recognise.

## Getting access & support

- **Request API access or book a call:** [hormonaly.ai/contact](https://hormonaly.ai/contact) · info@hormonaly.ai
- **API docs:** [hormonaly.ai/api-docs](https://hormonaly.ai/api-docs) · **Pricing:** [hormonaly.ai/pricing](https://hormonaly.ai/pricing) · **Trust Center:** [hormonaly.ai/trust](https://hormonaly.ai/trust) · **Clinical manual:** [hormonaly.ai/manual](https://hormonaly.ai/manual)
- **Partner Portal:** [hormonaly.ai/partner/login](https://hormonaly.ai/partner/login)
- **Security disclosures:** fady@hormonaly.ai, or GitHub private vulnerability reporting on this repository.

---

Hormonaly is an educational and clinical decision-support platform, not a medical device. All output is intended to augment — not replace — the judgment of a licensed healthcare professional.

This repository contains no proprietary platform code. The MCP server in `mcp/` is MIT-licensed (see [`mcp/hormonaly-mcp-server/LICENSE`](mcp/hormonaly-mcp-server/LICENSE)). © Hormonaly — all rights reserved for everything else.
