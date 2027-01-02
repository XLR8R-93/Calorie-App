import { MAX_WEEKLY_CHANGE } from './budget';
import { addDays, daysBetween, dayToDate, type Day } from './dates';
import { weightOn } from './summary';
import { movingAverage, type DayWeight } from './trend';
import type { GoalRecord, WeightEntry } from './types';

/** Two weeks and four weigh-ins: with less, a salty dinner can look like a trend. */
const MIN_DAYS = 14;
const MIN_WEIGH_INS = 4;
const STALE_DAYS = 10;
const FARTHEST_DAYS = 730;

export type Forecast =
  | { kind: 'early'; readyOn: Day | null; weighInsToGo: number }
  | { kind: 'stale' | 'reached' | 'close' | 'unclear' | 'away' | 'far' }
  | {
      kind: 'ready';
      /** Where the line starts: the latest 7-day average. */
      from: DayWeight;
      day: Day;
      kgPerWeek: number;
      /** True when the real pace is faster than the app plans for, so a gentler one was used. */
      eased: boolean;
      /** Days before the goal date, below zero when after it. Missing once that date has passed. */
      ahead: number | null;
    };

/** Least-squares slope in kg a day, with its standard error. */
function slope(points: DayWeight[]) {
  const t = points.map((p) => daysBetween(points[0].day, p.day));
  const n = points.length;
  const tm = t.reduce((a, b) => a + b, 0) / n;
  const km = points.reduce((a, p) => a + p.kg, 0) / n;
  const sxx = t.reduce((a, x) => a + (x - tm) ** 2, 0);
  const b = points.reduce((a, p, i) => a + (t[i] - tm) * (p.kg - km), 0) / sxx;
  const sse = points.reduce((a, p, i) => a + (p.kg - km - b * (t[i] - tm)) ** 2, 0);
  return { perDay: b, error: Math.sqrt(sse / (n - 2) / sxx) };
}

/** When the goal would be reached if the last four weeks or so carried on. */
export function forecastGoal(weights: WeightEntry[], goals: GoalRecord[], goal: GoalRecord, today: Day): Forecast {
  const down = goal.targetWeightKg < goal.startWeightKg;
  const toGo = (kg: number) => (down ? kg - goal.targetWeightKg : goal.targetWeightKg - kg);
  if (toGo(weightOn(weights, today)!) <= 0) return { kind: 'reached' };

  // Changing the target keeps the pace so far. Turning from losing to gaining starts afresh.
  let start = goal.startDate;
  for (const g of goals.filter((g) => g.id !== goal.id).sort((a, b) => (a.startDate < b.startDate ? 1 : -1)))
    if (g.endDate === start && g.targetWeightKg < g.startWeightKg === down) start = g.startDate;

  const entries = weights.filter((w) => w.day >= start && w.day <= today).map((w) => ({ day: w.day, kg: w.weightKg }));
  const daily = movingAverage(entries, 1);
  // Four weeks, or eight for someone who weighs in less often.
  const recent = [28, 56].map((n) => daily.filter((d) => d.day >= addDays(today, -n))).find((d) => d.length >= MIN_WEIGH_INS) ?? daily.filter((d) => d.day >= addDays(today, -56));
  const last = recent.at(-1);
  if (last && daysBetween(last.day, today) > STALE_DAYS) return { kind: 'stale' };
  if (!last || recent.length < MIN_WEIGH_INS || daysBetween(recent[0].day, last.day) < MIN_DAYS) {
    const readyOn = addDays(recent[0]?.day ?? today, MIN_DAYS);
    return { kind: 'early', readyOn: readyOn > today ? readyOn : null, weighInsToGo: Math.max(1, MIN_WEIGH_INS - recent.length) };
  }

  const from = movingAverage(entries).at(-1)!;
  const left = toGo(from.kg);
  if (left < 0.2) return { kind: 'close' };
  const { perDay, error } = slope(recent);
  const pace = down ? -perDay : perDay;
  if (Math.abs(pace) < Math.max(error, 0.05 / 7)) return { kind: 'unclear' };
  if (pace < 0) return { kind: 'away' };
  const most = (MAX_WEEKLY_CHANGE * from.kg) / 7;
  const used = Math.min(pace, most);
  const days = Math.ceil(left / used);
  if (days > FARTHEST_DAYS) return { kind: 'far' };
  const arrive = addDays(from.day, days);
  const day = arrive > today ? arrive : addDays(today, 1);
  return { kind: 'ready', from, day, kgPerWeek: used * 7, eased: pace > most, ahead: goal.targetDate >= today ? daysBetween(day, goal.targetDate) : null };
}

const dayMonth = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long' });
const month = new Intl.DateTimeFormat('en-AU', { month: 'long' });

/** No more exact than a forecast can be: a date when it is near, and part of a month when it isn't. */
export function roughly(day: Day, today: Day): string {
  const d = dayToDate(day);
  const year = day.slice(0, 4) === today.slice(0, 4) ? '' : ` ${day.slice(0, 4)}`;
  if (daysBetween(today, day) <= 28) return dayMonth.format(d) + year;
  const n = d.getDate();
  return `${n <= 10 ? 'early ' : n <= 20 ? 'mid-' : 'late '}${month.format(d)}${year}`;
}

/** "3 weeks" or "4 months". */
export function roughLength(days: number): string {
  const weeks = Math.round(days / 7);
  const [n, unit] = weeks < 9 ? [weeks, 'week'] : [Math.round(days / 30.4), 'month'];
  return `${n} ${unit}${n === 1 ? '' : 's'}`;
}
