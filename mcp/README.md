# Hormonaly MCP Server

Model Context Protocol (MCP) server for the Hormonaly evidence platform. Exposes the Helix API, protocol library, compound database and evidence records as 17 tools to any MCP-compatible client or agent framework.

The server authenticates with a **partner API key only**. It has no session-cookie or admin mode.

A hosted endpoint is available at **`https://mcp.hormonaly.ai/mcp`** (Streamable HTTP). You can also run the server yourself, locally over stdio or as your own HTTP service.

## Hosted endpoint

- URL: `https://mcp.hormonaly.ai/mcp`
- Send your own partner key on every request, as `x-api-key: hk_live_…` (or `Authorization: Bearer hk_live_…`). Test keys (`hk_test_…`) work the same way.
- A valid, active Hormonaly partner key is required. Every key is checked against the partner API (`GET /api/v1/helix/status`) before any tool is listed or called, and an accepted key is re-checked at least every 5 minutes per server instance.
- Requests without a key get `401 authentication_required`; a made-up, revoked or otherwise unaccepted key gets `401 invalid_api_key` (or the API's own `402`/`403`).
- It serves the same 17 tools as a self-hosted HTTP server, under your key's own scopes and limits. It is version 1.2.1, as is its MCP Registry listing (`io.github.Hormonaly-ai/hormonaly`). On `helix_query`, `run_clinical_workflow` and `helix_deep_analysis` it also accepts `es`, `fr`, `de`, `it` and `pt`, and leaves `language` unset when you omit it so the API detects the question's language; this package accepts `en` and `ar` and sends `en` when omitted.
- **Whose key is used:** the Helix and agentic tools (`helix_*`, `run_clinical_workflow`, `helix_deep_analysis`) call `/api/v1/helix/*` with the key you sent (or with the `api_key` argument, if you pass one for that call), so they are authenticated, rate-limited and counted under that key exactly as if you had called the API yourself. The hosted server never falls back to a key of its own. The catalog tools read public catalog endpoints; `evidence_grade` sends your key, the others send none.

The npm package `@hormonaly/mcp-server` (1.0.2 and earlier) is outdated and unsupported: its HTTP mode does not require a valid partner key. Do not install it; use the hosted endpoint or build from this repository.

Client configuration for clients that support remote servers with headers:

```json
{
  "mcpServers": {
    "hormonaly": {
      "url": "https://mcp.hormonaly.ai/mcp",
      "headers": {
        "x-api-key": "hk_live_YOUR_PARTNER_API_KEY"
      }
    }
  }
}
```

Quick check:

```bash
curl -s -X POST https://mcp.hormonaly.ai/mcp \
  -H "x-api-key: $HORMONALY_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

## Installation

```bash
git clone https://github.com/Hormonaly-ai/hormonaly-public.git
cd hormonaly-public/mcp/hormonaly-mcp-server
npm install
npm run build
```

Requires Node.js 18 or later.

## Client configuration (stdio)

Most desktop MCP clients take a JSON server entry like this (the file name and location depend on your client):

```json
{
  "mcpServers": {
    "hormonaly": {
      "command": "node",
      "args": [
        "/absolute/path/to/hormonaly-public/mcp/hormonaly-mcp-server/dist/index.js"
      ],
      "env": {
        "HORMONALY_API_URL": "https://api.hormonaly.ai",
        "HORMONALY_API_KEY": "hk_live_YOUR_PARTNER_API_KEY"
      }
    }
  }
}
```

Restart the client after saving.

## Authentication

Every authenticated tool uses a Hormonaly partner API key.

- **Getting a key:** keys are generated in the Partner Portal (API & Usage → API Keys). Live keys start with `hk_live_`; sandbox keys start with `hk_test_`.
- **stdio:** set the key in the environment.

  ```bash
  export HORMONALY_API_KEY=hk_live_...
  ```

  Any `helix_*` tool, `run_clinical_workflow` and `evidence_grade` also accept an `api_key` argument that overrides the environment key for that call.
- **HTTP / SSE (self-hosted):** every request must carry the caller's own key, as `x-api-key: hk_…` or `Authorization: Bearer hk_…`. Requests without a key get `401 authentication_required`; a malformed key gets `401 invalid_api_key`. A well-formed key is then checked with the partner API (`GET /api/v1/helix/status`) before any MCP request is served: a key the API does not accept gets `401 invalid_api_key` (or the API's own `402`/`403`), and if the API cannot be reached the request gets `503 auth_unavailable`. Each verdict is cached per instance (accepted keys for 5 minutes, refused keys for 60 seconds). A key in the server's environment is **never** used by the HTTP transports.
- Never paste a key into a shared config file or a public repository. Revoke it in the Partner Portal if it leaks.

Tools marked **None** below call public catalog endpoints and need no key over stdio. Over HTTP/SSE the transport itself still requires a key.

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `HORMONALY_API_URL` | `https://api.hormonaly.ai` | Base URL of the partner API |
| `HORMONALY_API_KEY` | — | Partner API key (`hk_live_…` / `hk_test_…`), stdio only |
| `HTTP_PORT` | — | Set to run the HTTP/SSE transports instead of stdio (`--http` does the same, on port 3100) |
| `MCP_RATE_LIMIT_PER_MINUTE` | `120` | Per-key request limit on one MCP instance (HTTP/SSE) |

## HTTP/SSE transport (self-hosted)

```bash
HTTP_PORT=3100 node dist/index.js
# or
node dist/index.js --http
```

Endpoints (all except `/health` require a key):

- `POST http://localhost:3100/mcp` — Streamable HTTP (stateless)
- `GET http://localhost:3100/sse` — SSE stream (legacy; connect first)
- `POST http://localhost:3100/messages?sessionId=…` — SSE tool calls (legacy; must use the same key as the `/sse` connection, otherwise `403 session_key_mismatch`)
- `GET http://localhost:3100/health` — Health check

Each key is limited per MCP instance (`MCP_RATE_LIMIT_PER_MINUTE`, default 120); over the limit returns `429 rate_limit_exceeded`. The partner API's own per-partner limit (default 60 requests per minute) still applies to every proxied call.

## Available tools

| Tool | Auth | Calls | Description |
|---|---|---|---|
| `helix_query` | API key | `POST /api/v1/helix/query` | Clinical question → evidence-graded, cited answer. Accepts `conversation_id` or `history` for follow-ups |
| `helix_compare` | API key (Advanced/Enterprise) | `POST /api/v1/helix/compare` | Compare 2–3 compounds head-to-head |
| `helix_protocol` | API key | `GET /api/v1/helix/protocols/{compound}` | All protocols for a compound |
| `helix_dossier_start` | API key (Advanced/Enterprise) | `POST /api/v1/helix/dossier` | Start async dossier generation |
| `helix_dossier_status` | API key | `GET /api/v1/helix/dossier/{jobId}` | Poll dossier job status |
| `helix_deep_analysis` | API key | `POST /api/v1/helix/query` | Clinical detail, citations and three-lens scoring, returned as `analysis`, `evidence_grade`, `confidence`, `three_lens`, `citations`, `related_protocols` |
| `run_clinical_workflow` | API key | `POST /api/v1/helix/query` | Complex question with optional `patient_context` (appended to the question); returns the answer with `agents_used`, `agent_attributions`, `orchestration_steps`, `citations` and `three_lens` |
| `protocol_search` | None | `GET /api/protocols/search` | Search the protocol library (max 20 results) |
| `protocol_get` | None | `GET /api/protocols/{id}` | Protocol details by ID or slug |
| `protocol_list_categories` | None | `GET /api/v2/categories` | All protocol categories with counts |
| `protocol_get_interactions` | None | `GET /api/interactions/for/{slug}` per compound | Known interactions recorded for each compound in a set, combined |
| `evidence_search` | None | `GET /api/pubmed/search` | Search PubMed for a compound or condition |
| `evidence_get` | None | `GET /api/evidence/{id}` | Evidence record by ID |
| `evidence_grade` | API key | `POST /api/evidence/batch` | Stored evidence strength (strong / moderate / emerging / weak / preliminary / preclinical), study design, journal, year, PMID and findings for up to 20 evidence record IDs |
| `compound_search` | None | `GET /api/compounds` | Search the compound database; returns `total` and the first `limit` matches (default 20, max 100) |
| `compound_get_interactions` | None | `GET /api/interactions/for/{slug}` | Known interactions for one compound |
| `compound_get_dosing` | None | `GET /api/protocols/{slug}` | Routes, cycle guidance and FDA status from the compound's protocol record, plus the dosing table where the public record includes it. When it does not, the result says `dosing_available: false`; use `helix_query` for cited dosing |

Notes:

- `helix_query`, `helix_deep_analysis` and `run_clinical_workflow` send `language: "en"` unless you pass `language` (`en` or `ar`), so the API's automatic language detection does not apply to them. They call `/helix/query` buffered and do not set `outputMode` or `verbosity: "long"`.
- Tool results are the API's JSON, so they carry the same fields, refusals (`blocked`, `block_reason`), notices and dose holds as the REST API. See the [main README](../README.md).
- Tool errors are returned as MCP tool errors with the HTTP status and the start of the API's error body.

## Development

```bash
# Build
npm run build

# Clean build
npm run clean && npm run build

# Run in stdio mode (for local testing)
HORMONALY_API_KEY=hk_test_... node dist/index.js

# Run in HTTP mode (callers send their own key)
HTTP_PORT=3100 node dist/index.js
```

---

For full API documentation, see the [main README](../README.md) or visit [hormonaly.ai/api-docs](https://hormonaly.ai/api-docs).
