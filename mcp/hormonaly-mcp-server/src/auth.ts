/**
 * Transport-layer authentication for the remote (HTTP) MCP transports.
 *
 * Before this module existed the HTTP transports accepted any caller and every
 * tool fell back to the container's HORMONALY_API_KEY, so the public
 * mcp.hormonaly.ai endpoint spent Hormonaly's own partner key on behalf of
 * anyone who connected, with no rate limit.
 *
 * The remote contract is now:
 *   - Every request to /mcp, /sse and /messages must carry a partner API key,
 *     either `x-api-key: hk_…` (what server.json advertises) or
 *     `Authorization: Bearer hk_…`. Anything else is 401.
 *   - The key is used ONLY for that request/session. There is no env fallback.
 *   - Only tools that authenticate with a partner key or are public are served
 *     remotely. This public package ships no session-cookie or admin tools;
 *     the exclusion below is kept as a guard.
 *   - A per-key token bucket bounds request rate per instance.
 *   - The key must also be ACCEPTED by the partner API, not just look like a
 *     key: a well-formed but made-up `hk_test_000…` string used to pass the
 *     format check and reach tools/list and the public-data tools. Keys are
 *     checked against GET /api/v1/helix/status (a cheap authenticated route)
 *     and the verdict is cached per key fingerprint. See KeyValidator.

 */
import { pbkdf2Sync } from "node:crypto";

/** Partner key shape as minted by api-key-service (prefix + 32 random bytes hex). */
export const PARTNER_KEY_RE = /^hk_(live|test)_[A-Za-z0-9]{16,}$/;

type HeaderValue = string | string[] | undefined;
export type HeaderBag = Record<string, HeaderValue>;

function first(v: HeaderValue): string | undefined {
  if (Array.isArray(v)) return v[0];
  return v;
}

/**
 * Extract a partner API key from request headers.
 * Returns the key, or `null` when a credential is present but malformed, or
 * `undefined` when no credential was supplied at all.
 */
export function extractPartnerKey(headers: HeaderBag): string | null | undefined {
  const raw = first(headers["x-api-key"]);
  if (raw !== undefined) {
    const key = raw.trim();
    return PARTNER_KEY_RE.test(key) ? key : null;
  }
  const auth = first(headers["authorization"]);
  if (auth !== undefined) {
    const m = /^Bearer\s+(\S+)\s*$/i.exec(auth.trim());
    if (!m) return null;
    return PARTNER_KEY_RE.test(m[1]) ? m[1] : null;
  }
  return undefined;
}

/** Tool-name prefixes that must never be reachable over a remote transport. */
const REMOTE_EXCLUDED_PREFIXES = ["admin_", "user_"] as const;
/** Individual session-cookie tools that are not prefix-named. */
const REMOTE_EXCLUDED_TOOLS = new Set(["monitor_protocol_updates"]);

export function isRemoteTool(name: string): boolean {
  if (REMOTE_EXCLUDED_TOOLS.has(name)) return false;
  return !REMOTE_EXCLUDED_PREFIXES.some((p) => name.startsWith(p));
}

/**
 * Short, non-reversible identifier for logs and rate-limit buckets. Never log
 * the key. Derived with a salted PBKDF2 rather than a bare hash: the input is
 * a credential, so a fingerprint that could be brute-forced from a log line
 * back to a key would defeat the point of not logging it. One iteration and
 * six bytes keep it cheap enough for every request.
 */
export function keyFingerprint(key: string): string {
  return pbkdf2Sync(key, FINGERPRINT_SALT, 1, 6, "sha256").toString("hex");
}
const FINGERPRINT_SALT = "hormonaly-mcp-key-fingerprint-v1";

/**
 * Minimal per-instance token bucket. Sufficient to stop a single key from
 * hammering one MCP instance; the platform's own per-partner limiter remains
 * the authoritative quota on every proxied API call.
 */
export class TokenBucket {
  private readonly buckets = new Map<string, { tokens: number; updatedAt: number }>();
  constructor(
    private readonly capacity: number,
    private readonly refillPerMs: number,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** Returns true when the request is allowed. */
  take(id: string): boolean {
    const t = this.now();
    const b = this.buckets.get(id) ?? { tokens: this.capacity, updatedAt: t };
    b.tokens = Math.min(this.capacity, b.tokens + (t - b.updatedAt) * this.refillPerMs);
    b.updatedAt = t;
    if (b.tokens < 1) {
      this.buckets.set(id, b);
      return false;
    }
    b.tokens -= 1;
    this.buckets.set(id, b);
    if (this.buckets.size > 10_000) this.evict(t);
    return true;
  }

  private evict(t: number): void {
    for (const [id, b] of this.buckets) {
      if (t - b.updatedAt > 10 * 60_000) this.buckets.delete(id);
    }
  }
}

/** `MCP_RATE_LIMIT_PER_MINUTE` (default 120) → bucket sized for that rate. */
export function limiterFromEnv(env: NodeJS.ProcessEnv = process.env): TokenBucket {
  const perMinute = Math.max(1, parseInt(env["MCP_RATE_LIMIT_PER_MINUTE"] ?? "120", 10) || 120);
  return new TokenBucket(perMinute, perMinute / 60_000);
}

// ─── Upstream key validation ────────────────────────────────────────────────

export type KeyVerdict =
  | { ok: true }
  | { ok: false; status: number; error: string; message: string; retryAfter?: string };

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

interface CachedVerdict {
  verdict: KeyVerdict;
  expiresAt: number;
}

/**
 * Confirms a partner key with the partner API before any MCP work is done for
 * it, and caches the answer per key fingerprint (never the key itself).
 *
 *   2xx           → accepted, cached for `okTtlMs` (default 5 min)
 *   401           → 401 invalid_api_key, cached for `badTtlMs` (default 60 s)
 *   402 / 403     → same status and the API's error code, cached for `badTtlMs`
 *   429           → 429 rate_limit_exceeded, not cached
 *   other / error → 503 auth_unavailable, not cached (fails closed)
 *
 * A per-instance bucket bounds how many upstream checks unknown keys can
 * trigger, so a stream of made-up keys cannot turn this server into a
 * request amplifier against the API.
 */
export class KeyValidator {
  private readonly cache = new Map<string, CachedVerdict>();
  private readonly inflight = new Map<string, Promise<KeyVerdict>>();
  private readonly upstreamBudget: TokenBucket;

  constructor(
    private readonly apiUrl: string,
    private readonly fetchImpl: FetchLike = (u, i) => fetch(u, i),
    private readonly now: () => number = () => Date.now(),
    private readonly okTtlMs = 5 * 60_000,
    private readonly badTtlMs = 60_000,
    upstreamChecksPerMinute = 300,
  ) {
    this.upstreamBudget = new TokenBucket(upstreamChecksPerMinute, upstreamChecksPerMinute / 60_000, now);
  }

  async check(key: string): Promise<KeyVerdict> {
    const fp = keyFingerprint(key);
    const t = this.now();
    const hit = this.cache.get(fp);
    if (hit && hit.expiresAt > t) return hit.verdict;
    if (hit) this.cache.delete(fp);

    const pending = this.inflight.get(fp);
    if (pending) return pending;

    if (!this.upstreamBudget.take("upstream")) {
      return {
        ok: false,
        status: 503,
        error: "auth_unavailable",
        message: "Too many new API keys are being checked right now. Retry shortly.",
        retryAfter: "10",
      };
    }

    const p = this.lookup(key)
      .then((verdict) => {
        const ttl = verdict.ok ? this.okTtlMs : cacheable(verdict) ? this.badTtlMs : 0;
        if (ttl > 0) {
          this.cache.set(fp, { verdict, expiresAt: this.now() + ttl });
          if (this.cache.size > 10_000) this.evict();
        }
        return verdict;
      })
      .finally(() => this.inflight.delete(fp));
    this.inflight.set(fp, p);
    return p;
  }

  private async lookup(key: string): Promise<KeyVerdict> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.apiUrl}/api/v1/helix/status`, {
        method: "GET",
        headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      return { ok: false, status: 503, error: "auth_unavailable", message: "Could not verify the API key with the Hormonaly API. Retry shortly." };
    }
    if (res.ok) {
      await res.body?.cancel().catch(() => undefined);
      return { ok: true };
    }
    let code: string | undefined;
    try {
      const body = (await res.json()) as { error?: unknown };
      if (typeof body?.error === "string" && /^[a-z0-9_]{1,64}$/.test(body.error)) code = body.error;
    } catch {
      /* non-JSON error body */
    }
    switch (res.status) {
      case 401:
        return { ok: false, status: 401, error: "invalid_api_key", message: "This API key is invalid or has been revoked." };
      case 402:
      case 403:
        return { ok: false, status: res.status, error: code ?? "api_key_not_permitted", message: "The Hormonaly API did not accept this API key for use." };
      case 429:
        return { ok: false, status: 429, error: "rate_limit_exceeded", message: "The Hormonaly API rate limit for this key was reached. Retry after 60 seconds.", retryAfter: "60" };
      default:
        return { ok: false, status: 503, error: "auth_unavailable", message: "Could not verify the API key with the Hormonaly API. Retry shortly." };
    }
  }

  private evict(): void {
    const t = this.now();
    for (const [fp, v] of this.cache) if (v.expiresAt <= t) this.cache.delete(fp);
    // Still too big (all fresh): drop the oldest entries.
    while (this.cache.size > 10_000) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
  }
}

function cacheable(v: KeyVerdict): boolean {
  return !v.ok && (v.status === 401 || v.status === 402 || v.status === 403);
}
