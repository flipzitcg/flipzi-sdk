// Price my collection: value a list of cards, with quantities and grades.
//
//   FLIPZI_API_KEY=fz_live_... node examples/price-my-collection.mjs
//
// One bulk request per grade (1 unit per card), split to your plan's bulk cap.
// On the free sandbox plan, which has no bulk endpoint, it falls back to one
// /price call per card.
import { Flipzi, FlipziError } from 'flipzi';

const collection = [
  { cardId: '0908653a-ce24-4d7e-811e-78c2935bd822', qty: 2 },                   // Charizard ex, Obsidian Flames 125
  { cardId: 'bae3729e-4d27-4c7e-adf6-b7a6477552fe', qty: 1 },                   // Charizard ex, Obsidian Flames 215
  { cardId: 'bae3729e-4d27-4c7e-adf6-b7a6477552fe', qty: 1, grade: 'PSA_10' },
];

const flipzi = new Flipzi({ baseUrl: process.env.FLIPZI_BASE_URL }); // key from FLIPZI_API_KEY
const currency = 'eur';

async function pricesFor(grade, ids) {
  try {
    const res = await flipzi.bulkPrices(ids, { grade, currency });
    return new Map(res.data.map((row) => [row.card_id, row.prices.find((p) => p.grade === grade)]));
  } catch (e) {
    if (!(e instanceof FlipziError) || e.code !== 'PLAN_FEATURE_LOCKED') throw e;
    const out = new Map();
    for (const id of ids) {
      const res = await flipzi.price(id, { grade, currency });
      out.set(id, res.data.prices.find((p) => p.grade === grade));
    }
    return out;
  }
}

const byGrade = new Map();
for (const item of collection) {
  const grade = item.grade ?? 'RAW';
  byGrade.set(grade, [...(byGrade.get(grade) ?? []), item.cardId]);
}

let totalCents = 0;
for (const [grade, ids] of byGrade) {
  const prices = await pricesFor(grade, [...new Set(ids)]);
  for (const item of collection.filter((i) => (i.grade ?? 'RAW') === grade)) {
    const p = prices.get(item.cardId);
    const line = p ? p.price_cents * item.qty : 0;
    totalCents += line;
    console.log(
      `${item.cardId}  ${grade.padEnd(7)} x${item.qty}  ` +
        (p ? `${(p.price_cents / 100).toFixed(2)} each  ${(line / 100).toFixed(2)}` : 'no price'),
    );
  }
}
console.log(`Total: ${(totalCents / 100).toFixed(2)} ${currency.toUpperCase()}`);
console.log(`Units left this month: ${flipzi.lastResponse?.quotaRemaining ?? 'n/a'}`);
