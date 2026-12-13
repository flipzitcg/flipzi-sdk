/**
 * A local stand-in for data.flipzi.io that replays recorded responses
 * (../fixtures/*.json at the repo root, recorded by scripts/record-fixtures.mjs).
 *
 * A request matches a fixture when method and path are equal and every query
 * parameter the fixture was recorded with has the same value. Tests can queue
 * one-off responses for a path with `enqueue`, or take over a path with `route`.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';

export interface Fixture {
  request: { method: string; path: string; query: Record<string, string>; body: unknown };
  status: number;
  headers: Record<string, string>;
  body: unknown;
}

export interface Seen {
  method: string;
  path: string;
  rawPath: string;
  query: Record<string, string>;
  headers: IncomingMessage['headers'];
  body: unknown;
}

type Reply = { status: number; headers?: Record<string, string>; body?: unknown; raw?: string };
type Handler = (req: Seen) => Reply;

// Fixtures live at the repo root; tests run from js/dist-test/test/.
export const FIXTURE_DIR = fileURLToPath(new URL('../../../fixtures/', import.meta.url));

export function loadFixtures(dir = FIXTURE_DIR): Map<string, Fixture> {
  const out = new Map<string, Fixture>();
  for (const f of readdirSync(dir)) {
    if (f.endsWith('.json')) out.set(f.slice(0, -5), JSON.parse(readFileSync(join(dir, f), 'utf8')));
  }
  return out;
}

export function fixture(name: string): Fixture {
  const f = loadFixtures().get(name);
  if (!f) throw new Error(`no fixture ${name}`);
  return f;
}

/** Quota headers as the API sends them on metered responses (the recordings came from a harness without quota). */
export const QUOTA_HEADERS: Record<string, string> = {
  'x-quota-limit': '250000',
  'x-quota-remaining': '249876',
  'x-quota-period': '2026-10',
  'x-quota-scope': 'account',
  'x-ratelimit-limit': '300',
  'x-ratelimit-remaining': '299',
  'x-ratelimit-reset': '1793200000',
};

export class MockServer {
  readonly fixtures = loadFixtures();
  readonly seen: Seen[] = [];
  private server: Server | undefined;
  private queues = new Map<string, Reply[]>();
  private routes = new Map<string, Handler>();
  url = '';

  async start(): Promise<this> {
    this.server = createServer((req, res) => void this.handle(req, res));
    await new Promise<void>((r) => this.server!.listen(0, '127.0.0.1', r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }

  async stop(): Promise<void> {
    await new Promise<void>((r) => this.server?.close(() => r()));
  }

  /** Answer the next requests to `METHOD /path` with these replies, in order. */
  enqueue(route: string, ...replies: Reply[]): void {
    this.queues.set(route, [...(this.queues.get(route) ?? []), ...replies]);
  }

  /** Answer every request to `METHOD /path` with a handler. */
  route(route: string, handler: Handler): void {
    this.routes.set(route, handler);
  }

  reset(): void {
    this.seen.length = 0;
    this.queues.clear();
    this.routes.clear();
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const raw = Buffer.concat(chunks).toString('utf8');
    const u = new URL(req.url ?? '/', 'http://x');
    const rawPath = (req.url ?? '/').split('?')[0] ?? '/';
    const seen: Seen = {
      method: req.method ?? 'GET',
      path: decodeURIComponent(u.pathname),
      rawPath,
      query: Object.fromEntries(u.searchParams),
      headers: req.headers,
      body: parseBody(raw),
    };
    this.seen.push(seen);
    const key = `${seen.method} ${seen.path}`;

    let reply: Reply | undefined = this.queues.get(key)?.shift();
    if (!reply && this.routes.has(key)) reply = this.routes.get(key)!(seen);
    if (!reply) {
      const f = this.match(seen);
      reply = f
        ? { status: f.status, headers: { ...(f.status < 300 ? QUOTA_HEADERS : {}), ...f.headers }, body: f.body }
        : { status: 404, body: { error: { code: 'NOT_FOUND', message: 'Endpoint not found.', details: {}, request_id: 'mock' } } };
    }
    res.writeHead(reply.status, { 'content-type': 'application/json', ...(reply.headers ?? {}) });
    res.end(reply.raw ?? (reply.body === undefined ? '' : JSON.stringify(reply.body)));
  }

  private match(req: Seen): Fixture | undefined {
    let best: Fixture | undefined;
    let bestScore = -1;
    for (const [name, f] of this.fixtures) {
      // Error recordings share paths with successes; tests serve them explicitly.
      if (name.startsWith('err-')) continue;
      if (f.request.method !== req.method || f.request.path !== req.path) continue;
      const q = Object.entries(f.request.query);
      if (!q.every(([k, v]) => req.query[k] === v)) continue;
      if (q.length > bestScore) {
        best = f;
        bestScore = q.length;
      }
    }
    return best;
  }
}

/** The parsed JSON body, or the raw text when it is not JSON (a multipart upload). */
function parseBody(raw: string): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}
