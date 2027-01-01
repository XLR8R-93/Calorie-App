"""Turns data/products.tsv (see filter_products.py) into public/products.json.

Only products with a name, energy, protein, carbs and fat that make sense
together are kept, best known first.
"""
import json, math, re, sys
from datetime import date


def num(s):
    try:
        v = float(s)
    except ValueError:
        return None
    return v if math.isfinite(v) and v >= 0 else None


def looks_wrong(kcal, p, c, f):
    """Same rule as looksWrong in src/core/food.ts."""
    expected = 4 * p + 4 * c + 9 * f
    return abs(kcal - expected) > 10 and (kcal < expected * 0.6 or kcal > expected * 1.6 + 85)


def valid_barcode(code):
    if not re.fullmatch(r"\d{8}|\d{12,14}", code):
        return None
    *body, check = map(int, code)
    if (10 - sum(d * (3 if i % 2 == 0 else 1) for i, d in enumerate(reversed(body))) % 10) % 10 != check:
        return None
    return "0" + code if len(code) == 12 else code


def tidy(s):
    s = re.sub(r"\s+", " ", re.sub(r"&quot;|&amp;|&#\d+;", " ", s)).strip(" ,.-")
    if s.isupper() or s.islower():
        s = re.sub(r"[A-Za-zÀ-ÿ][\w'’]*", lambda m: m[0][0].upper() + m[0][1:].lower(), s)
    return s


def r1(v):
    v = round(v, 1)
    return int(v) if v == int(v) else v


rows, seen = [], set()
with open(sys.argv[1]) as f:
    head = f.readline().rstrip("\n").split("\t")
    for line in f:
        r = dict(zip(head, line.rstrip("\n").split("\t")))
        code, name = valid_barcode(r["code"]), tidy(r["product_name"])
        brand = tidy(r["brands"].split(",")[0])[:40]
        kj = num(r["energy-kj_100g"]) or num(r["energy_100g"])
        kcal = num(r["energy-kcal_100g"])
        if kcal is None and kj is not None:
            kcal = kj / 4.184
        p, c, fat = (num(r[k]) for k in ("proteins_100g", "carbohydrates_100g", "fat_100g"))
        if not code or not 2 <= len(name) <= 90 or None in (kcal, p, c, fat):
            continue
        # Energy given both ways has to agree, or one of them was typed in the wrong box.
        if kj and kcal and not 0.8 < kj / 4.184 / kcal < 1.25:
            continue
        if kcal > 950 or p + c + fat > 105 or looks_wrong(kcal, p, c, fat):
            continue
        key = (name.lower(), brand.lower(), round(kcal / 10))
        n = r["countries_tags"].count(",") + 1
        known = (num(r["unique_scans_n"]) or 0) / n + (3 if code.startswith("93") else 0) + (2 if n == 1 else 0)
        rows.append((known, key, [code, name, brand, round(kcal), r1(p), r1(c), r1(fat), r1(num(r["serving_quantity"]) or 0)]))
rows.sort(key=lambda r: -r[0])
out = []
for _, key, row in rows:
    if key not in seen:
        seen.add(key)
        out.append(row)
with open("public/products.json", "w") as f:
    json.dump({"source": "Open Food Facts, https://openfoodfacts.org", "licence": "Open Database Licence (ODbL) 1.0",
               "made": date.today().isoformat(), "columns": ["barcode", "name", "brand", "kcal", "protein", "carbs", "fat", "servingG"],
               "foods": out}, f, ensure_ascii=False, separators=(",", ":"))
print(len(rows), "usable,", len(out), "after removing repeats")
