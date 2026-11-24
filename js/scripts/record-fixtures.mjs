// Records real Data API responses into ../fixtures/, shared by the js and python mock servers.
//
//   FLIPZI_API_KEY=fz_live_... node scripts/record-fixtures.mjs
//   FLIPZI_BASE_URL=http://127.0.0.1:8090 node scripts/record-fixtures.mjs
//
// Each fixture is {request, status, headers, body}. A request costs units on a
// real key (about 40 here); an ultra-or-higher plan is needed for every route.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const BASE = (process.env.FLIPZI_BASE_URL || 'https://data.flipzi.io').replace(/\/+$/, '');
const KEY = process.env.FLIPZI_API_KEY || '';
const OUT = new URL('../../fixtures/', import.meta.url);
const CARD = '0908653a-ce24-4d7e-811e-78c2935bd822'; // Charizard ex, Obsidian Flames 125
const CARD2 = 'bae3729e-4d27-4c7e-adf6-b7a6477552fe'; // Charizard ex, Obsidian Flames 215
const KEEP = ['content-type', 'cache-control', 'etag', 'x-request-id', 'retry-after',
  'x-quota-limit', 'x-quota-remaining', 'x-quota-period', 'x-quota-scope',
  'x-ratelimit-limit', 'x-ratelimit-remaining', 'x-ratelimit-reset'];

const since = new Date(Date.now() - 6 * 86400e3).toISOString().slice(0, 19) + 'Z';
const steps = [
  ['health', 'GET', '/v1/meta/health'],
  ['usage', 'GET', '/v1/meta/usage'],
  ['games', 'GET', '/v1/catalog/games'],
  ['sets-p1', 'GET', '/v1/catalog/sets', { game: 'cyberpunk', page_size: 5, page: 1 }],
  ['sets-p2', 'GET', '/v1/catalog/sets', { game: 'cyberpunk', page_size: 5, page: 2 }],
  ['sets-p3', 'GET', '/v1/catalog/sets', { game: 'cyberpunk', page_size: 5, page: 3 }],
  ['set-cards', 'GET', '/v1/catalog/sets/sv03/cards', { game: 'pokemon', page_size: 3 }],
  ['set-analytics', 'GET', '/v1/catalog/sets/sv03/analytics', { game: 'pokemon' }],
  ['search', 'GET', '/v1/cards/search', { q: 'charizard ex', game: 'pokemon', page_size: 3 }],
  ['updates-p1', 'GET', '/v1/cards/updates', { since, limit: 2, game: 'pokemon' }],
  ['card', 'GET', `/v1/cards/${CARD}`],
  ['price', 'GET', `/v1/cards/${CARD}/price`],
  ['price-2', 'GET', `/v1/cards/${CARD2}/price`],
  ['history', 'GET', `/v1/cards/${CARD}/history`, { period: '30d' }],
  ['sold', 'GET', `/v1/cards/${CARD}/sold`],
  ['marketplaces', 'GET', `/v1/cards/${CARD}/marketplaces`],
  ['marketplaces-de', 'GET', `/v1/cards/${CARD}/marketplaces`, { marketplace: 'ebay_de' }],
  ['marketplaces-uk', 'GET', `/v1/cards/${CARD}/marketplaces`, { marketplace: 'ebay_uk' }],
  ['sales', 'GET', `/v1/cards/${CARD}/sales`, { page_size: 3 }],
  ['printings', 'GET', `/v1/cards/${CARD}/printings`],
  ['analytics', 'GET', `/v1/cards/${CARD}/analytics`],
  ['cardmarket', 'GET', `/v1/cards/${CARD}/cardmarket`],
  ['cardmarket-history', 'GET', `/v1/cards/${CARD}/cardmarket/history`, { days: 7 }],
  ['population', 'GET', `/v1/cards/${CARD}/population`],
  ['lookup', 'GET', '/v1/cards/lookup', { pokemontcg_id: 'sv3-125' }],
  ['movers', 'GET', '/v1/market/movers', { game: 'pokemon', limit: 3 }],
  ['sealed-comparisons', 'GET', '/v1/sealed/comparisons', { game: 'pokemon' }],
  ['bulk', 'POST', '/v1/cards/bulk', {}, { card_ids: [CARD, CARD2, '00000000-0000-4000-8000-000000000000'] }],
  ['bulk-analytics', 'POST', '/v1/cards/bulk/analytics', {}, { card_ids: [CARD, CARD2] }],
  ['bulk-cardmarket', 'POST', '/v1/cards/bulk/cardmarket', {}, { card_ids: [CARD] }],
  ['err-not-found', 'GET', '/v1/cards/00000000-0000-4000-8000-000000000000'],
  ['err-invalid-uuid', 'GET', '/v1/cards/charizard'],
  ['err-invalid-input', 'GET', '/v1/catalog/sets'],
];

async function record(name, method, path, query = {}, body = null) {
  const qs = new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)])).toString();
  const res = await fetch(BASE + path + (qs ? '?' + qs : ''), {
    method,
    headers: { 'X-API-Key': KEY, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const headers = {};
  for (const h of KEEP) { const v = res.headers.get(h); if (v !== null) headers[h] = v; }
  const fixture = {
    request: { method, path, query: Object.fromEntries(Object.entries(query).map(([k, v]) => [k, String(v)])), body },
    recorded: new Date().toISOString().slice(0, 10),
    status: res.status,
    headers,
    body: text ? JSON.parse(text) : null,
  };
  writeFileSync(new URL(`${name}.json`, OUT), JSON.stringify(fixture, null, 2) + '\n');
  console.log(`${String(res.status).padEnd(4)} ${name}`);
  return fixture;
}

mkdirSync(OUT, { recursive: true });
for (const s of steps) await record(...s);

// Follow-ups that need ids from earlier answers.
const load = (name) => JSON.parse(readFileSync(new URL(`${name}.json`, OUT), 'utf8'));
const p1 = load('updates-p1');
if (p1.body?.next_cursor) await record('updates-p2', 'GET', '/v1/cards/updates', { cursor: p1.body.next_cursor, limit: 2 });
const sc = load('sealed-comparisons');
const box = sc.body?.data?.[0];
if (box) {
  await record('sealed-comparison', 'GET', `/v1/sealed/comparisons/${box.slug}`, { history_days: 7 });
  await record('sealed-cardmarket', 'GET', `/v1/sealed/${box.id}/cardmarket`);
}
