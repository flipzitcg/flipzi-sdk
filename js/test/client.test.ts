import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Flipzi, FlipziError, DEFAULT_BASE_URL, VERSION, Marketplace, grade, type ResponseMeta } from '../src/index.js';
import { MockServer, fixture } from './mock-server.js';

const CARD = '0908653a-ce24-4d7e-811e-78c2935bd822';
const CARD2 = 'bae3729e-4d27-4c7e-adf6-b7a6477552fe';
const mock = new MockServer();
let flipzi: Flipzi;
const sleeps: number[] = [];

function client(opts: ConstructorParameters<typeof Flipzi>[0] = {}): Flipzi {
  const c = new Flipzi({ apiKey: 'fz_live_test', baseUrl: mock.url, ...opts });
  // Record backoff instead of waiting for it.
  (c as unknown as { http: { sleep: (ms: number) => Promise<void> } }).http.sleep = async (ms) => {
    sleeps.push(ms);
  };
  return c;
}

before(async () => {
  await mock.start();
});
after(async () => {
  await mock.stop();
});
beforeEach(() => {
  mock.reset();
  sleeps.length = 0;
  flipzi = client();
});

const body = (name: string) => fixture(name).body;

async function rejection(p: Promise<unknown>): Promise<FlipziError> {
  try {
    await p;
  } catch (e) {
    assert.ok(e instanceof FlipziError, String(e));
    return e;
  }
  throw new Error('expected the call to fail');
}

test('defaults to data.flipzi.io', () => {
  assert.equal(DEFAULT_BASE_URL, 'https://data.flipzi.io');
  assert.equal(new Flipzi({ apiKey: 'x' }).baseUrl, 'https://data.flipzi.io');
  assert.equal(new Flipzi({ apiKey: 'x', baseUrl: 'http://localhost:9/' }).baseUrl, 'http://localhost:9');
});

test('sends the key in X-API-Key, once configured', async () => {
  await flipzi.games();
  const h = mock.seen[0]!.headers;
  assert.equal(h['x-api-key'], 'fz_live_test');
  assert.equal(h['x-flipzi-client'], `sdk-js/${VERSION}`);
  assert.equal(h['accept'], 'application/json');
});

test('tagClient: false drops X-Flipzi-Client', async () => {
  await client({ tagClient: false }).games();
  assert.equal(mock.seen[0]!.headers['x-flipzi-client'], undefined);
});

test('one method per endpoint, each returning the recorded body', async () => {
  const cases: Array<[string, () => Promise<unknown>, string]> = [
    ['health', () => flipzi.health(), 'GET /v1/meta/health'],
    ['usage', () => flipzi.usage(), 'GET /v1/meta/usage'],
    ['games', () => flipzi.games(), 'GET /v1/catalog/games'],
    ['sets-p1', () => flipzi.sets({ game: 'cyberpunk', page_size: 5, page: 1 }), 'GET /v1/catalog/sets'],
    ['set-cards', () => flipzi.setCards('sv03', { game: 'pokemon', page_size: 3 }), 'GET /v1/catalog/sets/sv03/cards'],
    ['set-analytics', () => flipzi.setAnalytics('sv03', { game: 'pokemon' }), 'GET /v1/catalog/sets/sv03/analytics'],
    ['search', () => flipzi.search({ q: 'charizard ex', game: 'pokemon', page_size: 3 }), 'GET /v1/cards/search'],
    ['card', () => flipzi.card(CARD), `GET /v1/cards/${CARD}`],
    ['price', () => flipzi.price(CARD), `GET /v1/cards/${CARD}/price`],
    ['history', () => flipzi.history(CARD, { period: '30d' }), `GET /v1/cards/${CARD}/history`],
    ['sold', () => flipzi.sold(CARD), `GET /v1/cards/${CARD}/sold`],
    ['marketplaces', () => flipzi.marketplaces(CARD), `GET /v1/cards/${CARD}/marketplaces`],
    ['marketplaces-de', () => flipzi.marketplaces(CARD, { marketplace: Marketplace.EBAY_DE }), `GET /v1/cards/${CARD}/marketplaces`],
    ['sales', () => flipzi.sales(CARD, { page_size: 3 }), `GET /v1/cards/${CARD}/sales`],
    ['printings', () => flipzi.printings(CARD), `GET /v1/cards/${CARD}/printings`],
    ['analytics', () => flipzi.analytics(CARD), `GET /v1/cards/${CARD}/analytics`],
    ['cardmarket', () => flipzi.cardmarket(CARD), `GET /v1/cards/${CARD}/cardmarket`],
    ['cardmarket-history', () => flipzi.cardmarketHistory(CARD, { days: 7 }), `GET /v1/cards/${CARD}/cardmarket/history`],
    ['population', () => flipzi.population(CARD), `GET /v1/cards/${CARD}/population`],
    ['updates-p1', () => flipzi.updates(fixture('updates-p1').request.query as never), 'GET /v1/cards/updates'],
    ['movers', () => flipzi.movers({ game: 'pokemon', limit: 3 }), 'GET /v1/market/movers'],
    ['sealed-search', () => flipzi.searchSealed(fixture('sealed-search').request.query as never), 'GET /v1/sealed'],
    ['sealed-product', () => flipzi.sealedProduct(fixture('sealed-product').request.path.split('/')[3]!), fixture('sealed-product').request.method + ' ' + fixture('sealed-product').request.path],
    ['sealed-comparisons', () => flipzi.sealedComparisons({ game: 'pokemon' }), 'GET /v1/sealed/comparisons'],
    ['sealed-comparison', () => flipzi.sealedComparison('paldea-evolved'), 'GET /v1/sealed/comparisons/paldea-evolved'],
    [
      'sealed-cardmarket',
      () => flipzi.sealedCardmarket(fixture('sealed-cardmarket').request.path.split('/')[3]!),
      fixture('sealed-cardmarket').request.method + ' ' + fixture('sealed-cardmarket').request.path,
    ],
  ];
  for (const [name, call, route] of cases) {
    mock.reset();
    const got = await call();
    assert.deepEqual(got, body(name), name);
    assert.equal(`${mock.seen[0]!.method} ${mock.seen[0]!.path}`, route, name);
  }
});

test('query parameters are sent as given, and empty ones dropped', async () => {
  await flipzi.marketplaces(CARD, { marketplace: 'ebay_uk', currency: 'usd', grade: grade('PSA', 10), condition: undefined });
  assert.deepEqual(mock.seen[0]!.query, { marketplace: 'ebay_uk', currency: 'usd', grade: 'PSA_10' });
});

test('set ids reach the API unencoded (K+K)', async () => {
  mock.route('GET /v1/catalog/sets/K+K/cards', () => ({ status: 200, body: { data: [], page: 1, page_size: 100, total: 0 } }));
  await flipzi.setCards('K+K');
  assert.equal(mock.seen[0]!.rawPath, '/v1/catalog/sets/K+K/cards');
});

test('path ids are percent-encoded where they must be', async () => {
  mock.route('GET /v1/cards/ex10-?/price', () => ({ status: 200, body: { data: {} } }));
  await flipzi.price('ex10-?');
  assert.equal(mock.seen[0]!.rawPath, '/v1/cards/ex10-%3F/price');
});

test('API errors become FlipziError with code, details and request_id', async () => {
  const f = fixture('err-not-found');
  mock.enqueue(`GET ${f.request.path}`, { status: f.status, headers: f.headers, body: f.body });
  await assert.rejects(flipzi.card('00000000-0000-4000-8000-000000000000'), (e: unknown) => {
    assert.ok(e instanceof FlipziError);
    assert.equal(e.status, 404);
    assert.equal(e.code, 'CARD_NOT_FOUND');
    assert.equal(e.requestId, (f.body as { error: { request_id: string } }).error.request_id);
    assert.match(e.nextStep ?? '', /search/);
    return true;
  });
  assert.equal(mock.seen.length, 1, '404 is not retried');
});

test('422, 401 and 403 recordings parse the same way', async () => {
  for (const name of ['err-invalid-uuid', 'err-key-invalid', 'err-plan-locked']) {
    const f = fixture(name);
    mock.reset();
    mock.enqueue('GET /v1/catalog/games', { status: f.status, headers: f.headers, body: f.body });
    const e = await flipzi.games().then(
      () => assert.fail('expected an error'),
      (x: unknown) => x as FlipziError,
    );
    const want = (f.body as { error: { code: string; request_id: string; details: object } }).error;
    assert.equal(e.status, f.status, name);
    assert.equal(e.code, want.code, name);
    assert.equal(e.requestId, want.request_id, name);
    assert.deepEqual(e.details, want.details, name);
  }
});

test('a non-JSON error body still gives a FlipziError', async () => {
  mock.enqueue('GET /v1/catalog/games', { status: 502, raw: '<html>Bad gateway</html>', headers: { 'content-type': 'text/html' } });
  const e = await rejection(client({ maxRetries: 0 }).games());
  assert.ok(e instanceof FlipziError);
  assert.equal(e.code, 'HTTP_502');
});

test('429 is retried after Retry-After seconds', async () => {
  const rl = fixture('err-rate-limited');
  mock.enqueue('GET /v1/catalog/games', { status: 429, headers: { 'retry-after': '2' }, body: rl.body });
  const got = await flipzi.games();
  assert.deepEqual(got, body('games'));
  assert.deepEqual(sleeps, [2000]);
  assert.equal(mock.seen.length, 2);
});

test('5xx is retried with backoff, up to maxRetries', async () => {
  const err = { error: { code: 'SERVICE_UNAVAILABLE', message: 'x', details: {}, request_id: 'r' } };
  mock.enqueue('GET /v1/catalog/games', { status: 503, body: err }, { status: 503, body: err }, { status: 503, body: err });
  const e = await rejection(client({ maxRetries: 2 }).games());
  assert.equal(e.code, 'SERVICE_UNAVAILABLE');
  assert.equal(mock.seen.length, 3);
  assert.equal(sleeps.length, 2);
  assert.ok(sleeps[0]! >= 250 && sleeps[0]! <= 500, `first backoff ${sleeps[0]}`);
  assert.ok(sleeps[1]! >= 500 && sleeps[1]! <= 1000, `second backoff ${sleeps[1]}`);
});

test('maxRetries: 0 disables retrying; per-call override works', async () => {
  const err = { error: { code: 'INTERNAL_ERROR', message: 'x', details: {}, request_id: 'r' } };
  mock.enqueue('GET /v1/catalog/games', { status: 500, body: err }, { status: 500, body: err });
  await assert.rejects(client({ maxRetries: 0 }).games());
  assert.equal(mock.seen.length, 1);
  const got = await client({ maxRetries: 0 }).games({ maxRetries: 1 });
  assert.deepEqual(got, body('games'));
});

test('QUOTA_EXCEEDED is never retried', async () => {
  mock.enqueue('GET /v1/catalog/games', {
    status: 429,
    headers: { 'retry-after': '3' },
    body: { error: { code: 'QUOTA_EXCEEDED', message: 'Monthly quota used.', details: { remaining: 0 }, request_id: 'r' } },
  });
  const e = await rejection(flipzi.games());
  assert.equal(e.code, 'QUOTA_EXCEEDED');
  assert.equal(e.retryAfter, 3);
  assert.equal(mock.seen.length, 1);
});

test('a Retry-After longer than maxRetryAfter throws instead of sleeping', async () => {
  mock.enqueue('GET /v1/catalog/games', { status: 429, headers: { 'retry-after': '3600' }, body: fixture('err-rate-limited').body });
  const e = await rejection(flipzi.games());
  assert.equal(e.code, 'RATE_LIMITED');
  assert.equal(e.retryAfter, 3600);
  assert.deepEqual(sleeps, []);
});

test('network errors are retried, then reported with status 0', async () => {
  const c = new Flipzi({ apiKey: 'k', baseUrl: 'http://127.0.0.1:9', maxRetries: 1 });
  (c as unknown as { http: { sleep: () => Promise<void> } }).http.sleep = async () => {};
  const e = await rejection(c.games());
  assert.ok(e instanceof FlipziError);
  assert.equal(e.status, 0);
  assert.equal(e.code, 'NETWORK_ERROR');
});

test('quota and rate-limit headers are exposed', async () => {
  const metas: ResponseMeta[] = [];
  const c = client({ onResponse: (m) => metas.push(m) });
  await c.price(CARD);
  assert.equal(metas.length, 1);
  assert.equal(c.lastResponse, metas[0]);
  assert.equal(metas[0]!.quotaLimit, 250000);
  assert.equal(metas[0]!.quotaRemaining, 249876);
  assert.equal(metas[0]!.quotaPeriod, '2026-10');
  assert.equal(metas[0]!.quotaScope, 'account');
  assert.equal(metas[0]!.rateLimitLimit, 300);
  assert.equal(metas[0]!.rateLimitRemaining, 299);
  assert.equal(metas[0]!.requestId, fixture('price').headers['x-request-id']);
});

test('iterSets walks every page', async () => {
  const names: string[] = [];
  for await (const s of flipzi.iterSets({ game: 'cyberpunk', page_size: 5 })) names.push(s.set_id!);
  const total = (body('sets-p1') as { total: number }).total;
  assert.equal(names.length, total);
  assert.deepEqual(
    mock.seen.map((s) => s.query['page']),
    ['1', '2', '3'],
  );
});

test('iterators stop at maxItems', async () => {
  const got = [];
  for await (const s of flipzi.iterSets({ game: 'cyberpunk', page_size: 5 }, { maxItems: 7 })) got.push(s);
  assert.equal(got.length, 7);
  assert.equal(mock.seen.length, 2);
});

test('iterUpdates follows next_cursor', async () => {
  const p1 = fixture('updates-p1');
  const got = [];
  for await (const u of flipzi.iterUpdates(p1.request.query as never, { maxItems: 4 })) got.push(u);
  assert.equal(got.length, 4);
  assert.equal(mock.seen[1]!.query['cursor'], (p1.body as { next_cursor: string }).next_cursor);
});

test('iterCrosswalk follows next_cursor past a short page', async () => {
  const row = { external_id: '274349', card_id: CARD, game: 'pokemon', set_id: 'base1', number: '4', printing: null };
  mock.route('GET /v1/crosswalk/cardmarket', (req) => {
    const c = req.query['cursor'];
    const page = c === undefined ? { data: [row], next_cursor: 'c1' } : c === 'c1' ? { data: [], next_cursor: 'c2' } : { data: [row], next_cursor: null };
    return { status: 200, body: { ...page, source: 'cardmarket', game: 'pokemon', count: page.data.length, has_more: page.next_cursor !== null } };
  });
  const got = [];
  for await (const r of flipzi.iterCrosswalk('cardmarket', { game: 'pokemon' })) got.push(r);
  assert.equal(got.length, 2);
  assert.deepEqual(mock.seen.map((s) => s.query['cursor']), [undefined, 'c1', 'c2']);
  assert.equal(mock.seen[0]!.query['game'], 'pokemon');
});

test('iterSales pages over data.sales', async () => {
  const sales = (body('sales') as { data: { sales: unknown[] } }).data.sales;
  mock.route(`GET /v1/cards/${CARD}/sales`, (req) => {
    const page = Number(req.query['page']);
    return {
      status: 200,
      body: { data: { card_id: CARD, sales: page <= 2 ? sales.slice(0, 1) : [] }, page, page_size: 1, total: 2 },
    };
  });
  const got = [];
  for await (const s of flipzi.iterSales(CARD, { page_size: 1 })) got.push(s);
  assert.equal(got.length, 2);
});

test('sales and iterSales send best_offer', async () => {
  mock.route(`GET /v1/cards/${CARD}/sales`, (req) => ({
    status: 200,
    body: { data: { card_id: CARD, sales: [] }, page: Number(req.query['page'] ?? 1), page_size: 1, total: 0 },
  }));
  await flipzi.sales(CARD, { best_offer: 'exclude' });
  assert.deepEqual({ ...mock.seen[0]!.query }, { best_offer: 'exclude' });
  for await (const _ of flipzi.iterSales(CARD, { best_offer: 'only' })) void _;
  assert.equal(mock.seen[1]!.query['best_offer'], 'only');
});

test('auctionSales sends its filters; iterAuctionSales follows next_cursor', async () => {
  const sale = { sale_id: 'g1', source: { code: 'goldin', name: 'Goldin', listing_url: 'https://goldin.co/item/x' },
    title: 'Card - PSA 10', finish: 'first_edition', shadowless: false, sold_on: '2026-11-08' };
  mock.route(`GET /v1/cards/${CARD}/auction-sales`, (req) => ({
    status: 200,
    body: {
      data: { card_id: CARD, filters: {}, sales: [{ ...sale, sale_id: req.query['cursor'] ? 'g2' : 'g1' }] },
      limit: 1,
      next_cursor: req.query['cursor'] ? null : 'c2',
    },
  }));
  const one = await flipzi.auctionSales(CARD, { grader: 'PSA', grade: '10', marketplace: 'goldin', finish: 'first_edition', limit: 1 });
  assert.equal(one.data?.sales?.[0]?.finish, 'first_edition');
  assert.deepEqual(
    { ...mock.seen[0]!.query },
    { grader: 'PSA', grade: '10', marketplace: 'goldin', finish: 'first_edition', limit: '1' },
  );
  const before = mock.seen.length;
  const got = [];
  for await (const s of flipzi.iterAuctionSales(CARD, { limit: 1 })) got.push(s.sale_id);
  assert.deepEqual(got, ['g1', 'g2']);
  assert.equal(mock.seen[before + 1]!.query['cursor'], 'c2');
});

test('bulk helpers split to the cap the API reports, then merge', async () => {
  const recorded = body('bulk') as { data: Array<{ card_id: string }>; not_found: string[] };
  const calls: string[][] = [];
  mock.route('POST /v1/cards/bulk', (req) => {
    const ids = (req.body as { card_ids: string[] }).card_ids;
    calls.push(ids);
    if (ids.length > 2) {
      return {
        status: 422,
        body: {
          error: {
            code: 'BULK_LIMIT_EXCEEDED',
            message: 'Too many ids.',
            details: { requested_ids: ids.length, your_bulk_cap: 2, your_plan: 'basic' },
            request_id: 'r',
          },
        },
      };
    }
    return {
      status: 200,
      body: {
        ...recorded,
        data: recorded.data.filter((d) => ids.includes(d.card_id)),
        not_found: ids.filter((id) => !recorded.data.some((d) => d.card_id === id)),
      },
    };
  });
  const missing = '00000000-0000-4000-8000-000000000000';
  const res = await flipzi.bulkPrices([CARD, CARD2, CARD.toUpperCase(), missing], { grade: 'RAW' });
  assert.deepEqual(calls.map((c) => c.length), [3, 2, 1], 'first try, then split at 2');
  assert.deepEqual(res.data!.map((d) => d.card_id), [CARD, CARD2]);
  assert.deepEqual(res.not_found, [missing]);
  assert.equal((mock.seen[1]!.body as { grade: string }).grade, 'RAW');

  // The cap is remembered: the next call splits straight away.
  calls.length = 0;
  await flipzi.bulkPrices([CARD, CARD2, missing]);
  assert.deepEqual(calls.map((c) => c.length), [2, 1]);
});

test('bulk chunkSize forces the split', async () => {
  const sizes: number[] = [];
  mock.route('POST /v1/cards/bulk/analytics', (req) => {
    sizes.push((req.body as { card_ids: string[] }).card_ids.length);
    return { status: 200, body: { ...(body('bulk-analytics') as object) } };
  });
  await flipzi.bulkAnalytics(Array.from({ length: 5 }, (_, i) => `id-${i}`), {}, { chunkSize: 2 });
  assert.deepEqual(sizes, [2, 2, 1]);
});

test('bulkCardmarket returns the recorded body', async () => {
  const got = await flipzi.bulkCardmarket([CARD]);
  assert.deepEqual(got, body('bulk-cardmarket'));
});

test('lookupTcgplayer sends tcgplayer_id and returns the card (API 1.21.0)', async () => {
  const f = fixture('lookup-tcgplayer');
  mock.route('GET /v1/cards/lookup', () => ({ status: 200, body: f.body }));
  assert.deepEqual(await flipzi.lookupTcgplayer(254761), f.body);
  assert.deepEqual(mock.seen[0]!.query, { tcgplayer_id: '254761' });
  await flipzi.lookupTcgplayer('254761');
  assert.deepEqual(mock.seen[1]!.query, { tcgplayer_id: '254761' });
});

test('lookupCardmarket sends cardmarket_id and returns the cards (API 1.21.0)', async () => {
  const f = fixture('lookup-cardmarket');
  mock.route('GET /v1/cards/lookup', () => ({ status: 200, body: f.body }));
  assert.deepEqual(await flipzi.lookupCardmarket(869847), f.body);
  assert.deepEqual(mock.seen[0]!.query, { cardmarket_id: '869847' });
});

test('seller_country reaches the Cardmarket routes (API 1.20.0)', async () => {
  await flipzi.cardmarket(CARD, { seller_country: 'DE,AT' });
  assert.deepEqual(mock.seen[0]!.query, { seller_country: 'DE,AT' });
  await flipzi.sealedCardmarket(fixture('sealed-cardmarket').request.path.split('/')[3]!, { seller_country: 'eu' });
  assert.deepEqual(mock.seen[1]!.query, { seller_country: 'eu' });
  await flipzi.bulkCardmarket([CARD], { seller_country: ['eu', 'CH'] });
  assert.deepEqual(mock.seen[2]!.body, { seller_country: ['eu', 'CH'], card_ids: [CARD] });
});

// ---- Data API 1.34.0 endpoints (fixtures copied from api-data/docs/examples) ---------------

const req = (name: string) => fixture(name).request;
const pathId = (name: string, i = 3) => req(name).path.split('/')[i]!;

test('1.34.0: one method per endpoint, each returning the recorded body', async () => {
  const cases: Array<[string, () => Promise<unknown>]> = [
    ['indices', () => flipzi.indices()],
    ['index', () => flipzi.index('pokemon-500')],
    ['index-history', () => flipzi.indexHistory('pokemon-500', { period: '30d' })],
    ['supply', () => flipzi.supply(pathId('supply'), { language: 'en' } as never)],
    ['value', () => flipzi.value(pathId('value'))],
    ['liquidity', () => flipzi.liquidity(pathId('liquidity'))],
    ['regions', () => flipzi.regions(pathId('regions'))],
    ['grading-value', () => flipzi.gradingValue(pathId('grading-value'), { assumed_grade: '10' } as never)],
    ['gaps', () => flipzi.gaps(req('gaps').query as never)],
    ['bulk-value', () => flipzi.bulkValue((req('bulk-value').body as { card_ids: string[] }).card_ids)],
    ['bulk-grading-value', () => flipzi.bulkGradingValue((req('bulk-grading-value').body as { card_ids: string[] }).card_ids)],
    ['parse-title', () => flipzi.parseTitles((req('parse-title').body as { titles: string[] }).titles)],
    ['webhooks-list', () => flipzi.webhooks()],
    ['webhook-create', () => flipzi.createWebhook(req('webhook-create').body as never)],
    ['webhook-update', () => flipzi.updateWebhook(pathId('webhook-update'), req('webhook-update').body as never)],
    ['webhook-delete', () => flipzi.deleteWebhook(pathId('webhook-delete'))],
    ['webhook-test', () => flipzi.testWebhook(pathId('webhook-test'))],
    ['webhook-rotate', () => flipzi.rotateWebhookSecret(pathId('webhook-rotate'))],
    ['webhook-deliveries', () => flipzi.webhookDeliveries(pathId('webhook-deliveries'))],
    ['exports-list', () => flipzi.exports({ game: 'pokemon' })],
    ['exports-download', () => flipzi.exportDownload('pokemon', 'latest')],
    ['collection-sources', () => flipzi.collectionSources()],
    ['collection-value', () => flipzi.valueCollection((req('collection-value').body as { items: never[] }).items)],
  ];
  for (const [name, call] of cases) {
    mock.reset();
    assert.deepEqual(await call(), body(name), name);
    assert.equal(`${mock.seen[0]!.method} ${mock.seen[0]!.path}`, `${req(name).method} ${req(name).path}`, name);
  }
});

test('include=liquidity reaches analytics and bulk analytics; movers takes sort', async () => {
  mock.route(`GET /v1/cards/${CARD}/analytics`, () => ({ status: 200, body: { data: {} } }));
  await flipzi.analytics(CARD, { include: 'liquidity' });
  assert.equal(mock.seen[0]!.query['include'], 'liquidity');
  mock.reset();
  mock.route('POST /v1/cards/bulk/analytics', () => ({ status: 200, body: { data: [] } }));
  await flipzi.bulkAnalytics([CARD], { include: 'liquidity' });
  assert.equal((mock.seen[0]!.body as { include: string }).include, 'liquidity');
  mock.reset();
  mock.route('GET /v1/market/movers', () => ({ status: 200, body: { data: {} } }));
  await flipzi.movers({ game: 'pokemon', sort: 'liquidity' });
  assert.equal(mock.seen[0]!.query['sort'], 'liquidity');
});

test('parseTitles sends 50 titles a request and merges the pages', async () => {
  mock.route('POST /v1/parse-title', (s) => ({
    status: 200,
    body: { data: (s.body as { titles: string[] }).titles.map((t) => ({ title: t })), meta: { game: 'pokemon' } },
  }));
  const titles = Array.from({ length: 120 }, (_, i) => `title ${i}`);
  const res = await flipzi.parseTitles(titles, { game: 'pokemon' });
  assert.deepEqual(mock.seen.map((s) => (s.body as { titles: string[] }).titles.length), [50, 50, 20]);
  assert.equal((mock.seen[0]!.body as { game: string }).game, 'pokemon');
  assert.equal(res.data?.length, 120);
});

test('bulkGradingValue never sends more than 100 ids a request', async () => {
  mock.route('POST /v1/cards/bulk/grading-value', () => ({ status: 200, body: { data: [], not_found: [] } }));
  const ids = Array.from({ length: 150 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
  await flipzi.bulkGradingValue(ids, {}, { chunkSize: 500 });
  assert.deepEqual(mock.seen.map((s) => (s.body as { card_ids: string[] }).card_ids.length), [100, 50]);
});

test('valueCollection sends rows as JSON, a CSV as a multipart upload', async () => {
  mock.route('POST /v1/collections/value', () => ({ status: 200, body: { items: [], unmatched: [], totals: {}, meta: {} } }));
  await flipzi.valueCollection([{ name: 'Charizard ex', set: 'OBF', number: '125', quantity: 2 } as never]);
  assert.equal(mock.seen[0]!.headers['content-type'], 'application/json');
  assert.equal((mock.seen[0]!.body as { items: unknown[] }).items.length, 1);
  mock.reset();
  mock.route('POST /v1/collections/value', () => ({ status: 200, body: { items: [], unmatched: [], totals: {}, meta: {} } }));
  await flipzi.valueCollection({ csv: 'Name,Set\nCharizard ex,OBF\n', source: 'collectr' });
  assert.match(String(mock.seen[0]!.headers['content-type']), /^multipart\/form-data; boundary=/);
  assert.match(String(mock.seen[0]!.body), /name="source"\r\n\r\ncollectr/);
  assert.match(String(mock.seen[0]!.body), /Charizard ex,OBF/);
});

test('iterGaps follows next_cursor', async () => {
  const q = req('gaps').query as Record<string, string>;
  mock.enqueue('GET /v1/market/gaps', { status: 200, body: { data: [{ card_id: 'a' }, { card_id: 'b' }], next_cursor: 'c2' } });
  mock.enqueue('GET /v1/market/gaps', { status: 200, body: { data: [{ card_id: 'c' }], next_cursor: null } });
  const got: string[] = [];
  for await (const g of flipzi.iterGaps(q as never)) got.push((g as { card_id: string }).card_id);
  assert.deepEqual(got, ['a', 'b', 'c']);
  assert.equal(mock.seen[1]!.query['cursor'], 'c2');
});
