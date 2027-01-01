import { emptyData, TABLES, type Data, type Table } from './types';

const FORMAT = 'calorie-app-backup';

export const toBackup = (data: Data, now = new Date()) =>
  JSON.stringify({ format: FORMAT, version: 1, exportedAt: now.toISOString(), data }, null, 2);

const REQUIRED: Record<Table, Record<string, 'string' | 'number' | 'boolean'>> = {
  profile: { id: 'string', heightCm: 'number', birthDate: 'string', sex: 'string', activityMultiplier: 'number', preferredUnit: 'string', proteinFloorG: 'number', dailyWaterGoalMl: 'number' },
  goals: { id: 'string', startWeightKg: 'number', targetWeightKg: 'number', startDate: 'string', targetDate: 'string', isActive: 'boolean' },
  weights: { id: 'string', day: 'string', at: 'number', weightKg: 'number' },
  water: { id: 'string', day: 'string', at: 'number', amountMl: 'number' },
  foods: { barcode: 'string', name: 'string', kcalPer100g: 'number', proteinPer100g: 'number', carbsPer100g: 'number', fatPer100g: 'number' },
  pending: { id: 'string', barcode: 'string', scannedDate: 'number', status: 'string', attempts: 'number' },
  foodLogs: { id: 'string', day: 'string', at: 'number', mealType: 'string', barcode: 'string', foodName: 'string', gramsConsumed: 'number', calculatedKcal: 'number', proteinG: 'number', carbsG: 'number', fatG: 'number' },
  exercises: { id: 'string', day: 'string', at: 'number', activityName: 'string', durationMinutes: 'number', metValue: 'number', calculationMethod: 'string', netCaloriesBurned: 'number' },
  savedMeals: { id: 'string', name: 'string', mealType: 'string', savedAt: 'number' },
};
const ITEM = { barcode: 'string', foodName: 'string', gramsConsumed: 'number', calculatedKcal: 'number', proteinG: 'number', carbsG: 'number', fatG: 'number' };
const has = (r: unknown, fields: Record<string, string>) =>
  !!r && typeof r === 'object' && Object.entries(fields).every(([k, t]) => typeof (r as Record<string, unknown>)[k] === t);

/** Throws a readable error unless every record is usable, so a bad file never half-restores. */
export function fromBackup(text: string): Data {
  let json: { format?: unknown; version?: unknown; data?: Record<string, unknown> };
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('That file isn’t a backup from this app.');
  }
  if (json?.format !== FORMAT || !json.data) throw new Error('That file isn’t a backup from this app.');
  if (json.version !== 1) throw new Error('That backup was made by a newer version of the app.');
  const out = emptyData();
  for (const table of TABLES) {
    // Backups made before saved meals existed don't have that list.
    const rows = json.data[table] ?? (table === 'savedMeals' ? [] : undefined);
    const ok =
      Array.isArray(rows) &&
      rows.every((r) => has(r, REQUIRED[table]) && (table !== 'savedMeals' || (Array.isArray(r.items) && r.items.every((i: unknown) => has(i, ITEM)))));
    if (!ok) throw new Error('That backup is damaged, so nothing was changed.');
    (out[table] as unknown[]) = rows as unknown[];
  }
  const name: unknown = out.profile[0]?.name;
  if (out.profile.length !== 1 || out.weights.length === 0 || (name !== undefined && typeof name !== 'string')) throw new Error('That backup is damaged, so nothing was changed.');
  return out;
}

/** Quotes as needed and stops spreadsheets running a food name as a formula. */
function cell(v: unknown): string {
  let s = v === null || v === undefined ? '' : typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
// The BOM makes Excel read accents correctly.
const csv = (head: string[], rows: unknown[][]) => `\uFEFF${[head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
const byTime = <T extends { day: string; at: number }>(xs: T[]) =>
  [...xs].sort((a, b) => (a.day === b.day ? a.at - b.at : a.day < b.day ? -1 : 1));

export function toCsvFiles(d: Data): { name: string; text: string }[] {
  return [
    {
      name: 'food.csv',
      text: csv(
        ['Date', 'Meal', 'Food', 'Grams', 'Calories', 'Protein g', 'Carbs g', 'Fat g'],
        byTime(d.foodLogs).map((l) => [l.day, l.mealType, l.foodName, l.gramsConsumed, l.calculatedKcal, l.proteinG, l.carbsG, l.fatG]),
      ),
    },
    {
      name: 'exercise.csv',
      text: csv(
        ['Date', 'Activity', 'Minutes', 'Heart rate', 'Method', 'Net calories'],
        byTime(d.exercises).map((l) => [l.day, l.activityName, l.durationMinutes, l.avgHeartRate, l.calculationMethod, l.netCaloriesBurned]),
      ),
    },
    { name: 'weight.csv', text: csv(['Date', 'kg', 'Note'], byTime(d.weights).map((w) => [w.day, w.weightKg, w.note])) },
    { name: 'water.csv', text: csv(['Date', 'ml'], byTime(d.water).map((w) => [w.day, w.amountMl])) },
  ];
}
