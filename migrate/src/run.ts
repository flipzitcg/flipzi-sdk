// Read the rows, check every id once, fall back to a row's other ids, and total it up.

import { BATCH, type CheckAnswer, type CheckItem, type Client, type Allowance, type Reason } from './api.js';
import { extractId, type Layout, type Source, SOURCES } from './detect.js';

export interface RowResult {
  /** 1-based line of the row in the input file. */
  line: number;
  name: string | null;
  /** The ids the row carries, best first. */
  candidates: CheckItem[];
  /** The answer that decided the row: the first match, else the first id's miss. Null for a row with no id. */
  answer: CheckAnswer | null;
}

export interface Totals {
  rows: number;
  matched: number;
  unmatched: number;
  priceAvailable: number;
  noId: number;
  reasons: Record<Reason, number>;
  bySource: Record<Source, { rows: number; matched: number }>;
  /** Matched rows that matched on a row's second or later id. */
  fallbacks: number;
}

export interface RunResult {
  rows: RowResult[];
  totals: Totals;
  idsIncluded: boolean;
  allowance: Allowance | null;
  /** Distinct ids sent to the API. */
  checked: number;
}

const key = (i: CheckItem): string => `${i.source}:${i.source === 'pokemontcg' ? i.id.toLowerCase() : i.id}`;

/** Each data row's ids, best first, and its name. */
export function rowsToCandidates(rows: readonly string[][], layout: Layout): RowResult[] {
  const out: RowResult[] = [];
  const data = layout.hasHeader ? rows.slice(1) : rows;
  data.forEach((r, i) => {
    const candidates: CheckItem[] = [];
    for (const c of layout.columns) {
      const cell = r[c.index] ?? '';
      if (cell.trim() === '') continue;
      const item = { source: c.source, id: extractId(cell, c.source) };
      if (!candidates.some((x) => key(x) === key(item))) candidates.push(item);
    }
    const name = layout.nameIndex !== null ? (r[layout.nameIndex] ?? '').trim() || null : null;
    out.push({ line: i + 1 + (layout.hasHeader ? 1 : 0), name, candidates, answer: null });
  });
  return out;
}

/**
 * Check every row. Round 1 sends each row's best id; each later round sends the next id of the
 * rows still unmatched. An id is sent once however many rows carry it.
 */
export async function runCheck(
  client: Client,
  rows: RowResult[],
  onProgress: (done: number, total: number) => void = () => {},
): Promise<RunResult> {
  const answers = new Map<string, CheckAnswer>();
  let idsIncluded = true;
  let allowance: Allowance | null = null;
  const firstRound = new Set(rows.flatMap((r) => (r.candidates[0] ? [key(r.candidates[0])] : [])));
  let done = 0;

  for (let round = 0; ; round++) {
    const pending = new Map<string, CheckItem>();
    for (const r of rows) {
      const c = r.candidates[round];
      if (c === undefined || r.candidates.slice(0, round).some((p) => answers.get(key(p))?.status === 'matched')) continue;
      if (!answers.has(key(c))) pending.set(key(c), c);
    }
    if (pending.size === 0 && rows.every((r) => r.candidates.length <= round)) break;
    const items = [...pending.values()];
    const total = round === 0 ? firstRound.size : done + items.length;
    for (let i = 0; i < items.length; i += BATCH) {
      const res = await client.check(items.slice(i, i + BATCH));
      idsIncluded = res.ids_included;
      allowance = res.allowance;
      for (const a of res.data) answers.set(key(a), a);
      done += Math.min(BATCH, items.length - i);
      onProgress(done, Math.max(total, done));
    }
  }

  for (const r of rows) {
    const decided = r.candidates.map((c) => answers.get(key(c))).filter((a): a is CheckAnswer => a !== undefined);
    r.answer = decided.find((a) => a.status === 'matched') ?? decided[0] ?? null;
  }
  return { rows, totals: totalsOf(rows), idsIncluded, allowance, checked: answers.size };
}

export function totalsOf(rows: readonly RowResult[]): Totals {
  const t: Totals = {
    rows: rows.length, matched: 0, unmatched: 0, priceAvailable: 0, noId: 0, fallbacks: 0,
    reasons: { known_unpriced: 0, sealed_product: 0, unknown: 0, invalid: 0 },
    bySource: Object.fromEntries(SOURCES.map((s) => [s, { rows: 0, matched: 0 }])) as Totals['bySource'],
  };
  for (const r of rows) {
    const a = r.answer;
    if (a === null) {
      t.unmatched++;
      t.noId++;
      continue;
    }
    const src = (a.status === 'matched' ? a.source : r.candidates[0]?.source) ?? a.source;
    t.bySource[src].rows++;
    if (a.status === 'matched') {
      t.matched++;
      t.bySource[src].matched++;
      if (a.price_available) t.priceAvailable++;
      if (r.candidates[0] && key(r.candidates[0]) !== key(a)) t.fallbacks++;
    } else {
      t.unmatched++;
      if (a.reason) t.reasons[a.reason]++;
    }
  }
  return t;
}
