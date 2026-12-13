// What the run writes: the terminal report, matched.csv, unmatched.csv, the HTML and JSON reports.

import type { Estimate } from './api.js';
import { toCsv } from './csv.js';
import type { RunResult } from './run.js';

const REASON_TEXT: Record<string, string> = {
  known_unpriced: 'Flipzi has this card, but the id match is not verified yet, so no price is served under this id',
  sealed_product: 'A sealed product, not a single card: see GET /v1/sealed/{sealed_id}',
  unknown: 'Flipzi has nothing under this id',
  invalid: 'Not an id of this source (TCGplayer and Cardmarket ids are numbers; pokemontcg.io ids look like sv3-125)',
  no_id: 'The row has no id',
};

const n = (v: number): string => v.toLocaleString('en-US');
const pct = (part: number, whole: number): string => (whole === 0 ? '0.0%' : `${((part / whole) * 100).toFixed(1)}%`);
export const eur = (cents: number): string => `€${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;

export function terminalReport(run: RunResult, est: Estimate | null, outDir: string, files: readonly string[]): string {
  const t = run.totals;
  const W = 30;
  const line = (label: string, value: string): string => label + ' '.repeat(Math.max(1, W - label.length - value.length)) + value;
  const out = [
    'Flipzi Migration Report',
    '─'.repeat(W),
    line('Cards processed', n(t.rows)),
    line('Successfully matched', n(t.matched)),
    line('Unmatched', n(t.unmatched)),
    line('Price available', n(t.priceAvailable)),
    line('ID compatibility', pct(t.matched, t.rows)),
  ];
  if (est !== null) {
    out.push('', 'Estimated monthly usage');
    const label = est.refreshes_per_day === 1 ? 'Daily price refresh' : `${est.refreshes_per_day}x daily refresh`;
    out.push(line(label, `${n(est.units_per_month)} units`));
    out.push('');
    if (est.recommended_plan !== null) {
      out.push(line('Recommended plan', cap(est.recommended_plan.plan)));
      out.push(line('Monthly cost', eur(est.recommended_plan.amount_cents)));
    } else {
      out.push(line('Recommended plan', 'Custom'), '  More than any plan includes: hello@flipzi.io');
    }
  }
  if (!run.idsIncluded) {
    out.push('', 'Free plan: matched.csv lists each card but not its Flipzi id.',
      'Any paid plan returns the ids. pokemontcg.io ids also work as-is on every card route.');
  }
  if (t.fallbacks > 0) out.push('', `${n(t.fallbacks)} rows matched on their second id.`);
  out.push('', `Wrote ${files.length} files to ${outDir}:`, ...files.map((f) => `  ${f}`));
  return out.join('\n');
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export const MATCHED_HEADER = [
  'line', 'source', 'source_id', 'flipzi_card_id', 'name', 'game', 'set_id', 'set_name', 'number', 'printing',
  'price_available', 'price_sources', 'cards_count', 'input_name',
];
export const UNMATCHED_HEADER = ['line', 'source', 'source_id', 'reason', 'sealed_id', 'explanation', 'input_name'];

export function matchedCsv(run: RunResult): string {
  const rows = run.rows.filter((r) => r.answer?.status === 'matched').map((r) => {
    const a = r.answer!;
    const c = a.card!;
    return [r.line, a.source, a.id, a.card_id ?? '', c.name, c.game, c.set_id, c.set_name, c.number, c.printing,
      a.price_available ? 'yes' : 'no', (a.price_sources ?? []).join('|'), a.cards_count ?? 1, r.name];
  });
  return toCsv(MATCHED_HEADER, rows);
}

export function unmatchedCsv(run: RunResult): string {
  const rows = run.rows.filter((r) => r.answer?.status !== 'matched').map((r) => {
    const a = r.answer;
    const reason = a?.reason ?? 'no_id';
    return [r.line, a?.source ?? '', a?.id ?? '', reason, a?.sealed_id ?? '', REASON_TEXT[reason] ?? '', r.name];
  });
  return toCsv(UNMATCHED_HEADER, rows);
}

export function jsonReport(run: RunResult, est: Estimate | null, input: string): string {
  return JSON.stringify({
    generated_at: new Date().toISOString(),
    input,
    totals: { ...run.totals, id_compatibility: run.totals.rows === 0 ? 0 : run.totals.matched / run.totals.rows },
    ids_included: run.idsIncluded,
    distinct_ids_checked: run.checked,
    allowance: run.allowance,
    estimate: est,
  }, null, 2) + '\n';
}

const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/** A self-contained page: no scripts, no remote assets, readable offline and in both colour schemes. */
export function htmlReport(run: RunResult, est: Estimate | null, input: string): string {
  const t = run.totals;
  const tile = (label: string, value: string, sub = ''): string =>
    `<div class="tile"><div class="label">${esc(label)}</div><div class="value">${esc(value)}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div>`;
  const reasons = Object.entries({ ...t.reasons, no_id: t.noId })
    .filter(([, v]) => v > 0)
    .map(([k, v]) => `<tr><td><code>${esc(k)}</code></td><td class="num">${n(v)}</td><td>${esc(REASON_TEXT[k])}</td></tr>`)
    .join('');
  const sources = Object.entries(t.bySource)
    .filter(([, v]) => v.rows > 0)
    .map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${n(v.rows)}</td><td class="num">${n(v.matched)}</td><td class="num">${pct(v.matched, v.rows)}</td></tr>`)
    .join('');
  const misses = run.rows.filter((r) => r.answer?.status !== 'matched').slice(0, 100)
    .map((r) => `<tr><td class="num">${r.line}</td><td>${esc(r.answer?.source ?? '')}</td><td><code>${esc(r.answer?.id ?? '')}</code></td><td><code>${esc(r.answer?.reason ?? 'no_id')}</code></td><td>${esc(r.name ?? '')}</td></tr>`)
    .join('');
  const plans = est === null ? '' : est.plans.map((p) => {
    const fits = p.monthly_units >= est.units_per_month;
    const rec = est.recommended_plan?.plan === p.plan;
    return `<tr class="${rec ? 'rec' : ''}"><td>${esc(cap(p.plan))}${rec ? ' <span class="badge">recommended</span>' : ''}</td><td class="num">${n(p.monthly_units)}</td><td class="num">${esc(eur(p.amount_cents))}</td><td>${fits ? 'covers it' : `${pct(est.units_per_month, p.monthly_units)} of its units`}</td></tr>`;
  }).join('');
  const estimate = est === null ? '' : `
  <h2>Estimated monthly usage</h2>
  <p>Pricing <b>${n(est.cards)}</b> matched cards through <code>POST /v1/cards/bulk</code> (1 unit per card),
  ${est.refreshes_per_day === 1 ? 'once a day' : `${est.refreshes_per_day} times a day`}, over ${est.days} days:
  <b>${n(est.units_per_month)} units</b> a month.</p>
  <table><thead><tr><th>Plan</th><th class="num">Units a month</th><th class="num">Per month</th><th></th></tr></thead><tbody>${plans}</tbody></table>
  <p class="muted">${esc(est.note)} <a href="${esc(est.pricing_url)}">Plans and prices</a>.</p>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Flipzi Migration Report</title>
<style>
:root { --bg:#fff; --fg:#16181d; --muted:#5d6270; --line:#e4e6eb; --card:#f6f7f9; --accent:#2457d6; --good:#137a3a; }
@media (prefers-color-scheme: dark) { :root { --bg:#111317; --fg:#e8eaee; --muted:#9aa0ad; --line:#2a2e36; --card:#181b21; --accent:#7ea2ff; --good:#5fd08a; } }
* { box-sizing: border-box; }
body { margin:0; background:var(--bg); color:var(--fg); font:15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
main { max-width:960px; margin:0 auto; padding:32px 16px 64px; }
h1 { font-size:24px; margin:0 0 4px; } h2 { font-size:18px; margin:32px 0 8px; }
.muted { color:var(--muted); } code { font:13px ui-monospace, SFMono-Regular, Menlo, monospace; }
.tiles { display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:12px; margin-top:20px; }
.tile { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:14px; }
.tile .label { color:var(--muted); font-size:13px; } .tile .value { font-size:24px; font-weight:600; font-variant-numeric:tabular-nums; }
.tile .sub { color:var(--muted); font-size:12px; }
.bar { height:10px; border-radius:5px; background:var(--line); overflow:hidden; margin-top:16px; }
.bar span { display:block; height:100%; background:var(--good); }
.scroll { overflow-x:auto; }
table { width:100%; border-collapse:collapse; font-size:14px; }
th, td { text-align:left; padding:7px 8px; border-bottom:1px solid var(--line); vertical-align:top; }
th { color:var(--muted); font-weight:500; } .num { text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; }
tr.rec td { background:var(--card); } .badge { font-size:11px; color:var(--accent); border:1px solid var(--accent); border-radius:99px; padding:0 6px; margin-left:4px; }
a { color:var(--accent); } ol li { margin-bottom:6px; }
</style>
</head>
<body>
<main>
  <h1>Flipzi Migration Report</h1>
  <div class="muted">${esc(input)} · ${esc(new Date().toISOString().slice(0, 16).replace('T', ' '))} UTC</div>
  <div class="tiles">
    ${tile('Cards processed', n(t.rows))}
    ${tile('Matched', n(t.matched), pct(t.matched, t.rows))}
    ${tile('Unmatched', n(t.unmatched))}
    ${tile('Price available', n(t.priceAvailable), pct(t.priceAvailable, t.matched) + ' of matched')}
    ${tile('ID compatibility', pct(t.matched, t.rows))}
  </div>
  <div class="bar" role="img" aria-label="${esc(pct(t.matched, t.rows))} matched"><span style="width:${t.rows === 0 ? 0 : ((t.matched / t.rows) * 100).toFixed(2)}%"></span></div>
  ${run.idsIncluded ? '' : '<p class="muted">Checked on the free plan: matched.csv names each card but not its Flipzi id. Any paid plan returns the ids; pokemontcg.io ids also work as-is on every card route.</p>'}
  ${sources ? `<h2>By id source</h2><div class="scroll"><table><thead><tr><th>Source</th><th class="num">Rows</th><th class="num">Matched</th><th class="num">Rate</th></tr></thead><tbody>${sources}</tbody></table></div>` : ''}
  ${t.fallbacks > 0 ? `<p class="muted">${n(t.fallbacks)} rows matched on their second id.</p>` : ''}
  ${estimate}
  ${reasons ? `<h2>Why ids did not match</h2><div class="scroll"><table><thead><tr><th>Reason</th><th class="num">Rows</th><th></th></tr></thead><tbody>${reasons}</tbody></table></div>` : ''}
  ${misses ? `<h2>Unmatched rows${t.unmatched > 100 ? ' (first 100; all in unmatched.csv)' : ''}</h2><div class="scroll"><table><thead><tr><th class="num">Line</th><th>Source</th><th>Id</th><th>Reason</th><th>Name</th></tr></thead><tbody>${misses}</tbody></table></div>` : ''}
  <h2>Next steps</h2>
  <ol>
    <li><code>matched.csv</code> maps each of your ids to its Flipzi card${run.idsIncluded ? ' id' : ''}. Store it once.</li>
    <li>Run <code>examples/integration.js</code> or <code>examples/integration.py</code> to price the matched cards in bulk.</li>
    <li>Look up an unmatched card by name with <code>GET /v1/cards/search?q=</code>, or send <code>unmatched.csv</code> to hello@flipzi.io.</li>
  </ol>
  <p class="muted">Generated by flipzi-migrate. API reference: <a href="https://flipzi.io/docs/">flipzi.io/docs</a>.</p>
</main>
</body>
</html>
`;
}
