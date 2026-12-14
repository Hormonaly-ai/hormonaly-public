# Changelog

Changes to documented Helix API behaviour. The [OpenAPI spec](https://api.hormonaly.ai/openapi.json) is the source of truth; additive fields and events can appear at any time.

## December 2026

API version `2.0.0` (unchanged). No breaking changes: no field was removed or changed type.

### 13 December 2026
- **Dose reference order**: reference book first (*The Peptide Pocket Guide*, 2nd ed., with entry and page), then Hormonaly protocols, then published human studies; at most 14 lines per compound, with a visible count of any left out.
- **Khavinson bioregulators**: preparations are matched by their exact name, and a question about the doses used in their studies gets the Dose reference for that preparation only.
- **Citation numbering**: markers, References and citation ids run 1..n with no gap on JSON, SSE and jobs; a sentence or row whose only citation could not be returned is removed.
- **Dose holds**: a dose held for breastfeeding names breastfeeding, not pregnancy; active cancer or a cancer history with a growth-hormone secretagogue or GHRH analogue holds doses.
- **Contraindications**: a contraindication the patient's history meets is named for that patient; a medication in `patient_context` is read as current therapy.
- **Languages**: a Spanish question with no `language` field is answered in Spanish throughout.
- **MCP versions**: the hosted server at `https://mcp.hormonaly.ai/mcp` and its MCP Registry listing move to 1.2.1, the same version as the open-source server here.

### MCP server 1.2.1
- **Hosted endpoint**: `https://mcp.hormonaly.ai/mcp` is live. Send your partner key as `x-api-key` (or `Authorization: Bearer`) on every request; requests without a valid key get `401`.
- **HTTP/SSE transports** check every well-formed key with the partner API (`GET /api/v1/helix/status`) before serving it. A key the API does not accept gets `401 invalid_api_key` (or the API's `402`/`403`); before, any string shaped like `hk_test_…` reached `tools/list` and the public-data tools. stdio is unchanged.
- **`evidence_grade`** returns the stored fields: `strength`, `journal`, `year`, `pmid` (taken from the PubMed link when the column is empty), `url`, `study_design`, `sample_size`, `findings`. Before, `grade`, `study_type` and `summary` were always `null`.
- **`compound_search`** returns `{ total, returned, compounds }` with a `limit` (default 20, max 100) instead of every match.
- **`compound_get_dosing`** says `dosing_available: false` with a note when the public protocol record does not include dosing, instead of an unexplained empty table.

### Added
- **Protocol mode** (`outputMode: "protocol"`): the answer has a short `## Bottom line`, then one `## N. Title` section per numbered section you request, in your order, then `## References`. No requested section is ever missing; a section that cannot be shown keeps its heading with a note and is listed in `withheld_sections`.
- **202 buffered hand-off**: a non-streaming `/helix/query` request with `outputMode: "protocol"` or `verbosity: "long"` returns `202` with `job_id`, `poll_url` (also in `Location`) and `data.handoff`. Poll it like any `/helix/jobs` job, or stream the request instead.
- **Dose reference**: sourced doses are listed under **Dose reference**, each with its source, regulatory status, evidence level and limitations, quoted as the source states them. Animal-study doses are never shown as human doses; when no human dose is established, the answer says so.
- **Languages**: with `language` omitted, `null` or `""`, a question clearly written in Spanish, French, German, Italian or Portuguese is answered in that language (Arabic as before). `es`, `fr`, `de`, `it` and `pt` are accepted as explicit values.
- **SSE**: heartbeats run from stream open to stream end; a stream still open at its 150 s limit ends with one `error` event (`stream_timeout`, with `phase` and `retry_with`).

### Changed
- **Protocol sections**: section headings are normalised to `## N. Title`; sections the first pass did not finish are written individually within the request budget; practice sections keep general, non-dose guidance marked “From general clinical practice; not drawn from the cited sources.” Uncited doses are still removed everywhere.
- **Grades**: in multi-compound protocols each compound's grade comes from its own Hormonaly protocol; overall evidence strength is capped at “limited” when the retrieved reviews or guidelines report low or very low certainty.
- **Dose holds**: a patient under 18 is held when either the case text or `patient_context.age` says so; an adult's mention of their own children is not. A man whose only mention is his own plan to conceive is not held. Each hold states its reason in one line.
- **Guideline doses**: a regimen cited to a guideline is shown only when the retrieved guideline text states it; otherwise a “Dose not shown” note replaces it.
- **Dosing tables**: a withheld row stays in place with “Not shown: no cited source states this dose” in its dose cells; a reconstitution row with no cited volume says so plainly and points to the product's labelling and the dispensing pharmacy.
- **Citations**: the notice for a PMID or DOI that does not exist (“PMID … was not found in PubMed.”) appears on streamed answers as well as JSON and job answers.
- **Negated screens**: a documented negative (for example “no self-harm thoughts reported”, “PHQ-9 item 9 negative”, “not pregnant”) is no longer read as risk; any affirmed risk still applies.
- **Endpoint access**: `/helix/status`, `/helix/jobs`, `/helix/usage`, `/helix/provenance`, `/helix/webhooks/events` and `/helix/openapi.json` are available to every key regardless of its endpoint allowlist.

### Documentation
- README rewritten against the live API: endpoints, request and response fields, jobs (including cancellation), refusals and clarify-first, idempotency, headers, error codes, webhooks and plans.
- MCP server docs: the hosted endpoint `https://mcp.hormonaly.ai/mcp` is documented (valid partner key required, every key checked against the partner API, `401` for a missing, made-up or revoked key, 17 tools, Helix and agentic tools counted under the caller's own key). This replaces the earlier note that no hosted endpoint was available. The npm package `@hormonaly/mcp-server` 1.0.2 and earlier is marked outdated and unsupported in the docs.
- The MCP server in `mcp/` is MIT licensed; its license text is in [`mcp/hormonaly-mcp-server/LICENSE`](mcp/hormonaly-mcp-server/LICENSE).
