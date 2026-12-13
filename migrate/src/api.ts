// The two routes the CLI calls, with retries: 429 honours Retry-After, 5xx and network errors back off.

import type { Source } from './detect.js';

export const VERSION = '0.1.0';
export const DEFAULT_BASE_URL = 'https://data.flipzi.io';
export const SIGNUP_URL = 'https://flipzi.io/account/register?product=data';
/** POST /v1/migrate/check takes at most this many items. */
export const BATCH = 1000;

export type Reason = 'known_unpriced' | 'sealed_product' | 'unknown' | 'invalid';

export interface CheckItem {
  source: Source;
  id: string;
}

export interface CardSummary {
  name: string;
  game: string;
  set_id: string | null;
  set_name: string | null;
  number: string | null;
  printing: string | null;
}

export interface CheckAnswer {
  source: Source;
  id: string;
  status: 'matched' | 'unmatched';
  card_id?: string | null;
  card?: CardSummary;
  cards_count?: number;
  price_available?: boolean;
  /** Markets with a current price, e.g. ["tcgplayer", "cardmarket"]. */
  price_sources?: string[];
  reason?: Reason;
  sealed_id?: string | null;
}

export interface Allowance {
  limit: number;
  used: number | null;
  remaining: number | null;
  period: string;
}

export interface CheckResponse {
  data: CheckAnswer[];
  ids_included: boolean;
  allowance: Allowance;
}

export interface Plan {
  plan: string;
  monthly_units: number;
  amount_cents: number;
  currency: string;
  rate_per_min: number;
  bulk_cap: number;
}

export interface Estimate {
  cards: number;
  refreshes_per_day: number;
  days: number;
  units_per_month: number;
  recommended_plan: Plan | null;
  plans: Plan[];
  pricing_url: string;
  note: string;
}

/** An error the user can act on: the message says what to do. */
export class CliError extends Error {}

export interface ClientOptions {
  apiKey: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  /** Waits between retries go through this, so tests need not sleep. */
  sleep?: (ms: number) => Promise<void>;
  maxRetries?: number;
}

export class Client {
  private readonly base: string;
  private readonly doFetch: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly maxRetries: number;

  constructor(private readonly opts: ClientOptions) {
    this.base = (opts.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.doFetch = opts.fetch ?? globalThis.fetch;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.maxRetries = opts.maxRetries ?? 8;
  }

  check(items: readonly CheckItem[]): Promise<CheckResponse> {
    return this.request<CheckResponse>('POST', '/v1/migrate/check', { items });
  }

  async estimate(cards: number, refreshesPerDay: number): Promise<Estimate> {
    const q = new URLSearchParams({ cards: String(cards), refreshes_per_day: String(refreshesPerDay) });
    return (await this.request<{ data: Estimate }>('GET', `/v1/migrate/estimate?${q}`)).data;
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await this.doFetch(this.base + path, {
          method,
          headers: {
            'X-API-Key': this.opts.apiKey,
            'X-Flipzi-Client': `flipzi-migrate/${VERSION}`,
            Accept: 'application/json',
            ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          },
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        });
      } catch (e) {
        if (attempt >= Math.min(this.maxRetries, 4)) throw new CliError(`Could not reach ${this.base}: ${(e as Error).message}`);
        await this.sleep(1000 * 2 ** attempt);
        continue;
      }
      const text = await res.text();
      let json: any = null;
      try {
        json = text === '' ? null : JSON.parse(text);
      } catch {
        json = null;
      }
      if (res.ok && json !== null) return json as T;

      const code: string = json?.error?.code ?? '';
      const message: string = json?.error?.message ?? (text.slice(0, 200) || res.statusText);
      if (res.status === 429 && code !== 'MIGRATE_LIMIT_REACHED' && code !== 'QUOTA_EXCEEDED' && attempt < this.maxRetries) {
        const after = Number(res.headers.get('Retry-After'));
        await this.sleep((Number.isFinite(after) && after > 0 ? after : 15) * 1000);
        continue;
      }
      if (res.status >= 500 && attempt < Math.min(this.maxRetries, 4)) {
        await this.sleep(1000 * 2 ** attempt);
        continue;
      }
      if (res.status === 401) {
        throw new CliError(`The API key was refused (${code || res.status}). Get a free key at ${SIGNUP_URL}`);
      }
      if (res.status === 404 && code === 'NOT_FOUND') {
        throw new CliError(`${this.base} does not offer the migration check (${path}). Update flipzi-migrate, or check --base-url.`);
      }
      throw new CliError(`${method} ${path} failed: ${res.status} ${code} ${message}`.replace(/\s+/g, ' ').trim());
    }
  }
}
