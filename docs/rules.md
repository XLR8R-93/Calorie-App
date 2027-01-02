# How the numbers are worked out

The code is in `src/core`. `shared/test-vectors.json` holds worked examples, calculated separately from the formulas, that the tests compare against.

## Daily budget

1. Resting burn (BMR) uses Mifflin-St Jeor with the latest weigh-in up to that day.
2. Daily burn (TDEE) is BMR times the activity multiplier. The multiplier describes ordinary days **without workouts**, because logged exercise is added on top.
3. A goal changes the budget by `(target − current weight) × 7700 ÷ days left`, so it moves with each weigh-in.
4. The change is limited to 1% of body weight a week, and the budget never goes below 1,200 kcal (women) or 1,500 kcal (men), or below daily burn if that is lower.
5. Once the target is reached or the date has passed, the budget is simply daily burn.

Calories remaining = budget − food + exercise.

Macro targets: protein is the chosen minimum, fat is 30% of the budget, and carbs are the rest.

The app refuses goals below a BMI of 18.5 and ages under 18.

## Exercise

- **By activity:** `(MET − 1) × 3.5 × kg ÷ 200` kcal a minute. MET values come from the 2024 Compendium.
- **By heart rate:** the Keytel formula, used at 90 bpm and above. Keytel gives total calories including resting burn, so the app subtracts one MET. Without that, the same workout would count resting burn twice, as the daily budget already includes it.

## The week

- A week runs Monday to Sunday. The average covers finished days with food logged. Today joins it once the day is over, unless it is the only day logged.
- Each day is compared with its own budget, with that day's exercise added.
- Weight change is the 7-day average at the end of the week, less the 7-day average before the week began.

## Goal forecast

- The pace is a straight line fitted through the last four weeks of weigh-ins, or eight weeks for someone who weighs in less often. It starts at the latest 7-day average and runs to the goal weight.
- It needs four weigh-ins over two weeks. Changing the target keeps the pace so far, but switching between losing and gaining starts again.
- It never assumes more than 1% of body weight a week, the same limit as the budget.
- There is no date when the change is smaller than the day-to-day noise, is going the other way, is more than two years off, or the last weigh-in is over 10 days old.
- Dates more than four weeks away are shown as early, mid or late in the month, because a forecast can't be more exact than that.

## Saved meals

A saved meal keeps foods and amounts. If one of its foods is corrected later, the meal uses the corrected numbers from then on. Days already logged don't change.

## Food suggestions

Two lists come with the app and work offline. `src/core/search.ts` searches them as each letter is typed.

- `public/basics.json`: 3,736 everyday foods with household amounts, from AUSNUT 2023, the Australian food tables. © Food Standards Australia New Zealand, [CC BY 3.0 AU](https://creativecommons.org/licenses/by/3.0/au/). Names are shortened and kJ converted to kcal.
  - `scripts/everyday.txt` lists the foods that come first and what they are called. Edit it to change what shows up first for "egg".
  - Cups, glasses and spoons are worked out from the densities in the tables. The amounts written with `=` in `everyday.txt`, such as "2 eggs with milk", are our own estimates.
- `public/products.json`: about 63,000 products sold in Australia, from Open Food Facts, under the [Open Database Licence](https://opendatacommons.org/licenses/odbl/1-0/). Entries with impossible numbers are left out.

To refresh them, follow the notes at the top of `scripts/build_basics.py`, and of `scripts/filter_products.py` followed by `scripts/build_products.py`.

## Products

- Lookups go to Open Food Facts API v3 and are saved on the phone, so each product is fetched once.
- If only kilojoules are listed, they are divided by 4.184. A product with no energy value, or an impossible one, is never guessed: the app asks for the label.
- With no connection, the product list that comes with the app is checked first. If the barcode isn't there, it is queued. The queue is tried when the phone reconnects, when the app is opened, and every minute while it is open, at most one lookup every 4.5 seconds (the limit is 15 a minute).
