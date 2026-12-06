# Hormonaly MCP Server

Open-source [Model Context Protocol](https://modelcontextprotocol.io) (MCP) server for the Hormonaly evidence platform. It exposes Helix clinical answers, the protocol library, the compound database and evidence records as 17 tools to any MCP-compatible client or agent framework.

The server authenticates with a **partner API key only**. It has no session-cookie or admin mode.

> **Hosted endpoint:** a hosted remote MCP endpoint is not yet available. Run this server locally (stdio) or self-host its HTTP transport.

## Installation

```bash
git clone https://github.com/Hormonaly-ai/hormonaly-public.git
cd hormonaly-public/mcp/hormonaly-mcp-server
npm install
npm run build
```

Requires Node.js 18 or later.

## Client configuration (stdio)

Most desktop MCP clients take an `mcpServers` block in their configuration file. Add:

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

Restart the client after saving. See your client's documentation for where its configuration file lives.

## Authentication

- **Getting a key:** keys are generated in the Partner Portal. Live keys start with `hk_live_`; sandbox keys start with `hk_test_`.
- **stdio:** set the key in the environment (`HORMONALY_API_KEY=hk_live_...`). Any `helix_*` tool (and `evidence_grade`) also accepts an `api_key` argument that overrides the environment key for that call.
- **HTTP / SSE (self-hosted):** every request must carry the caller's own key, as `x-api-key: hk_…` or `Authorization: Bearer hk_…`. Requests without a key get `401 authentication_required`; a malformed key gets `401 invalid_api_key`. A key in the server's environment is **never** used by the HTTP transports.
- Never paste a key into a shared config file or a public repository. Revoke it in the Partner Portal if it leaks.

Tools marked **None** below call public catalog endpoints and need no key over stdio. Over HTTP/SSE the transport itself still requires a key.

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `HORMONALY_API_URL` | `https://api.hormonaly.ai` | Base URL of the partner API |
| `HORMONALY_API_KEY` | — | Partner API key (`hk_live_…` / `hk_test_…`), stdio only |
| `HTTP_PORT` | — | Set to run the HTTP/SSE transports instead of stdio |
| `MCP_RATE_LIMIT_PER_MINUTE` | `120` | Per-key request limit on one MCP instance (HTTP/SSE) |

## HTTP / SSE transport (self-hosted)

```bash
HTTP_PORT=3100 node dist/index.js
# or
node dist/index.js --http
```

Endpoints (all except `/health` require a key):

- `POST http://localhost:3100/mcp` — Streamable HTTP
- `GET http://localhost:3100/sse` — SSE stream (legacy; connect first)
- `POST http://localhost:3100/messages` — SSE tool calls (legacy; same key as the `/sse` connection)
- `GET http://localhost:3100/health` — health check

Each key is limited per MCP instance (`MCP_RATE_LIMIT_PER_MINUTE`, default 120); over the limit returns `429 rate_limit_exceeded`. The partner API's own per-partner limit (default 60 requests per minute) still applies to every proxied call.

## Available tools

| Tool | Auth | Description |
|---|---|---|
| `helix_query` | API key | Clinical question → graded, cited answer |
| `helix_compare` | API key (Advanced/Enterprise) | Compare 2–3 compounds head-to-head |
| `helix_protocol` | API key | Protocols for a compound |
| `helix_dossier_start` | API key (Advanced/Enterprise) | Start an async evidence dossier |
| `helix_dossier_status` | API key | Poll a dossier job |
| `helix_deep_analysis` | API key | `/helix/query` with clinical detail, citations and three-lens scoring |
| `run_clinical_workflow` | API key | `/helix/query` for a complex question, with optional patient context |
| `protocol_search` | None | Search the protocol library |
| `protocol_get` | None | Protocol details by id or slug |
| `protocol_list_categories` | None | Protocol categories |
| `protocol_get_interactions` | None | Recorded interactions for a set of compounds |
| `evidence_search` | None | Search PubMed for a compound |
| `evidence_get` | None | Evidence record by id |
| `evidence_grade` | API key | Stored evidence grade (A–D) for evidence record ids |
| `compound_search` | None | Search the compound database |
| `compound_get_interactions` | None | Recorded interactions for a compound |
| `compound_get_dosing` | None | Dosing tables and routes from the compound's protocol record |

Answers from the Helix tools carry the same safety behaviour as the API (dose holds, crisis resources, refusals). Output supports, and never replaces, the judgment of a licensed clinician.

## Development

```bash
npm run build                                  # compile
npm run clean && npm run build                 # clean build
HORMONALY_API_KEY=hk_test_... node dist/index.js   # stdio
HTTP_PORT=3100 node dist/index.js              # HTTP (callers send their own key)
```

---

Full API reference: the [main README](../README.md), the [OpenAPI spec](https://api.hormonaly.ai/openapi.json) and [hormonaly.ai/api-docs](https://hormonaly.ai/api-docs).
