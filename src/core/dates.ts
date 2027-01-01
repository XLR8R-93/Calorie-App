/** Days are local calendar days written as YYYY-MM-DD. */
export type Day = string;

const pad = (n: number) => String(n).padStart(2, '0');

export function dayOf(date: Date | number | string): Day {
  const d = new Date(date);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// UTC arithmetic on the calendar date, so daylight saving changes can't shift a day.
const utc = (day: Day) => {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

export const daysBetween = (from: Day, to: Day) => Math.round((utc(to) - utc(from)) / 86_400_000);
export const addDays = (day: Day, n: number): Day => new Date(utc(day) + n * 86_400_000).toISOString().slice(0, 10);

/** Monday of the week a day is in. */
export const mondayOf = (day: Day): Day => addDays(day, -((new Date(utc(day)).getUTCDay() + 6) % 7));

/** Local noon, for placing a day on a chart or formatting it. */
export const dayToDate = (day: Day) => new Date(`${day}T12:00:00`);

export function ageOn(birthDate: Day, today: Day): number {
  const [by, bm, bd] = birthDate.split('-').map(Number);
  const [y, m, d] = today.split('-').map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}
