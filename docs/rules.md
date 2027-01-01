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

## Products

- Lookups go to Open Food Facts API v3 and are saved on the phone, so each product is fetched once.
- If only kilojoules are listed, they are divided by 4.184. A product with no energy value, or an impossible one, is never guessed: the app asks for the label.
- With no connection the barcode is queued. The queue is tried when the phone reconnects, when the app is opened, and every minute while it is open, at most one lookup every 4.5 seconds (the limit is 15 a minute).
