import { addDays, daysBetween, type Day } from './dates';

export interface DayWeight {
  day: Day;
  kg: number;
}

/**
 * Trailing 7-day mean at each weigh-in day. Several weigh-ins on one day count
 * as one, and days without a weigh-in are skipped, not filled in.
 */
export function movingAverage(entries: DayWeight[], windowDays = 7): DayWeight[] {
  const byDay = new Map<Day, number[]>();
  for (const e of entries) byDay.set(e.day, [...(byDay.get(e.day) ?? []), e.kg]);
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const days = [...byDay].map(([day, kgs]) => ({ day, kg: mean(kgs) })).sort((a, b) => (a.day < b.day ? -1 : 1));
  return days.map(({ day }) => {
    const first = addDays(day, 1 - windowDays);
    return { day, kg: mean(days.filter((d) => d.day >= first && d.day <= day).map((d) => d.kg)) };
  });
}

/** Planned weight on a day: a straight line from goal start to target. */
export function trajectoryKg(
  goal: { startDate: Day; targetDate: Day; startWeightKg: number; targetWeightKg: number },
  day: Day,
): number {
  const total = daysBetween(goal.startDate, goal.targetDate);
  const t = total <= 0 ? 1 : Math.min(1, Math.max(0, daysBetween(goal.startDate, day) / total));
  return goal.startWeightKg + (goal.targetWeightKg - goal.startWeightKg) * t;
}
