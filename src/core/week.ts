import { addDays, type Day } from './dates';
import { summarise } from './summary';
import { movingAverage } from './trend';
import type { Data } from './types';

export interface DayStat {
  day: Day;
  /** Whether any food was logged. Days without any say nothing about how the day went. */
  logged: boolean;
  eaten: number;
  /** The day's budget with its exercise added. */
  allowed: number;
  proteinHit: boolean;
  waterHit: boolean;
}

function group<T extends { day: Day }>(rows: T[]): Map<Day, T[]> {
  const out = new Map<Day, T[]>();
  for (const r of rows) out.set(r.day, [...(out.get(r.day) ?? []), r]);
  return out;
}

/** One entry per day. Sorting the logs by day first keeps months of them quick. */
export function dayStats(data: Data, from: Day, count: number): DayStat[] {
  const [food, moves, water] = [group(data.foodLogs), group(data.exercises), group(data.water)];
  return Array.from({ length: count }, (_, i) => {
    const day = addDays(from, i);
    const s = summarise({ ...data, foodLogs: food.get(day) ?? [], exercises: moves.get(day) ?? [], water: water.get(day) ?? [] }, day);
    if (!s) return { day, logged: false, eaten: 0, allowed: 0, proteinHit: false, waterHit: false };
    return {
      day,
      logged: s.meals.length > 0,
      eaten: s.eaten,
      allowed: s.budget.kcal + s.burned,
      proteinHit: s.targets.protein > 0 && s.macros.protein >= s.targets.protein,
      waterHit: s.waterMl >= data.profile[0].dailyWaterGoalMl,
    };
  });
}

export const firstDay = (data: Data): Day | null =>
  [...data.foodLogs, ...data.exercises, ...data.water, ...data.weights].reduce<Day | null>((a, r) => (a === null || r.day < a ? r.day : a), null);

/** What the Week tab shows for the seven days from `monday`. */
export function summariseWeek(data: Data, monday: Day, today: Day) {
  const days = dayStats(data, monday, 7);
  const end = addDays(monday, 6);
  const logged = days.filter((d) => d.logged && d.day <= today);
  // Today is only half a day of food, so it counts once it is over, unless it is all there is.
  const finished = logged.filter((d) => d.day < today);
  const counted = finished.length ? finished : logged;
  const mean = (f: (d: DayStat) => number) => (counted.length ? counted.reduce((a, d) => a + f(d), 0) / counted.length : null);
  const workouts = data.exercises.filter((e) => e.day >= monday && e.day <= end);
  const trend = movingAverage(data.weights.map((w) => ({ day: w.day, kg: w.weightKg })));
  const now = trend.filter((t) => t.day >= monday && t.day <= end).at(-1);
  const before = trend.filter((t) => t.day < monday).at(-1);
  return {
    days,
    loggedDays: logged.length,
    countsToday: counted.some((d) => d.day === today),
    average: mean((d) => d.eaten),
    /** Above zero when the average day was under its budget. */
    spare: mean((d) => d.allowed - d.eaten),
    countedDays: counted.length,
    workouts: workouts.length,
    minutes: workouts.reduce((a, e) => a + e.durationMinutes, 0),
    burned: workouts.reduce((a, e) => a + e.netCaloriesBurned, 0),
    weightKg: now?.kg ?? null,
    /** From the 7-day average, so one salty dinner doesn't look like a bad week. */
    weightChange: now && before ? now.kg - before.kg : null,
  };
}
