/**
 * The one error the client throws.
 *
 * API errors carry the body the API sends,
 * `{"error": {"code", "message", "details", "request_id"}}`. Transport failures
 * (no connection, timeout) use `status: 0` and the codes `NETWORK_ERROR` or
 * `TIMEOUT`, so a single `catch` handles both.
 */
export class FlipziError extends Error {
  /** HTTP status, or 0 when no response arrived. */
  readonly status: number;
  /** Machine-readable code, e.g. `CARD_NOT_FOUND`, `RATE_LIMITED`, `PLAN_FEATURE_LOCKED`. */
  readonly code: string;
  /** Extra context from the API (`next_step`, `your_plan`, `upgrade_url`, quota fields, ...). Always an object. */
  readonly details: Record<string, unknown>;
  /** The request id. Quote it to support@flipzi.io. */
  readonly requestId: string | undefined;
  /** Seconds the API asked us to wait (`Retry-After`), when it sent one. */
  readonly retryAfter: number | undefined;

  constructor(init: {
    status: number;
    code: string;
    message: string;
    details?: Record<string, unknown>;
    requestId?: string;
    retryAfter?: number;
    cause?: unknown;
  }) {
    super(init.message);
    this.name = 'FlipziError';
    this.status = init.status;
    this.code = init.code;
    this.details = init.details ?? {};
    this.requestId = init.requestId;
    this.retryAfter = init.retryAfter;
    if (init.cause !== undefined) (this as { cause?: unknown }).cause = init.cause;
  }

  /** The API's suggestion for what to do next, when it gave one. */
  get nextStep(): string | undefined {
    const v = this.details['next_step'];
    return typeof v === 'string' ? v : undefined;
  }

  override toString(): string {
    const rid = this.requestId ? ` (request_id ${this.requestId})` : '';
    return `FlipziError ${this.status} ${this.code}: ${this.message}${rid}`;
  }
}
