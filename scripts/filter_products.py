"""Keeps the products sold in Australia from the full Open Food Facts export.

curl -s https://openfoodfacts-ds.s3.eu-west-3.amazonaws.com/en.openfoodfacts.org.products.csv.gz \
  | zcat | python3 -I scripts/filter_products.py data/products.tsv
"""
import sys

WANT = ["code", "product_name", "brands", "countries_tags", "serving_quantity", "energy-kj_100g", "energy-kcal_100g",
        "energy_100g", "proteins_100g", "carbohydrates_100g", "fat_100g", "unique_scans_n"]
head = sys.stdin.readline().rstrip("\n").split("\t")
index = [head.index(w) for w in WANT]
countries = head.index("countries_tags")
with open(sys.argv[1], "w") as out:
    out.write("\t".join(WANT) + "\n")
    for line in sys.stdin:
        if "en:australia" not in line:
            continue
        f = line.rstrip("\n").split("\t")
        if len(f) == len(head) and "en:australia" in f[countries].split(","):
            out.write("\t".join(f[i] for i in index) + "\n")
