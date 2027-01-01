import { dailyBudget, macroTargets } from './budget';
import { ageOn, daysBetween, type Day } from './dates';
import { portion, type FoodItem } from './food';
import { MEALS, type Data, type FoodLog, type GoalRecord, type Meal, type SavedItem, type SavedMeal, type WeightEntry } from './types';

const newestFirst = (a: WeightEntry, b: WeightEntry) => (a.day === b.day ? b.at - a.at : a.day < b.day ? 1 : -1);

/** Weight in force on a day: the last weigh-in up to it, or the first one ever. */
export function weightOn(weights: WeightEntry[], day: Day): number | null {
  const sorted = [...weights].sort(newestFirst);
  return (sorted.find((w) => w.day <= day) ?? sorted.at(-1))?.weightKg ?? null;
}

export function goalOn(goals: GoalRecord[], day: Day): GoalRecord | null {
  const live = goals.filter((g) => g.startDate <= day && (g.isActive || (g.endDate !== undefined && day < g.endDate)));
  return live.sort((a, b) => (a.startDate < b.startDate ? 1 : -1))[0] ?? null;
}

const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);

export function summarise(data: Data, day: Day) {
  const p = data.profile[0];
  const weightKg = weightOn(data.weights, day);
  if (!p || weightKg === null) return null;
  const goal = goalOn(data.goals, day);
  const budget = dailyBudget({
    sex: p.sex,
    weightKg,
    heightCm: p.heightCm,
    age: ageOn(p.birthDate, day),
    activityMultiplier: p.activityMultiplier,
    goal: goal && { ...goal, daysLeft: daysBetween(day, goal.targetDate) },
  });
  const meals = data.foodLogs.filter((l) => l.day === day).sort((a, b) => a.at - b.at);
  const exercises = data.exercises.filter((l) => l.day === day).sort((a, b) => a.at - b.at);
  const eaten = sum(meals, (l) => l.calculatedKcal);
  const burned = sum(exercises, (l) => l.netCaloriesBurned);
  return {
    weightKg,
    goal,
    budget,
    meals,
    exercises,
    eaten,
    burned,
    remaining: budget.kcal - eaten + burned,
    macros: { protein: sum(meals, (l) => l.proteinG), carbs: sum(meals, (l) => l.carbsG), fat: sum(meals, (l) => l.fatG) },
    targets: macroTargets(budget.kcal, p.proteinFloorG),
    waterMl: sum(data.water.filter((w) => w.day === day), (w) => w.amountMl),
  };
}

/** Meals logged yesterday that are still empty today, for the one-tap chips. */
export function repeatable(logs: FoodLog[], today: Day, yesterday: Day): { meal: Meal; logs: FoodLog[] }[] {
  return MEALS.map((meal) => ({ meal, logs: logs.filter((l) => l.day === yesterday && l.mealType === meal) })).filter(
    (m) => m.logs.length > 0 && !logs.some((l) => l.day === today && l.mealType === m.meal),
  );
}

export function mealForHour(hour: number): Meal {
  if (hour >= 4 && hour < 11) return 'Breakfast';
  if (hour >= 11 && hour < 15) return 'Lunch';
  if (hour >= 17 && hour < 22) return 'Dinner';
  return 'Snack';
}

/** Good enough to greet someone by: no "Good night" at the start of an early shift. */
export const greeting = (hour: number) => (hour < 4 ? 'Hello' : hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Evening');

/** A saved meal's foods with today's numbers, so correcting a food corrects the meal too. */
export function pricedItems(saved: SavedMeal, foods: FoodItem[]): SavedItem[] {
  return saved.items.map((x) => {
    const food = foods.find((f) => f.barcode === x.barcode);
    if (!food) return x;
    const p = portion(food, x.gramsConsumed);
    return { ...x, foodName: food.name, calculatedKcal: p.kcal, proteinG: p.protein, carbsG: p.carbs, fatG: p.fat };
  });
}

/** The same foods in the same amounts, in any order. */
export function sameItems(a: SavedItem[], b: SavedItem[]): boolean {
  const key = (xs: SavedItem[]) => xs.map((x) => `${x.barcode}|${x.gramsConsumed}`).sort().join();
  return key(a) === key(b);
}
