// node --test test/ (after npm run build). Offline: the API is a local mock server.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseCsv, toCsv, sniffDelimiter } from '../dist/csv.js';
import { detectLayout, extractId, inferSource, LayoutError } from '../dist/detect.js';
import { Client, CliError } from '../dist/api.js';
import { rowsToCandidates, runCheck } from '../dist/run.js';
import { priceableIds } from '../dist/examples.js';
import { terminalReport, htmlReport } from '../dist/report.js';

const CLI = fileURLToPath(new URL('../dist/cli.js', import.meta.url));

// ---- the mock API ---------------------------------------------------------------------

/** Answers like api-data's /v1/migrate/check for a fixed catalogue. */
const KNOWN = {
  'pokemontcg:sv3-125': { name: 'Charizard ex', priced: true },
  'pokemontcg:base1-4': { name: 'Charizard', priced: true },
  'tcgplayer:254761': { name: 'Zapdos', priced: true },
  'tcgplayer:111': { name: 'Unpriced Thing', priced: false },
  'cardmarket:273752': { name: 'Pidgey', priced: true },
};
function answer(item, ids) {
  const key = `${item.source}:${item.source === 'pokemontcg' ? String(item.id).toLowerCase() : item.id}`;
  const valid = item.source === 'pokemontcg' ? /^[a-z0-9]+-[a-z0-9_!?]+$/i.test(item.id) : /^[1-9][0-9]{0,9}$/.test(item.id);
  if (!valid) return { source: item.source, id: item.id, status: 'unmatched', reason: 'invalid' };
  const k = KNOWN[key];
  if (!k) {
    if (key === 'cardmarket:585927') return { source: item.source, id: item.id, status: 'unmatched', reason: 'sealed_product', sealed_id: ids ? 'sealed-1' : null };
    return { source: item.source, id: item.id, status: 'unmatched', reason: 'unknown' };
  }
  return {
    source: item.source, id: item.id, status: 'matched', card_id: ids ? `card-${key}` : null,
    card: { name: k.name, game: 'pokemon', set_id: 's', set_name: 'Set, "quoted"', number: '1', printing: null },
    cards_count: 1, price_available: k.priced, price_sources: k.priced ? ['tcgplayer', 'cardmarket'] : [],
  };
}

async function withServer(opts, fn) {
  const log = [];
  let throttled = 0;
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      log.push({ method: req.method, url: req.url, key: req.headers['x-api-key'], client: req.headers['x-flipzi-client'], body: body ? JSON.parse(body) : null });
      const send = (status, json, headers = {}) => {
        res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
        res.end(JSON.stringify(json));
      };
      if (req.headers['x-api-key'] !== 'fz_test_ok' && req.headers['x-api-key'] !== 'fz_test_free') {
        return send(401, { error: { code: 'API_KEY_INVALID', message: 'Invalid API key.' } });
      }
      const ids = req.headers['x-api-key'] === 'fz_test_ok';
      if (req.method === 'POST' && req.url === '/v1/migrate/check') {
        if (opts.throttleFirst && throttled < opts.throttleFirst) {
          throttled++;
          return send(429, { error: { code: 'RATE_LIMITED', message: 'slow down' } }, { 'Retry-After': '1' });
        }
        if (opts.limitReached) return send(429, { error: { code: 'MIGRATE_LIMIT_REACHED', message: 'This account has checked 100,000 ids this month.' } });
        const items = JSON.parse(body).items;
        if (items.length > 1000) return send(422, { error: { code: 'BULK_LIMIT_EXCEEDED', message: 'too many' } });
        return send(200, { data: items.map((i) => answer(i, ids)), summary: {}, ids_included: ids,
          allowance: { allowed: true, limit: 100000, used: items.length, remaining: 100000 - items.length, period: '2026-12' } });
      }
      if (req.method === 'GET' && req.url.startsWith('/v1/migrate/estimate')) {
        const q = new URL(req.url, 'http://x').searchParams;
        const units = Number(q.get('cards')) * Number(q.get('refreshes_per_day')) * 30;
        const plans = [
          { plan: 'basic', monthly_units: 15000, amount_cents: 1999, currency: 'EUR', rate_per_min: 60, bulk_cap: 25 },
          { plan: 'pro', monthly_units: 100000, amount_cents: 4999, currency: 'EUR', rate_per_min: 180, bulk_cap: 100 },
          { plan: 'ultra', monthly_units: 500000, amount_cents: 9900, currency: 'EUR', rate_per_min: 600, bulk_cap: 500 },
        ];
        return send(200, { data: { cards: Number(q.get('cards')), refreshes_per_day: Number(q.get('refreshes_per_day')), days: 30,
          units_per_card: 1, units_per_month: units, recommended_plan: plans.find((p) => p.monthly_units >= units) ?? null, plans,
          pricing_url: 'https://flipzi.io/api/pricing/', note: 'EUR' } });
      }
      send(404, { error: { code: 'NOT_FOUND', message: 'Endpoint not found.' } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    return await fn(base, log);
  } finally {
    server.close();
  }
}

function runCli(args, env = {}) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, FLIPZI_API_KEY: '', ...env } });
}

// spawnSync would block the mock server's event loop, so CLI runs against it are async spawns.
function cliAgainstMock(args, env, opts = {}) {
  return withServer(opts, async (base, log) => {
    const { spawn } = await import('node:child_process');
    const child = spawn(process.execPath, [CLI, ...args, '--base-url', base], { env: { ...process.env, FLIPZI_API_KEY: '', ...env } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    const status = await new Promise((r) => child.on('close', r));
    return { status, stdout, stderr, log };
  });
}

// ---- csv ------------------------------------------------------------------------------

test('csv: quotes, doubled quotes, CRLF, BOM, blank lines', () => {
  const rows = parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n\r\n1,\n');
  assert.deepEqual(rows, [['a', 'b'], ['x, y', 'say "hi"'], ['1', '']]);
});

test('csv: delimiter sniffing', () => {
  assert.equal(sniffDelimiter('a;b;c\n1;2;3'), ';');
  assert.equal(sniffDelimiter('a\tb\n'), '\t');
  assert.equal(sniffDelimiter('"a;b",c\n'), ',');
  assert.deepEqual(parseCsv('id;name\n1;x'), [['id', 'name'], ['1', 'x']]);
});

test('csv: writer round-trips', () => {
  const text = toCsv(['a', 'b'], [['x, y', 'say "hi"'], [null, 3]]);
  assert.deepEqual(parseCsv(text), [['a', 'b'], ['x, y', 'say "hi"'], ['', '3']]);
});

// ---- detect ---------------------------------------------------------------------------

test('detect: named columns, preference order, name column', () => {
  const l = detectLayout([['Name', 'Cardmarket ID', 'tcgplayer_product_id', 'PokemonTCG ID'], ['Pikachu', '1', '2', 'sv3-1']]);
  assert.equal(l.hasHeader, true);
  assert.deepEqual(l.columns.map((c) => c.source), ['pokemontcg', 'tcgplayer', 'cardmarket']);
  assert.equal(l.nameIndex, 0);
});

test('detect: headerless list of ids', () => {
  const l = detectLayout([['sv3-125'], ['base1-4']]);
  assert.equal(l.hasHeader, false);
  assert.equal(l.columns[0].source, 'pokemontcg');
  assert.throws(() => detectLayout([['254761'], ['273752']]), LayoutError);
  assert.equal(detectLayout([['254761'], ['273752']], { forced: 'cardmarket' }).columns[0].source, 'cardmarket');
});

test('detect: generic id column decided by its values', () => {
  assert.equal(detectLayout([['id', 'qty'], ['sv3-125', '1'], ['base1-4', '2']]).columns[0].source, 'pokemontcg');
  assert.throws(() => detectLayout([['id'], ['254761']]), /pass --source/);
  assert.equal(inferSource(['https://www.tcgplayer.com/product/254761/pokemon-fossil-zapdos']), 'tcgplayer');
});

test('detect: --column and --source', () => {
  const rows = [['a', 'b'], ['1', '2']];
  assert.equal(detectLayout(rows, { column: 'b', forced: 'tcgplayer' }).columns[0].index, 1);
  assert.throws(() => detectLayout(rows, { column: 'zzz' }), /No column named/);
  assert.throws(() => detectLayout([['name'], ['x']]), /Found no id column/);
  const mixed = [['tcgplayer_id', 'cardmarket_id'], ['1', '2']];
  assert.deepEqual(detectLayout(mixed, { forced: 'cardmarket' }).columns.map((c) => c.source), ['cardmarket']);
});

test('detect: cell extraction', () => {
  assert.equal(extractId(' https://www.tcgplayer.com/product/254761/x?Language=English ', 'tcgplayer'), '254761');
  assert.equal(extractId('273752.0', 'cardmarket'), '273752');
  assert.equal(extractId(' SV3-125 ', 'pokemontcg'), 'SV3-125');
});

// ---- client ---------------------------------------------------------------------------

test('client: retries a rate limit after Retry-After, then succeeds', async () => {
  await withServer({ throttleFirst: 2 }, async (base, log) => {
    const waits = [];
    const c = new Client({ apiKey: 'fz_test_ok', baseUrl: base, sleep: async (ms) => waits.push(ms) });
    const res = await c.check([{ source: 'pokemontcg', id: 'sv3-125' }]);
    assert.equal(res.data[0].status, 'matched');
    assert.deepEqual(waits, [1000, 1000]);
    assert.equal(log.length, 3);
    assert.match(log[0].client, /^flipzi-migrate\//);
  });
});

test('client: refusals become actionable errors', async () => {
  await withServer({ limitReached: true }, async (base) => {
    const sleep = async () => {};
    await assert.rejects(new Client({ apiKey: 'bad', baseUrl: base, sleep }).check([{ source: 'tcgplayer', id: '1' }]), (e) => e instanceof CliError && /free key/.test(e.message));
    await assert.rejects(new Client({ apiKey: 'fz_test_ok', baseUrl: base, sleep }).check([{ source: 'tcgplayer', id: '1' }]), /MIGRATE_LIMIT_REACHED/);
  });
  await withServer({}, async (base) => {
    const c = new Client({ apiKey: 'fz_test_ok', baseUrl: base + '/nope', sleep: async () => {} });
    await assert.rejects(c.estimate(1, 1), /does not offer the migration check/);
  });
});

// ---- run ------------------------------------------------------------------------------

test('run: one id sent once, fallbacks to a row\'s second id, batches of 1,000', async () => {
  const csv = [['name', 'pokemontcg_id', 'tcgplayer_id']];
  csv.push(['Charizard ex', 'sv3-125', '']);
  csv.push(['Charizard ex again', 'SV3-125', '']);
  csv.push(['Zapdos', 'nope-1', '254761']);         // falls back to TCGplayer
  csv.push(['Nothing', '', '']);                    // no id
  csv.push(['Bad', '', 'abc']);                     // invalid
  for (let i = 0; i < 1500; i++) csv.push([`filler ${i}`, `zz${i}-1`, '']);
  await withServer({}, async (base, log) => {
    const c = new Client({ apiKey: 'fz_test_ok', baseUrl: base });
    const rows = rowsToCandidates(csv, detectLayout(csv));
    const run = await runCheck(c, rows);
    const checks = log.filter((l) => l.url === '/v1/migrate/check');
    assert.deepEqual(checks.map((l) => l.body.items.length), [1000, 503, 1]);
    assert.equal(checks[2].body.items[0].id, '254761');
    assert.equal(run.totals.rows, 1505);
    assert.equal(run.totals.matched, 3);
    assert.equal(run.totals.fallbacks, 1);
    assert.equal(run.totals.noId, 1);
    assert.equal(run.totals.reasons.invalid, 1);
    assert.equal(run.totals.reasons.unknown, 1500);
    assert.equal(run.rows[2].answer.source, 'tcgplayer');
    assert.equal(run.rows[0].line, 2);
    assert.equal(run.idsIncluded, true);
    assert.deepEqual(priceableIds(run).ids.sort(), ['card-pokemontcg:sv3-125', 'card-tcgplayer:254761']);

    const text = terminalReport(run, null, '/out', ['matched.csv']);
    assert.match(text, /Cards processed\s+1,505/);
    assert.match(text, /ID compatibility\s+0\.2%/);
    const html = htmlReport(run, null, '<script>.csv');
    assert.ok(html.includes('&lt;script&gt;.csv') && !html.includes('<script>'));
  });
});

test('run: free plan keeps pokemontcg ids priceable and counts the rest', async () => {
  const csv = [['pokemontcg_id', 'tcgplayer_id'], ['sv3-125', ''], ['', '254761']];
  await withServer({}, async (base) => {
    const run = await runCheck(new Client({ apiKey: 'fz_test_free', baseUrl: base }), rowsToCandidates(csv, detectLayout(csv)));
    assert.equal(run.idsIncluded, false);
    assert.deepEqual(priceableIds(run), { ids: ['sv3-125'], withoutId: 1 });
  });
});

// ---- the CLI end to end ---------------------------------------------------------------

test('cli: help, version, missing key, bad options', () => {
  assert.equal(runCli(['--version']).stdout.trim(), JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version);
  assert.match(runCli(['--help']).stdout, /npx flipzi-migrate check/);
  const noKey = runCli(['check', 'x.csv']);
  assert.equal(noKey.status, 2);
  assert.match(noKey.stderr, /No API key.*register/);
  assert.match(runCli(['check', 'x.csv', '--key', 'k', '--source', 'ebay']).stderr, /--source must be/);
  assert.match(runCli(['check', '/nonexistent.csv', '--key', 'k']).stderr, /Could not read/);
  assert.equal(runCli(['check', 'x.csv', '--bogus']).status, 2);
});

test('cli: check writes every file and the report', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'flipzi-migrate-'));
  try {
    const input = join(dir, 'collection.csv');
    writeFileSync(input, 'Name,PokemonTCG ID,Cardmarket ID\nCharizard ex,sv3-125,\nPidgey,,273752\nBooster box,,585927\nMystery,zzz1-1,\nZapdos,,\n');
    const out = join(dir, 'out');
    const r = await cliAgainstMock(['check', input, '--out', out, '--refresh', '2'], { FLIPZI_API_KEY: 'fz_test_ok' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Flipzi Migration Report/);
    assert.match(r.stdout, /Cards processed\s+5\n/);
    assert.match(r.stdout, /Successfully matched\s+2\n/);
    assert.match(r.stdout, /ID compatibility\s+40\.0%/);
    assert.match(r.stdout, /2x daily refresh\s+120 units/);
    assert.match(r.stdout, /Recommended plan\s+Basic/);
    assert.match(r.stdout, /Monthly cost\s+€19\.99/);
    for (const f of ['matched.csv', 'unmatched.csv', 'migration-report.html', 'migration-report.json', 'flipzi-card-ids.json',
      'examples/integration.js', 'examples/integration.py', 'examples/flipzi-card-ids.json']) {
      assert.ok(existsSync(join(out, f)), f);
    }
    const matched = parseCsv(readFileSync(join(out, 'matched.csv'), 'utf8'));
    assert.deepEqual(matched[0].slice(0, 4), ['line', 'source', 'source_id', 'flipzi_card_id']);
    assert.deepEqual(matched.slice(1).map((r) => [r[0], r[1], r[2], r[3], r[7], r[11]]), [
      ['2', 'pokemontcg', 'sv3-125', 'card-pokemontcg:sv3-125', 'Set, "quoted"', 'tcgplayer|cardmarket'],
      ['3', 'cardmarket', '273752', 'card-cardmarket:273752', 'Set, "quoted"', 'tcgplayer|cardmarket'],
    ]);
    const unmatched = parseCsv(readFileSync(join(out, 'unmatched.csv'), 'utf8'));
    assert.deepEqual(unmatched.slice(1).map((r) => [r[0], r[3], r[4], r[6]]), [
      ['4', 'sealed_product', 'sealed-1', 'Booster box'], ['5', 'unknown', '', 'Mystery'], ['6', 'no_id', '', 'Zapdos'],
    ]);
    const json = JSON.parse(readFileSync(join(out, 'migration-report.json'), 'utf8'));
    assert.equal(json.totals.matched, 2);
    assert.equal(json.estimate.units_per_month, 120);
    assert.match(readFileSync(join(out, 'examples/integration.js'), 'utf8'), /bulkPrices/);
    assert.match(readFileSync(join(out, 'examples/integration.py'), 'utf8'), /bulk_prices/);
    const est = r.log.find((l) => l.url.startsWith('/v1/migrate/estimate'));
    assert.equal(est.url, '/v1/migrate/estimate?cards=2&refreshes_per_day=2');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('cli: --json prints the JSON report only; stdin with --source', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'flipzi-migrate-'));
  try {
    const input = join(dir, 'ids.txt');
    writeFileSync(input, '254761\n111\n999\n');
    const r = await cliAgainstMock(['check', input, '--source', 'tcgplayer', '--json', '--out', join(dir, 'o'), '--examples', 'none'], { FLIPZI_API_KEY: 'fz_test_free' });
    assert.equal(r.status, 0, r.stderr);
    const json = JSON.parse(r.stdout);
    assert.equal(json.totals.rows, 3);
    assert.equal(json.totals.matched, 2);
    assert.equal(json.totals.priceAvailable, 1);
    assert.equal(json.ids_included, false);
    assert.equal(existsSync(join(dir, 'o', 'examples', 'integration.js')), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
