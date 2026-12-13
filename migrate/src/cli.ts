#!/usr/bin/env node
// flipzi-migrate: check a card id list against the Flipzi Data API and write the migration report.

import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join, resolve, basename } from 'node:path';
import { parseArgs } from 'node:util';
import { Client, CliError, DEFAULT_BASE_URL, SIGNUP_URL, VERSION, type Estimate } from './api.js';
import { parseCsv } from './csv.js';
import { detectLayout, LayoutError, SOURCES, type Source } from './detect.js';
import { jsExample, priceableIds, pyExample } from './examples.js';
import { htmlReport, jsonReport, matchedCsv, terminalReport, unmatchedCsv } from './report.js';
import { rowsToCandidates, runCheck } from './run.js';

const HELP = `flipzi-migrate ${VERSION}: check your card ids against the Flipzi Data API.

Usage
  npx flipzi-migrate check <file.csv> [options]
  cat ids.txt | npx flipzi-migrate check - --source tcgplayer

The file is a CSV (comma, semicolon or tab) or a list of ids, one a line. Id columns are found
by name: pokemontcg_id, tcgplayer_id (or productId, or a tcgplayer.com/product/ URL),
cardmarket_id (or idProduct). A row with several ids is matched on the first that resolves.

Options
  --key <key>          API key. Default: $FLIPZI_API_KEY. Free key: ${SIGNUP_URL}
  --source <source>    pokemontcg, tcgplayer or cardmarket: the source of an id column whose
                       name does not say (needed for a column of plain numbers), and the only
                       source checked.
  --column <name>      The id column to read, when the file has several.
  --refresh <n>        Price refreshes a day, for the usage estimate. Default: 1.
  --out <dir>          Where to write the files. Default: ./flipzi-migration
  --examples <lang>    js, python, both or none. Default: both.
  --json               Print the JSON report instead of the text one.
  --base-url <url>     Default: $FLIPZI_BASE_URL or ${DEFAULT_BASE_URL}
  -h, --help           This help.
  -v, --version        The version.

The check costs no API units. Each account may check 100,000 ids a month.

Writes matched.csv, unmatched.csv, migration-report.html, migration-report.json,
flipzi-card-ids.json and examples/integration.{js,py}.`;

export async function main(argv: string[], env: NodeJS.ProcessEnv = process.env): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      key: { type: 'string' },
      source: { type: 'string' },
      column: { type: 'string' },
      refresh: { type: 'string' },
      out: { type: 'string' },
      examples: { type: 'string' },
      json: { type: 'boolean' },
      'base-url': { type: 'string' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
  if (values.version) {
    console.log(VERSION);
    return 0;
  }
  const [command, file, ...rest] = positionals;
  if (values.help || command === undefined || command === 'help') {
    console.log(HELP);
    return values.help || command === 'help' ? 0 : 1;
  }
  if (command !== 'check') throw new CliError(`Unknown command "${command}". Run flipzi-migrate --help.`);
  if (file === undefined) throw new CliError('Name the file to check: flipzi-migrate check collection.csv');
  if (rest.length > 0) throw new CliError(`Unexpected argument "${rest[0]}".`);

  const apiKey = values.key ?? env['FLIPZI_API_KEY'] ?? '';
  if (apiKey === '') {
    throw new CliError(`No API key. Pass --key or set FLIPZI_API_KEY. A free key takes a minute: ${SIGNUP_URL}`);
  }
  const source = values.source?.toLowerCase();
  if (source !== undefined && !SOURCES.includes(source as Source)) {
    throw new CliError(`--source must be one of ${SOURCES.join(', ')}.`);
  }
  const refresh = values.refresh === undefined ? 1 : Number(values.refresh);
  if (!Number.isInteger(refresh) || refresh < 1 || refresh > 96) throw new CliError('--refresh must be a whole number from 1 to 96.');
  const examples = (values.examples ?? 'both').toLowerCase();
  if (!['js', 'python', 'both', 'none'].includes(examples)) throw new CliError('--examples must be js, python, both or none.');

  let text: string;
  try {
    text = readFileSync(file === '-' ? 0 : file, 'utf8');
  } catch (e) {
    throw new CliError(`Could not read ${file}: ${(e as Error).message}`);
  }
  const csv = parseCsv(text);
  if (csv.length === 0) throw new CliError(`${file} is empty.`);
  let layout;
  try {
    layout = detectLayout(csv, { forced: source as Source | undefined, column: values.column });
  } catch (e) {
    if (e instanceof LayoutError) throw new CliError(e.message);
    throw e;
  }
  const rows = rowsToCandidates(csv, layout);
  const log = (s: string): void => {
    if (!values.json) process.stderr.write(s);
  };
  log(`Reading ${rows.length.toLocaleString('en-US')} rows: ${layout.columns.map((c) => `${c.header} (${c.source})`).join(', ')}\n`);

  const client = new Client({ apiKey, baseUrl: values['base-url'] ?? env['FLIPZI_BASE_URL'] ?? DEFAULT_BASE_URL });
  const tty = process.stderr.isTTY && !values.json;
  const run = await runCheck(client, rows, (done, total) => {
    if (tty) process.stderr.write(`\rChecked ${done.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} ids`);
  });
  if (tty) process.stderr.write('\n');

  let est: Estimate | null = null;
  try {
    est = await client.estimate(run.totals.matched, refresh);
  } catch (e) {
    log(`Could not get the usage estimate: ${(e as Error).message}\n`);
  }

  const outDir = resolve(values.out ?? 'flipzi-migration');
  const input = file === '-' ? 'stdin' : basename(file);
  const { ids } = priceableIds(run);
  const files: Array<[string, string]> = [
    ['matched.csv', matchedCsv(run)],
    ['unmatched.csv', unmatchedCsv(run)],
    ['migration-report.html', htmlReport(run, est, input)],
    ['migration-report.json', jsonReport(run, est, input)],
    ['flipzi-card-ids.json', JSON.stringify(ids, null, 2) + '\n'],
  ];
  if (examples === 'js' || examples === 'both') files.push([join('examples', 'integration.js'), jsExample()]);
  if (examples === 'python' || examples === 'both') files.push([join('examples', 'integration.py'), pyExample()]);
  if (files.some(([f]) => f.startsWith('examples'))) {
    // The examples read the id list from their own folder.
    files.push([join('examples', 'flipzi-card-ids.json'), JSON.stringify(ids, null, 2) + '\n']);
  }
  mkdirSync(join(outDir, 'examples'), { recursive: true });
  for (const [name, body] of files) {
    const path = join(outDir, name);
    writeFileSync(`${path}.tmp`, body);
    renameSync(`${path}.tmp`, path);
  }

  if (values.json) {
    process.stdout.write(jsonReport(run, est, input));
  } else {
    console.log('\n' + terminalReport(run, est, outDir, files.map(([f]) => f)));
  }
  return 0;
}

// Run when executed, not when imported by the tests.
const invoked = process.argv[1] !== undefined && /flipzi-migrate$|cli\.js$/.test(process.argv[1]);
if (invoked) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e: unknown) => {
      if (e instanceof CliError || (e as { code?: string }).code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION') {
        console.error(`flipzi-migrate: ${(e as Error).message}`);
        process.exit(2);
      }
      console.error(e);
      process.exit(1);
    },
  );
}
