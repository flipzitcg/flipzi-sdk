// Integration examples written next to the report: they price the matched cards with the official SDKs.

import type { RunResult } from './run.js';

/**
 * The ids POST /v1/cards/bulk takes for the matched rows: the Flipzi card id where the check
 * returned one (paid plans), else a pokemontcg.io id, which bulk resolves itself. On the free
 * plan TCGplayer and Cardmarket matches have no id bulk can take; they are counted, not listed.
 */
export function priceableIds(run: RunResult): { ids: string[]; withoutId: number } {
  const ids = new Set<string>();
  let withoutId = 0;
  for (const r of run.rows) {
    const a = r.answer;
    if (a?.status !== 'matched') continue;
    if (a.card_id) ids.add(a.card_id);
    else if (a.source === 'pokemontcg') ids.add(a.id.toLowerCase());
    else withoutId++;
  }
  return { ids: [...ids], withoutId };
}

export function jsExample(): string {
  return `// Price every matched card with the official SDK.
//   npm install flipzi
//   FLIPZI_API_KEY=fz_live_... node integration.js
//
// flipzi-card-ids.json is the list flipzi-migrate wrote next to this file. bulkPrices() splits it
// into requests of your plan's bulk size and retries rate limits. 1 unit per card.

import { readFileSync } from 'node:fs';
import { Flipzi } from 'flipzi';

const flipzi = new Flipzi(); // reads FLIPZI_API_KEY
const ids = JSON.parse(readFileSync(new URL('./flipzi-card-ids.json', import.meta.url), 'utf8'));

const { data, not_found } = await flipzi.bulkPrices(ids, { currency: 'eur' });
for (const row of data) {
  const price = row.prices[0];
  console.log(row.requested_id ?? row.card_id, price ? price.price_formatted : 'no price');
}
console.log(\`\${data.length} cards priced, \${not_found.length} not found\`);
`;
}

export function pyExample(): string {
  return `"""Price every matched card with the official SDK.

    pip install flipzi
    FLIPZI_API_KEY=fz_live_... python integration.py

flipzi-card-ids.json is the list flipzi-migrate wrote next to this file. bulk_prices() splits it
into requests of your plan's bulk size and retries rate limits. 1 unit per card.
"""

import json
from pathlib import Path

from flipzi import Flipzi

flipzi = Flipzi()  # reads FLIPZI_API_KEY
ids = json.loads((Path(__file__).parent / "flipzi-card-ids.json").read_text())

res = flipzi.bulk_prices(ids, currency="eur")
for row in res["data"]:
    price = row["prices"][0]["price_formatted"] if row["prices"] else "no price"
    print(row.get("requested_id") or row["card_id"], price)
print(f"{len(res['data'])} cards priced, {len(res['not_found'])} not found")
`;
}
