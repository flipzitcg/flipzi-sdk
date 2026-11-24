// Runs against the real API only when FLIPZI_API_KEY is set:
//   FLIPZI_API_KEY=fz_live_... npm run test:live
// Uses about 5 units; works on any plan, including the free sandbox.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Flipzi, FlipziError } from '../src/index.js';

const key = process.env['FLIPZI_API_KEY'];
const opts = { skip: key ? false : 'FLIPZI_API_KEY not set' };
const CARD = '0908653a-ce24-4d7e-811e-78c2935bd822';

test('live: health, usage, search, card, price', opts, async () => {
  const flipzi = new Flipzi({ apiKey: key, baseUrl: process.env['FLIPZI_BASE_URL'] });
  assert.equal((await flipzi.health()).status, 'ok');
  const usage = await flipzi.usage();
  assert.equal(typeof usage.remaining, 'number');
  const found = await flipzi.search({ q: 'charizard ex', game: 'pokemon', page_size: 1 });
  assert.ok((found.total ?? 0) > 0);
  const card = await flipzi.card(CARD);
  assert.equal(card.data?.id, CARD);
  const price = await flipzi.price(CARD);
  assert.ok(Array.isArray(price.data?.prices));
  assert.ok(flipzi.lastResponse?.requestId);
  assert.equal(typeof flipzi.lastResponse?.quotaRemaining, 'number');
});

test('live: errors carry a request id', opts, async () => {
  const flipzi = new Flipzi({ apiKey: key, baseUrl: process.env['FLIPZI_BASE_URL'] });
  const e = await flipzi.card('00000000-0000-4000-8000-000000000000').catch((x: unknown) => x);
  assert.ok(e instanceof FlipziError);
  assert.equal(e.status, 404);
  assert.match(e.requestId ?? '', /^[0-9a-f-]{36}$/);
});
