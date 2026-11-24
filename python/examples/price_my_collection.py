"""Price my collection: value a list of cards, with quantities and grades.

    FLIPZI_API_KEY=fz_live_... python examples/price_my_collection.py

One bulk request per grade (1 unit per card), split to your plan's bulk cap.
On the free sandbox plan, which has no bulk endpoint, it falls back to one
price() call per card.
"""
import os
from collections import defaultdict

from flipzi import Flipzi, FlipziError

COLLECTION = [
    {"card_id": "0908653a-ce24-4d7e-811e-78c2935bd822", "qty": 2},                   # Charizard ex, Obsidian Flames 125
    {"card_id": "bae3729e-4d27-4c7e-adf6-b7a6477552fe", "qty": 1},                   # Charizard ex, Obsidian Flames 215
    {"card_id": "bae3729e-4d27-4c7e-adf6-b7a6477552fe", "qty": 1, "grade": "PSA_10"},
]
CURRENCY = "eur"


def prices_for(flipzi, grade, ids):
    """card_id -> the price object for this grade."""
    try:
        res = flipzi.bulk_prices(ids, grade=grade, currency=CURRENCY)
        rows = {row["card_id"]: row["prices"] for row in res["data"]}
    except FlipziError as e:
        if e.code != "PLAN_FEATURE_LOCKED":
            raise
        rows = {i: flipzi.price(i, grade=grade, currency=CURRENCY)["data"]["prices"] for i in ids}
    return {cid: next((p for p in prices if p["grade"] == grade), None) for cid, prices in rows.items()}


with Flipzi(base_url=os.environ.get("FLIPZI_BASE_URL")) as flipzi:  # key from FLIPZI_API_KEY
    by_grade = defaultdict(list)
    for item in COLLECTION:
        by_grade[item.get("grade", "RAW")].append(item["card_id"])

    total = 0
    for grade, ids in by_grade.items():
        prices = prices_for(flipzi, grade, list(dict.fromkeys(ids)))
        for item in (i for i in COLLECTION if i.get("grade", "RAW") == grade):
            p = prices.get(item["card_id"])
            line = p["price_cents"] * item["qty"] if p else 0
            total += line
            each = f"{p['price_cents'] / 100:.2f} each  {line / 100:.2f}" if p else "no price"
            print(f"{item['card_id']}  {grade:<7} x{item['qty']}  {each}")

    print(f"Total: {total / 100:.2f} {CURRENCY.upper()}")
    left = flipzi.last_response.quota_remaining if flipzi.last_response else None
    print(f"Units left this month: {left if left is not None else 'n/a'}")
