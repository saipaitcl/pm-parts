#!/usr/bin/env python3
"""Back Office -> PM Parts export (read-only).

Runs on the VPS every 5 minutes (systemd timer pm-parts-export.timer).
Uses the Back Office DB connection inside a READ ONLY transaction (SELECT on items, categories, stock, shops)
and writes /opt/pm-parts/bo-sync/items.json, which the PM Parts app reads.
Buying prices (cost_*) are never read.
"""
import json, os, tempfile, datetime
import psycopg
from psycopg.rows import dict_row

URL = os.environ.get("PMPARTS_RO_URL") or os.environ["DATABASE_URL"]
OUT = os.environ.get("PMPARTS_EXPORT", "/opt/pm-parts/bo-sync/items.json")
# Back Office categories that can hold laptop parts. PM Parts decides which items it shows.
CATS = (7, 9, 10, 21, 22)

SQL = """
SELECT i.id, i.name, i.category_id, c.name AS bo_category, i.brand, i.condition, i.model,
       i.price_thb, i.price_mmk, i.photo, i.image_url, i.image_status, i.image_match, i.note, i.code
  FROM items i JOIN categories c ON c.id = i.category_id
 WHERE i.active AND i.category_id = ANY(%s)
 ORDER BY i.id
"""
STOCK = """
SELECT s.item_id, sh.code, sh.city, s.qty
  FROM stock s JOIN shops sh ON sh.id = s.shop_id
 WHERE s.qty > 0 AND s.item_id = ANY(%s)
"""


def num(v):
    return float(v) if v is not None else 0.0


with psycopg.connect(URL, row_factory=dict_row, options="-c default_transaction_read_only=on") as con:
    items = con.execute(SQL, (list(CATS),)).fetchall()
    ids = [r["id"] for r in items]
    stock = {}
    for r in con.execute(STOCK, (ids,)).fetchall():
        stock.setdefault(r["item_id"], []).append({"shop": r["code"], "city": r["city"], "qty": r["qty"]})

out = []
for r in items:
    img = None
    if r["photo"]:
        img = r["photo"]
    elif r["image_url"] and (r["image_status"] == "approved" or (r["image_status"] == "auto" and r["image_match"] == "exact")):
        img = r["image_url"]
    out.append({
        "id": r["id"], "name": r["name"], "bo_category_id": r["category_id"], "bo_category": r["bo_category"],
        "brand": r["brand"] or "", "condition": r["condition"] or "", "model": r["model"] or "",
        "price_thb": num(r["price_thb"]), "price_mmk": num(r["price_mmk"]),
        "image": img, "stock": stock.get(r["id"], []), "code": r["code"] or "",
    })

os.makedirs(os.path.dirname(OUT), exist_ok=True)
fd, tmp = tempfile.mkstemp(dir=os.path.dirname(OUT), suffix=".tmp")
with os.fdopen(fd, "w") as f:
    json.dump({"exported_at": datetime.datetime.now(datetime.timezone.utc).isoformat(), "items": out}, f, ensure_ascii=False)
os.chmod(tmp, 0o644)
os.replace(tmp, OUT)
print(f"exported {len(out)} items")
