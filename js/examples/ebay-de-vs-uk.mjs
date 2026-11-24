// eBay DE vs UK sold prices for one card, side by side, per grade and language.
//
//   FLIPZI_API_KEY=fz_live_... node examples/ebay-de-vs-uk.mjs [card_id]
//
// One /marketplaces call (1 unit) returns every eBay marketplace; prices are
// converted to the currency you ask for, and `native` keeps the sold currency.
// Needs a plan with sold comps (pro and above).
import { Flipzi, Marketplace } from 'flipzi';

const cardId = process.argv[2] ?? '0908653a-ce24-4d7e-811e-78c2935bd822'; // Charizard ex, Obsidian Flames 125
const flipzi = new Flipzi({ baseUrl: process.env.FLIPZI_BASE_URL });

const { data } = await flipzi.marketplaces(cardId, { currency: 'eur' });
const pick = [Marketplace.EBAY_DE, Marketplace.EBAY_UK];

console.log(`Card ${cardId}, prices in EUR (native currency in brackets)\n`);
console.log('grade    lang  ' + pick.map((m) => m.padEnd(26)).join(''));
for (const g of data.grades ?? []) {
  const langs = [...new Set((g.marketplaces ?? []).map((m) => m.language))];
  for (const lang of langs) {
    const rows = pick.map((id) => g.marketplaces.find((x) => x.marketplace === id && x.language === lang));
    if (rows.every((m) => !m)) continue;
    const cells = rows.map((m) => {
      if (!m) return '-'.padEnd(26);
      const native = `${(m.native.price_minor / 100).toFixed(2)} ${m.native.currency}`;
      return `${(m.price_cents / 100).toFixed(2)} (${native}, n=${m.comps_30d})`.padEnd(26);
    });
    console.log(`${g.grade.padEnd(9)}${String(lang).padEnd(6)}${cells.join('')}`);
  }
}
