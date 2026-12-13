import { FlipziError } from './errors.js';

export const VERSION = '0.11.0';
export const DEFAULT_BASE_URL = 'https://data.flipzi.io';

/** The subset of `fetch` the client uses, so any compatible implementation works. */
export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string | FormData; signal?: AbortSignal },
) => Promise<{
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;

/** HTTP methods the Data API uses. */
export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

/** What the API reported about your quota and the request, read from response headers. */
export interface ResponseMeta {
  status: number;
  /** `X-Request-Id`: quote it to support. */
  requestId?: string;
  /** `X-Quota-Limit`: units in your plan's month. */
  quotaLimit?: number;
  /** `X-Quota-Remaining`: units left when the request arrived, before its own cost. */
  quotaRemaining?: number;
  /** `X-Quota-Period`: the month counted, `YYYY-MM` (UTC). */
  quotaPeriod?: string;
  /** `X-Quota-Scope`: `account` (shared by all your keys). */
  quotaScope?: string;
  /** `X-RateLimit-Limit`: requests allowed per minute. */
  rateLimitLimit?: number;
  /** `X-RateLimit-Remaining`: requests left in the current 60-second window. */
  rateLimitRemaining?: number;
  /** `X-RateLimit-Reset`: Unix time when the window has fully cleared. */
  rateLimitReset?: number;
  /** `ETag` of the body. */
  etag?: string;
}

export interface ClientOptions {
  /** Your Data API key (`fz_live_...`). Defaults to the `FLIPZI_API_KEY` environment variable. */
  apiKey?: string;
  /** API origin. Default `https://data.flipzi.io`. */
  baseUrl?: string;
  /** Retries after a 429, a 5xx or a network error. Default 2. 0 disables retrying. */
  maxRetries?: number;
  /** Per-attempt timeout in milliseconds. Default 30000. */
  timeoutMs?: number;
  /**
   * Longest `Retry-After` the client will sleep through, in seconds. A longer
   * wait (a monthly quota reset, say) throws instead. Default 60.
   */
  maxRetryAfter?: number;
  /** Called after every HTTP response, with its headers parsed. */
  onResponse?: (meta: ResponseMeta) => void;
  /** Custom fetch. Defaults to the global `fetch` (Node 18+, browsers, Deno, Bun). */
  fetch?: FetchLike;
  /**
   * Send `X-Flipzi-Client: sdk-js/<version>` so Flipzi can count SDK traffic.
   * The header carries only the SDK name and version. Default true.
   */
  tagClient?: boolean;
}

/** Per-call overrides. */
export interface RequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  maxRetries?: number;
}

type QueryValue = string | number | boolean | null | undefined;

const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);

/** Percent-encode a path segment, keeping RFC 3986 sub-delims literal. Set ids like `K+K` must reach the API unencoded. */
export function encodeSegment(value: string): string {
  return encodeURIComponent(value).replace(/%(2B|21|24|26|27|28|29|2A|2C|3B|3D|3A|40)/g, (m) =>
    decodeURIComponent(m),
  );
}

function envKey(): string | undefined {
  const p = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return p?.env?.['FLIPZI_API_KEY'] || undefined;
}

function num(v: string | null): number | undefined {
  if (v === null || v.trim() === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

/** `Retry-After` is seconds or an HTTP date. */
export function parseRetryAfter(v: string | null, now = Date.now()): number | undefined {
  if (v === null) return undefined;
  const n = num(v);
  if (n !== undefined) return Math.max(0, n);
  const t = Date.parse(v);
  return Number.isNaN(t) ? undefined : Math.max(0, Math.ceil((t - now) / 1000));
}

export function readMeta(status: number, headers: { get(name: string): string | null }): ResponseMeta {
  const meta: ResponseMeta = { status };
  const set = <K extends keyof ResponseMeta>(k: K, v: ResponseMeta[K] | undefined) => {
    if (v !== undefined && v !== null) meta[k] = v;
  };
  set('requestId', headers.get('x-request-id') ?? undefined);
  set('quotaLimit', num(headers.get('x-quota-limit')));
  set('quotaRemaining', num(headers.get('x-quota-remaining')));
  set('quotaPeriod', headers.get('x-quota-period') ?? undefined);
  set('quotaScope', headers.get('x-quota-scope') ?? undefined);
  set('rateLimitLimit', num(headers.get('x-ratelimit-limit')));
  set('rateLimitRemaining', num(headers.get('x-ratelimit-remaining')));
  set('rateLimitReset', num(headers.get('x-ratelimit-reset')));
  set('etag', headers.get('etag') ?? undefined);
  return meta;
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(signal?.reason);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });

export class Transport {
  readonly baseUrl: string;
  /** Headers of the most recent response. With concurrent calls, prefer `onResponse`. */
  lastMeta: ResponseMeta | undefined;
  private readonly apiKey: string | undefined;
  private readonly fetchImpl: FetchLike;
  private readonly maxRetries: number;
  private readonly timeoutMs: number;
  private readonly maxRetryAfter: number;
  private readonly onResponse: ((meta: ResponseMeta) => void) | undefined;
  private readonly tagClient: boolean;
  /** Test hook: replaces the backoff sleep. */
  sleep: (ms: number, signal?: AbortSignal) => Promise<void> = sleep;

  constructor(o: ClientOptions = {}) {
    this.apiKey = o.apiKey ?? envKey();
    this.baseUrl = (o.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    const f = o.fetch ?? (globalThis as { fetch?: FetchLike }).fetch;
    if (!f) throw new Error('No global fetch: use Node 18+ or pass `fetch` in the options.');
    this.fetchImpl = f;
    this.maxRetries = Math.max(0, o.maxRetries ?? 2);
    this.timeoutMs = o.timeoutMs ?? 30_000;
    this.maxRetryAfter = o.maxRetryAfter ?? 60;
    this.onResponse = o.onResponse;
    this.tagClient = o.tagClient ?? true;
  }

  async request<T>(
    method: HttpMethod,
    path: string,
    query: Record<string, QueryValue> = {},
    body?: unknown,
    opts: RequestOptions = {},
  ): Promise<T> {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null || v === '') continue;
      qs.set(k, String(v));
    }
    const search = qs.toString();
    const url = this.baseUrl + path + (search ? '?' + search : '');
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (this.apiKey) headers['X-API-Key'] = this.apiKey;
    if (this.tagClient) headers['X-Flipzi-Client'] = `sdk-js/${VERSION}`;
    // A FormData body (a CSV upload) sets its own multipart Content-Type and boundary.
    const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
    if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
    const payload = body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body);
    const maxRetries = Math.max(0, opts.maxRetries ?? this.maxRetries);

    for (let attempt = 0; ; attempt++) {
      let err: FlipziError;
      try {
        return await this.once<T>(method, url, headers, payload, opts);
      } catch (e) {
        if (!(e instanceof FlipziError)) throw e;
        err = e;
      }
      if (attempt >= maxRetries || !this.retryable(err)) throw err;
      const wait =
        err.retryAfter !== undefined
          ? err.retryAfter * 1000
          : Math.min(8_000, 500 * 2 ** attempt) * (0.5 + Math.random() / 2);
      await this.sleep(wait, opts.signal);
    }
  }

  private retryable(err: FlipziError): boolean {
    // A spent monthly quota does not come back by retrying, whatever Retry-After says.
    if (err.code === 'QUOTA_EXCEEDED') return false;
    if (err.status !== 0 && !RETRY_STATUSES.has(err.status)) return false;
    if (err.status === 0 && err.code === 'ABORTED') return false;
    return err.retryAfter === undefined || err.retryAfter <= this.maxRetryAfter;
  }

  private async once<T>(
    method: string,
    url: string,
    headers: Record<string, string>,
    body: string | FormData | undefined,
    opts: RequestOptions,
  ): Promise<T> {
    const timeout = AbortSignal.timeout(opts.timeoutMs ?? this.timeoutMs);
    const signal = opts.signal ? anySignal([opts.signal, timeout]) : timeout;
    let res: Awaited<ReturnType<FetchLike>>;
    let text: string;
    try {
      res = await this.fetchImpl(url, { method, headers, body, signal });
      text = await res.text();
    } catch (e) {
      const aborted = opts.signal?.aborted === true;
      const timedOut = !aborted && timeout.aborted;
      throw new FlipziError({
        status: 0,
        code: aborted ? 'ABORTED' : timedOut ? 'TIMEOUT' : 'NETWORK_ERROR',
        message: aborted
          ? 'The request was aborted.'
          : timedOut
            ? `No response from ${this.baseUrl} within ${opts.timeoutMs ?? this.timeoutMs} ms.`
            : `Could not reach ${this.baseUrl}: ${(e as Error)?.message ?? String(e)}`,
        cause: e,
      });
    }

    const meta = readMeta(res.status, res.headers);
    this.lastMeta = meta;
    this.onResponse?.(meta);

    let parsed: unknown = undefined;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        /* non-JSON body, e.g. a proxy error page */
      }
    }
    if (res.status >= 200 && res.status < 300) {
      if (parsed === undefined) {
        throw new FlipziError({
          status: res.status,
          code: 'INVALID_RESPONSE',
          message: 'The API answered with a body that is not JSON.',
          requestId: meta.requestId,
        });
      }
      return parsed as T;
    }
    const e = (parsed as { error?: Record<string, unknown> } | undefined)?.error ?? {};
    const details = e['details'];
    throw new FlipziError({
      status: res.status,
      code: typeof e['code'] === 'string' ? e['code'] : `HTTP_${res.status}`,
      message: typeof e['message'] === 'string' ? e['message'] : text.slice(0, 200) || `HTTP ${res.status}`,
      details: details && typeof details === 'object' && !Array.isArray(details) ? (details as Record<string, unknown>) : {},
      requestId: typeof e['request_id'] === 'string' ? e['request_id'] : meta.requestId,
      retryAfter: parseRetryAfter(res.headers.get('retry-after')),
    });
  }
}

function anySignal(signals: AbortSignal[]): AbortSignal {
  const any = (AbortSignal as { any?: (s: AbortSignal[]) => AbortSignal }).any;
  if (any) return any(signals);
  const c = new AbortController();
  for (const s of signals) {
    if (s.aborted) {
      c.abort(s.reason);
      break;
    }
    s.addEventListener('abort', () => c.abort(s.reason), { once: true });
  }
  return c.signal;
}
