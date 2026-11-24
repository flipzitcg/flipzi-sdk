"""eBay DE vs UK sold prices for one card, side by side, per grade and language.

    FLIPZI_API_KEY=fz_live_... python examples/ebay_de_vs_uk.py [card_id]

One marketplaces() call (1 unit) returns every eBay marketplace; prices are
converted to the currency you ask for, and `native` keeps the sold currency.
Needs a plan with sold comps (pro and above).
"""
import os
import sys

from flipzi import Flipzi, Marketplace

card_id = sys.argv[1] if len(sys.argv) > 1 else "0908653a-ce24-4d7e-811e-78c2935bd822"  # Charizard ex, Obsidian Flames 125
PICK = [Marketplace.EBAY_DE, Marketplace.EBAY_UK]

with Flipzi(base_url=os.environ.get("FLIPZI_BASE_URL")) as flipzi:  # key from FLIPZI_API_KEY
    data = flipzi.marketplaces(card_id, currency="eur")["data"]

print(f"Card {card_id}, prices in EUR (native currency in brackets)\n")
print("grade    lang  " + "".join(f"{m.value:<26}" for m in PICK))
for g in data.get("grades", []):
    rows = g.get("marketplaces", [])
    for lang in dict.fromkeys(r["language"] for r in rows):
        picked = [next((r for r in rows if r["marketplace"] == m and r["language"] == lang), None) for m in PICK]
        if not any(picked):
            continue
        cells = []
        for r in picked:
            if r is None:
                cells.append(f"{'-':<26}")
            else:
                native = f"{r['native']['price_minor'] / 100:.2f} {r['native']['currency']}"
                cells.append(f"{r['price_cents'] / 100:.2f} ({native}, n={r['comps_30d']})".ljust(26))
        print(f"{g['grade']:<9}{lang:<6}" + "".join(cells))
