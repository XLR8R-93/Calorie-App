"""Turns the AUSNUT 2023 Excel files into public/basics.json, the everyday foods.

Download "Food nutrient profiles" and "Food measures" from
https://www.foodstandards.gov.au/science-data/food-nutrient-databases/ausnut/data-files then,
from the top folder of the repository:
python3 -I scripts/build_basics.py profiles.xlsx measures.xlsx
"""
import json, re, sys
from collections import defaultdict
from datetime import date
from pathlib import Path
from openpyxl import load_workbook


def rows(path):
    sheet = load_workbook(path, read_only=True, data_only=True).worksheets[1]
    return [r for r in list(sheet.iter_rows(values_only=True))[3:] if r[0] and re.fullmatch(r"\d{8}", str(r[0]))]


# The survey names are precise but long. These shorten them to what people say.
SHORTER = [
    (r"^Egg, chicken, whole, ", "Egg, "), (r"^Egg, chicken, white \(albumen\) only, ", "Egg white, "),
    (r"^Egg, chicken, yolk, ", "Egg yolk, "), (r"^Egg, chicken, ", "Egg, "),
    (r"^Milk, cow, fluid, ", "Milk, "), (r"regular fat \(~3\.5%\)", "full cream"), (r"^Milk, unflavoured, not further defined", "Milk"),
    (r"^Coffee, flat white/cappuccino/latte, ", "Coffee (flat white, cappuccino or latte), "),
    (r"legume based milk \(soy\)", "soy milk"), (r"cereal based milk \(rice/oat\)", "oat or rice milk"), (r"nut based milk \(almond/coconut\)", "almond or coconut milk"),
    (r"baked, roasted, fried, (stir-fried, )?grilled or BBQ'd", "roasted, fried or grilled"),
    (r"boiled, casseroled, microwaved, poached, steamed or stewed", "boiled, steamed or stewed"),
    (r"boiled, microwaved or steamed, drained", "boiled or steamed"),
    (r"^Banana, cavendish, peeled, raw$", "Banana, raw"), (r"no fat added", "no added fat"),
    (r", peeled, raw$", ", raw"), (r", unpeeled, raw$", ", raw, with skin"), (r"\bpurchased ", ""), (r", not further defined", ""),
    (r"\bunspecified as to [^,]*,? ?", ""),
]
SIZES = {"small", "medium", "large", "regular", "mini", "small/mini", "extra large", "medium/large", "regular/large", "jumbo", "thick", "thin"}


def shorten(name):
    for pattern, to in SHORTER:
        name = re.sub(pattern, to, name)
    return re.sub(r"\s+", " ", name).strip(" ,")


def measure_label(r):
    thing, *more = [re.sub(r"\s+", " ", str(x)).strip() for x in r[5:9] if x]
    size = next((m for m in more if m.lower() in SIZES), None)
    rest = [m for m in more if m != size and m != "not further defined"]
    label = f"{size} {thing}" if size else thing
    label = label.replace("tub or container", "tub")
    if thing == "millilitres":
        return f"{round(float(r[10]))} ml"
    if r[10] and thing not in ("cup", "tablespoon", "teaspoon"):
        rest.append(f"{round(float(r[10]))} ml")
    # Long lists of brands are cut at a comma, so a label is never half a word.
    while rest and len(label) + len(", ".join(rest)) > 38:
        rest = ", ".join(rest).split(", ")[:-1]
    return label + (f" ({', '.join(rest)})" if rest else "")


DRINK = re.compile(r"^(Milk, (cow|goat|sheep|human)|Milk, unfl|Flavoured milk|Juice|Soft drink|Water,|Cordial,|Smoothie|Coffee|Tea|Beverage,|Energy drink|Sports drink|Protein drink|Kombucha|Coconut water|.* beverage\b)")
SPOON = re.compile(r"^(Oil|Fat|Butter|Margarine|Jam|Honey|Sugar|Sauce, (?!pasta)|Mayonnaise|Spread|Peanut butter|Syrup|Cream|Dressing|Seed|Tahini|Dip|Relish|Chutney|Pickle|Mustard|Paste|Marmalade|[^,]* spread\b|[^,]*(, )?powder\b)")
# Foods that are also measured by the cup, although they have a natural size of their own.
CUPPED = re.compile(r"^(Broccoli|Cauliflower|Corn,|Mushroom|Pumpkin|Carrot|Capsicum|Onion|Lettuce|Spinach|Cabbage|Zucchini|Potato|Sweet potato|Mango|Pineapple|Melon|Peach|Avocado|Yoghurt|Ice cream|Custard|Cheese|Cucumber|Celery|Tomato|Nut,|Mixed nut|[A-Z][a-z]*berry|Grape|Salad|Noodle|Porridge|Breakfast|Chicken, (breast|thigh|lean)|Bean|Asparagus|Eggplant|Tofu|Prawn|Salmon|Tuna)")


def by_volume(full, d):
    """Cups, glasses and spoons, worked out from the density in the tables."""
    for pattern, sizes in (
        (r"^Wine", [("glass (150 ml)", 150)]), (r"^(Beer|Cider)", [("schooner (425 ml)", 425), ("pot or middy (285 ml)", 285)]),
        (r"^(Spirit|Liqueur)", [("nip (30 ml)", 30), ("double (60 ml)", 60)]), (r"^(Port|Sherry|Sake|Vermouth)", [("small glass (60 ml)", 60)]),
        (DRINK, [("cup (250 ml)", 250), ("large cup (375 ml)", 375), ("small cup (190 ml)", 190)]),
    ):
        if re.match(pattern, full):
            return {label: round(ml * d, 1) for label, ml in sizes}
    sizes = [("cup", 250), ("½ cup", 125), ("tablespoon", 20)] + ([("teaspoon", 5)] if SPOON.match(full) else [])
    return {label: round(ml * d, 1) for label, ml in sizes}


def measure_order(m, full, prefer):
    """The likeliest single portion first: it is what a new log starts on."""
    s, grams = m[0].lower(), m[1]
    if prefer and s.startswith(prefer):
        return -2 if s == prefer else -1
    if SPOON.match(full) and s in ("tablespoon", "teaspoon"):
        return 0 if s == "tablespoon" else 0.5
    if re.match(r"(glass|schooner|pot or|nip|double|small glass)", s) or re.match(r"can \(375 ml", s):
        return 0
    if s in ("tablespoon", "teaspoon"):
        return 4
    if re.search(r"\b(family|king|block|bag|half loaf|party size|melon|bunny/bilby|frog|density)\b|\b\d{4} ml|\begg\b.*(hollow|solid)", s) or grams > 600:
        return 6
    if DRINK.match(full) and " cup " in f" {s}":
        return 0 if s.startswith("cup") else 0.5
    if s in ("cup", "½ cup"):
        return 2.5 if s == "cup" else 2.6
    if grams < 10 and not re.search(r"slice|biscuit|cube|nut", s):
        return 3
    if s.startswith("medium") or s.startswith("regular"):
        return 1
    if re.match(r"(small|large|extra|mini|jumbo|thick|thin)", s):
        return 2.7
    return 2.8 if re.search(r"packet|bottle|box|carton|tub|piece|pinch|\(cherry", s) else 2


measures = defaultdict(dict)
density = {}
for r in rows(sys.argv[2]):
    grams = float(r[9] or 0) / float(r[4] or 1)
    if grams <= 0:
        continue
    if str(r[5]).strip().lower() == "density":
        if r[6] not in ("piece", "solid piece", "dry/uncooked", "wedge/cube/sphere/block") and r[0] not in density:
            density[r[0]] = grams
    else:
        measures[r[0]].setdefault(measure_label(r), round(grams, 1))

everyday = {}
for line in Path(__file__).with_name("everyday.txt").read_text().splitlines():
    if line and not line.startswith("#"):
        friendly, was, *prefer = line.split(" | ")
        everyday[was] = (friendly, len(everyday) + 1, prefer[0] if prefer else "")
plain_names = {n.lower() for n, *_ in everyday.values()}

foods, taken = [], set(plain_names)
for r in rows(sys.argv[1]):
    full = re.sub(r"\s+", " ", r[3]).strip()
    kj, protein, fat, carbs = (float(r[i] or 0) for i in (4, 7, 8, 9))
    name = shorten(full)
    name, rank, prefer = everyday.pop(name, (name, 0, ""))
    if full == "Protein":
        continue  # The pure nutrient, not something anyone eats.
    if not rank and name.lower() in plain_names:
        continue  # "Butter, not further defined", when "Butter" is already there.
    if not rank and name.lower() in taken:
        name = full
    taken.add(name.lower())
    amounts = dict(measures[r[0]])
    natural = any(g >= 10 and measure_order((label, g), full, "") < 2.5 for label, g in amounts.items() if "cup" not in label)
    if r[0] in density:
        if DRINK.match(full):
            amounts.pop("cup", None)
        volumes = by_volume(full, density[r[0]])
        if natural and "cup" in volumes and not (CUPPED.match(full) or SPOON.match(full)):
            volumes = {}
        amounts = {**volumes, **amounts}
    if "=" in prefer:
        prefer, grams = prefer.split("=")
        amounts[prefer] = float(grams)
    m = sorted(amounts.items(), key=lambda x: (measure_order(x, full, prefer.lower()), "(" in x[0]))[:8]
    # Words that were cut from the name still find the food.
    have = set(re.findall(r"[a-z]+", name.lower()))
    extra = " ".join(w for w in dict.fromkeys(re.findall(r"[a-z]{3,}", full.lower())) if w not in have and w not in ("not", "further", "defined", "purchased"))
    foods.append([str(r[0]), name, round(kj / 4.184), round(protein, 1), round(carbs, 1), round(fat, 1), extra, [list(x) for x in m], rank])

if everyday:
    sys.exit("In everyday.txt but not in the tables: " + "; ".join(everyday))

with open("public/basics.json", "w") as f:
    json.dump({"source": "AUSNUT 2023, © Food Standards Australia New Zealand. Names shortened.",
               "licence": "Creative Commons Attribution 3.0 Australia (CC BY 3.0 AU)", "made": date.today().isoformat(),
               "columns": ["id", "name", "kcal", "protein", "carbs", "fat", "alsoCalled", "measures", "everyday"], "foods": foods},
              f, ensure_ascii=False, separators=(",", ":"))
print(len(foods), "foods,", sum(bool(x[7]) for x in foods), "with household amounts")
